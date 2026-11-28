// Service worker do Maestro: liga o motor às APIs do Chrome.
//
// Regras do Manifest V3 que moldam este arquivo:
//  • o Chrome desliga o service worker quando ele fica ocioso (~30 s), então todo
//    estado importante vai para chrome.storage.session e é restaurado ao acordar;
//  • os ouvintes de eventos precisam ser registrados de forma síncrona, no topo.

import { Motor, FASE, mesmaFonte } from './motor.js';
import { PADRAO, normalizarConfig } from './config.js';
import { Ajudante } from './ajudante.js';
import { criarAcoes } from './fontes.js';
import { atualizarIcone } from './icone.js';
import { criarRegistro } from './registro.js';

const registro = criarRegistro();
const log = registro.log;
log('service worker iniciou');

const ajudante = new Ajudante({ log });

let motor;
const acoes = criarAcoes({
  motor: () => motor,
  ajudante,
  mandar: (abaId, quadroId, msg) => chrome.tabs.sendMessage(abaId, msg, { frameId: quadroId }),
  injetar: (abaId) => injetarNaAba(abaId),
  log,
});

motor = new Motor({
  acoes,
  log,
  aoMudar: () => agendarSalvar(),
});

// ───────────────────────────── persistência ─────────────────────────────

let timerSalvar = 0;
function agendarSalvar() {
  if (timerSalvar) return;
  timerSalvar = setTimeout(async () => {
    timerSalvar = 0;
    const estado = motor.estado();
    atualizarIcone(estado);
    avisarPopups();
    ajustarVigia(estado);
    ajustarManterVivo(estado);
    prepararAjudante(estado);
    try {
      await chrome.storage.session.set({ motor: motor.serializar(), registro: registro.linhas() });
    } catch (e) {
      log('não salvou o estado', e);
    }
  }, 40);
}

async function iniciar() {
  const [{ config }, { motor: salvo, registro: linhasSalvas }] = await Promise.all([
    chrome.storage.sync.get('config'),
    chrome.storage.session.get(['motor', 'registro']),
  ]);
  registro.restaurar(linhasSalvas);
  motor.definirConfig(config ?? PADRAO);
  if (salvo) {
    motor.restaurar(salvo);
    log('estado restaurado:', motor.fase, motor.fonte?.tipo ?? 'sem fonte');
  }
  await sincronizarAbas();
  if (motor.fase !== FASE.OCIOSO) await pedirRelatorios();
  agendarSalvar();
}

const pronto = iniciar().catch((e) => console.error('[Maestro] falha ao iniciar', e));

// Confere as abas reais com o que o motor lembra (o Chrome pode ter fechado abas enquanto dormíamos).
async function sincronizarAbas() {
  const abas = await chrome.tabs.query({});
  const vivas = new Set();
  for (const aba of abas) {
    vivas.add(aba.id);
    motor.atualizarAba(aba.id, dadosDaAba(aba));
  }
  for (const id of [...motor.abas.keys()]) if (!vivas.has(id)) motor.removerAba(id);
  if (motor.fonte?.tipo === 'aba' && !vivas.has(motor.fonte.abaId)) motor.definirFonte(null);
}

function dadosDaAba(aba) {
  return {
    audivel: !!aba.audible,
    mudo: !!aba.mutedInfo?.muted,
    titulo: aba.title ?? '',
    url: aba.url ?? aba.pendingUrl ?? '',
  };
}

// Pede para todos os quadros com mídia se apresentarem de novo.
async function pedirRelatorios() {
  const ids = [...motor.abas.keys()];
  await Promise.all(
    ids.map((tabId) =>
      chrome.scripting
        .executeScript({
          target: { tabId, allFrames: true },
          func: () => document.dispatchEvent(new CustomEvent('__maestro:ola')),
        })
        .catch(() => {}),
    ),
  );
}

// ───────────────────────────── injeção ─────────────────────────────

const PODE_INJETAR = /^(https?|file|ftp):/i;

async function injetarNaAba(tabId) {
  const alvo = { tabId, allFrames: true };
  await chrome.scripting.executeScript({
    target: alvo,
    files: ['content/gancho-pagina.js'],
    world: 'MAIN',
    injectImmediately: true,
  });
  await chrome.scripting.executeScript({ target: alvo, files: ['content/ponte.js'], injectImmediately: true });
}

// Abas abertas antes da instalação não têm nossos scripts: injetamos nelas.
async function injetarEmTodas() {
  const abas = await chrome.tabs.query({});
  await Promise.all(abas.filter((a) => PODE_INJETAR.test(a.url ?? '')).map((a) => injetarNaAba(a.id).catch(() => {})));
}

// ───────────────────────────── vigia ─────────────────────────────
// Enquanto a música está pausada, a cada 30 s conferimos se quem interrompeu ainda
// existe de verdade. Se uma mensagem de "parei" se perdeu, isso destrava sozinho.

function ajustarVigia(estado) {
  const precisa = estado.fase === FASE.PAUSADO || estado.fase === FASE.AGUARDANDO;
  chrome.alarms.get('vigia').then((a) => {
    if (precisa && !a) chrome.alarms.create('vigia', { periodInMinutes: 0.5 });
    else if (!precisa && a) chrome.alarms.clear('vigia');
  });
}

async function vigiar() {
  await sincronizarAbas();
  for (const [abaId, aba] of motor.abas) {
    if (motor.fonte?.tipo === 'aba' && motor.fonte.abaId === abaId) continue;
    for (const [quadroId, q] of aba.quadros) {
      if (!q.tocando) continue;
      try {
        const r = await chrome.tabs.sendMessage(
          abaId,
          { tipo: 'comando', op: 'consultar', limiteMs: 1500 },
          { frameId: quadroId },
        );
        if (r?.ok) motor.atualizarQuadro(abaId, quadroId, { tocando: !!r.tocando, meta: r.meta ?? null });
        else motor.removerQuadro(abaId, quadroId);
      } catch {
        motor.removerQuadro(abaId, quadroId);
      }
    }
  }
}

// Enquanto há uma interrupção em andamento, mantemos o service worker acordado:
// chamar uma API da extensão a cada 20 s zera o contador de ociosidade do Chrome.
// Assim a volta da música não depende de o Chrome religar o service worker.
let manterVivo = 0;
function ajustarManterVivo(estado) {
  const precisa = estado.fase !== FASE.OCIOSO;
  if (precisa && !manterVivo) {
    manterVivo = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
  } else if (!precisa && manterVivo) {
    clearInterval(manterVivo);
    manterVivo = 0;
  }
}

// Com a música num app do computador, o ajudante fica aberto e pronto: a primeira
// pausa sai em milissegundos, sem esperar o programa abrir (~1 s no Windows).
let ultimaTentativaAjudante = 0;
function prepararAjudante(estado) {
  const usaApp = estado.fonte?.tipo === 'app' && estado.ligado;
  ajudante.definirManterConectado(usaApp, 'fonte');
  if (!usaApp || ajudante.conectado || ajudante.estado === 'ausente') return;
  const agora = Date.now();
  if (agora - ultimaTentativaAjudante < 30000) return;
  ultimaTentativaAjudante = agora;
  ajudante.ola().then((r) => log('ajudante preparado:', r.ok ? 'ok' : r.erro));
}

chrome.alarms.onAlarm.addListener(async (alarme) => {
  await pronto;
  if (alarme.name === 'vigia') vigiar().catch((e) => log('vigia falhou', e));
});

// ───────────────────────────── abas ─────────────────────────────

chrome.tabs.onUpdated.addListener(async (tabId, mudanca, aba) => {
  await pronto;
  const dados = {};
  if ('audible' in mudanca) {
    dados.audivel = !!mudanca.audible;
    log(`audível aba=${tabId} ${dados.audivel}`);
  }
  if (mudanca.mutedInfo) dados.mudo = !!mudanca.mutedInfo.muted;
  if ('title' in mudanca) dados.titulo = mudanca.title ?? '';
  if ('url' in mudanca) dados.url = mudanca.url ?? '';
  if (mudanca.status === 'loading' && 'url' in mudanca) {
    // Navegou para outro documento: os quadros antigos não existem mais.
    // Por garantia (navegações internas de sites como o YouTube), pedimos um relatório novo.
    motor.limparQuadros(tabId);
    setTimeout(() => {
      chrome.scripting
        .executeScript({
          target: { tabId, allFrames: true },
          func: () => document.dispatchEvent(new CustomEvent('__maestro:ola')),
        })
        .catch(() => {});
    }, 400);
  }
  if (Object.keys(dados).length) motor.atualizarAba(tabId, { ...dadosDaAba(aba), ...dados });
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await pronto;
  motor.removerAba(tabId);
});

chrome.tabs.onReplaced.addListener(async (novaId, velhaId) => {
  await pronto;
  motor.substituirAba(novaId, velhaId);
});

// ───────────────────────────── mensagens ─────────────────────────────

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  if (!msg || typeof msg.tipo !== 'string') return false;
  tratarMensagem(msg, remetente)
    .then((r) => responder(r ?? { ok: true }))
    .catch((e) => responder({ ok: false, erro: String(e?.message ?? e) }));
  return true;
});

async function tratarMensagem(msg, remetente) {
  await pronto;
  const aba = remetente.tab;
  const daPagina = !!aba && remetente.id === chrome.runtime.id && !remetente.url?.startsWith(`chrome-extension://${chrome.runtime.id}`);

  if (daPagina) {
    switch (msg.tipo) {
      case 'midia':
        log(`mídia aba=${aba.id} quadro=${remetente.frameId ?? 0} tocando=${!!msg.tocando}`);
        motor.atualizarAba(aba.id, dadosDaAba(aba));
        motor.atualizarQuadro(aba.id, remetente.frameId ?? 0, { tocando: !!msg.tocando, meta: limparMeta(msg.meta) });
        return { ok: true };
      case 'quadro-saiu':
        log(`quadro saiu aba=${aba.id} quadro=${remetente.frameId ?? 0}`);
        motor.removerQuadro(aba.id, remetente.frameId ?? 0);
        return { ok: true };
      case 'usuario-retomou':
        if (motor.fonte?.tipo === 'aba' && motor.fonte.abaId === aba.id) motor.usuarioRetomouFonte();
        return { ok: true };
      default:
        return { ok: false, erro: 'mensagem-desconhecida' };
    }
  }

  // Mensagens das páginas da própria extensão (popup, opções, boas-vindas).
  switch (msg.tipo) {
    case 'estado':
      return montarEstadoParaUi(msg.abaAtualId);
    case 'usar-aba':
      return usarAba(msg.abaId);
    case 'usar-app':
      return usarApp(msg.app);
    case 'remover-fonte':
      motor.definirFonte(null);
      return { ok: true };
    case 'ligar':
      await salvarConfig({ ligado: !!msg.ligado });
      return { ok: true };
    case 'config':
      await salvarConfig(msg.config ?? {});
      return { ok: true, config: motor.config };
    case 'restaurar-padrao':
      await chrome.storage.sync.set({ config: { ...PADRAO } });
      motor.definirConfig(PADRAO);
      return { ok: true, config: motor.config };
    case 'voltar-agora':
      return { ok: motor.retomarAgora() };
    case 'ajudante-ola':
      return ajudante.ola();
    case 'ajudante-listar':
      return ajudante.pedir('listar', {}, 6000);
    case 'ajudante-status':
      return ajudante.pedir('status', { app: msg.app ?? motor.config.appDesktop }, 4000);
    case 'ajudante-testar':
      return testarApp(msg.app ?? motor.config.appDesktop);
    case 'diagnostico':
      return {
        ok: true,
        versao: chrome.runtime.getManifest().version,
        navegador: navigator.userAgent,
        estado: motor.estado(),
        config: motor.config,
        ajudante: ajudante.resumo(),
        abas: motor.serializar().abas.map(([id, a]) => ({
          id,
          audivel: a.audivel,
          mudo: a.mudo,
          quadros: a.quadros.map(([q, d]) => [q, d.tocando]),
        })),
        registro: registro.linhas(),
      };
    default:
      return { ok: false, erro: 'mensagem-desconhecida' };
  }
}

function limparMeta(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const s = (v) => (typeof v === 'string' ? v.slice(0, 200) : '');
  return { titulo: s(meta.titulo), artista: s(meta.artista), album: s(meta.album) };
}

async function salvarConfig(parcial) {
  const nova = normalizarConfig({ ...motor.config, ...parcial });
  await chrome.storage.sync.set({ config: nova });
  motor.definirConfig(nova);
}

// O storage também muda quando a pessoa usa o Chrome em outro computador (sincronização).
chrome.storage.onChanged.addListener(async (mudancas, area) => {
  if (area !== 'sync' || !mudancas.config) return;
  await pronto;
  const nova = normalizarConfig(mudancas.config.newValue);
  if (JSON.stringify(nova) !== JSON.stringify(motor.config)) motor.definirConfig(nova);
});

async function usarAba(abaId) {
  let aba;
  try {
    aba = abaId ? await chrome.tabs.get(abaId) : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  } catch {
    return { ok: false, erro: 'aba-sumiu' };
  }
  if (!aba) return { ok: false, erro: 'aba-sumiu' };
  if (!PODE_INJETAR.test(aba.url ?? '')) return { ok: false, erro: 'aba-proibida' };
  // Garante que os scripts estão lá (aba aberta antes da instalação).
  const temQuadros = motor.quadrosDe(aba.id).length > 0;
  if (!temQuadros) await injetarNaAba(aba.id).catch(() => {});
  motor.atualizarAba(aba.id, dadosDaAba(aba));
  motor.definirFonte({ tipo: 'aba', abaId: aba.id, titulo: aba.title ?? '', url: aba.url ?? '' });
  if (!temQuadros) await acoes.consultarAba(aba.id).catch(() => {});
  return { ok: true };
}

async function usarApp(app) {
  const id = typeof app === 'string' && app ? app : motor.config.appDesktop;
  if (id !== motor.config.appDesktop) await salvarConfig({ appDesktop: id });
  const r = await ajudante.ola();
  const nome = r.ok ? (r.apps ?? []).find((a) => a.id === id)?.nome : null;
  motor.definirFonte({ tipo: 'app', app: id, titulo: nome || nomeDoApp(id) });
  return { ok: true, ajudante: r.ok ? 'ok' : r.erro };
}

function nomeDoApp(id) {
  if (id === 'spotify') return 'Spotify';
  if (id === 'music') return 'Apple Music';
  const limpo = String(id).split('!').pop().split('_')[0].replace(/\.exe$/i, '');
  return limpo || id;
}

async function testarApp(app) {
  const s1 = await ajudante.pedir('status', { app }, 4000);
  if (!s1.ok) return s1;
  if (!s1.tocando) return { ok: true, testado: false, motivo: s1.rodando ? 'app-pausado' : 'app-fechado', status: s1 };
  const p = await ajudante.pedir('pausar', { app, fadeMs: motor.config.fadeSaidaMs }, 8000);
  if (!p.ok) return p;
  await new Promise((r) => setTimeout(r, 1200));
  const t = await ajudante.pedir('tocar', { app, fadeMs: motor.config.fadeEntradaMs }, 9000);
  return { ok: t.ok, testado: true, erro: t.erro, status: s1 };
}

async function montarEstadoParaUi(abaAtualId) {
  let abaAtual = null;
  try {
    const aba = abaAtualId
      ? await chrome.tabs.get(abaAtualId)
      : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (aba) {
      abaAtual = {
        id: aba.id,
        titulo: aba.title ?? '',
        url: aba.url ?? '',
        icone: aba.favIconUrl ?? '',
        tocando: motor.quadrosTocandoDe(aba.id).length > 0,
        audivel: !!aba.audible,
        podeUsar: PODE_INJETAR.test(aba.url ?? ''),
        ehFonte: motor.fonte?.tipo === 'aba' && motor.fonte.abaId === aba.id,
      };
    }
  } catch {
    /* sem aba ativa (janela de opções, por exemplo) */
  }
  const estado = motor.estado();
  let fonteIcone = '';
  if (estado.fonte?.tipo === 'aba') {
    try {
      fonteIcone = (await chrome.tabs.get(estado.fonte.abaId)).favIconUrl ?? '';
    } catch {
      /* ok */
    }
  }
  const sugestoes = motor
    .abasTocando()
    .filter((s) => s.abaId !== abaAtual?.id && !(estado.fonte?.tipo === 'aba' && estado.fonte.abaId === s.abaId))
    .slice(0, 4);
  return {
    ok: true,
    estado,
    fonteIcone,
    abaAtual,
    sugestoes,
    config: motor.config,
    ajudante: ajudante.resumo(),
  };
}

// ───────────────────────────── popup ao vivo ─────────────────────────────

const portasUi = new Set();
chrome.runtime.onConnect.addListener((porta) => {
  if (porta.name !== 'ui') return;
  portasUi.add(porta);
  porta.onDisconnect.addListener(() => portasUi.delete(porta));
});
ajudante.aoMudar(() => avisarPopups());

function avisarPopups() {
  for (const porta of portasUi) {
    try {
      porta.postMessage({ tipo: 'mudou' });
    } catch {
      portasUi.delete(porta);
    }
  }
}

// ───────────────────────────── atalhos e menus ─────────────────────────────

chrome.commands.onCommand.addListener(async (comando, aba) => {
  await pronto;
  if (comando === 'ligar-desligar') {
    await salvarConfig({ ligado: !motor.config.ligado });
  } else if (comando === 'definir-fonte') {
    const alvo = aba ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (!alvo) return;
    if (mesmaFonte(motor.fonte, { tipo: 'aba', abaId: alvo.id })) motor.definirFonte(null);
    else await usarAba(alvo.id);
  }
});

function criarMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'usar-aba', title: chrome.i18n.getMessage('menuUseTab'), contexts: ['action'] });
    chrome.contextMenus.create({ id: 'usar-app', title: chrome.i18n.getMessage('menuUseApp'), contexts: ['action'] });
    chrome.contextMenus.create({ id: 'remover', title: chrome.i18n.getMessage('menuRemove'), contexts: ['action'] });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, aba) => {
  await pronto;
  if (info.menuItemId === 'usar-aba' && aba) await usarAba(aba.id);
  else if (info.menuItemId === 'usar-app') await usarApp();
  else if (info.menuItemId === 'remover') motor.definirFonte(null);
});

// ───────────────────────────── instalação ─────────────────────────────

chrome.runtime.onInstalled.addListener(async (detalhes) => {
  criarMenus();
  await injetarEmTodas().catch(() => {});
  if (detalhes.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('boas-vindas/boas-vindas.html') });
  }
});

chrome.runtime.onStartup.addListener(() => {
  criarMenus();
});

// Acesso pelo DevTools do service worker (chrome://extensions → "service worker"):
//   maestro.motor.estado()  — ver o que o Maestro está pensando
// Também é usado pelos testes de ponta a ponta.
globalThis.maestro = { motor, ajudante, usarAba, usarApp, pronto, registro };
