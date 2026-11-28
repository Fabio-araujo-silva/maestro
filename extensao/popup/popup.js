import { t, traduzirPagina, textoDoErro } from '../comum/i18n.js';

const $ = (id) => document.getElementById(id);

traduzirPagina();

let abaAtualId = null;
let ultimo = null;
let statusApp = null;
let ocupado = false;

function enviar(msg) {
  return chrome.runtime.sendMessage(msg).catch((e) => ({ ok: false, erro: String(e?.message ?? e) }));
}

async function atualizar() {
  const r = await enviar({ tipo: 'estado', abaAtualId });
  if (!r?.ok) return;
  ultimo = r;
  desenhar();
}

// Atualizações ao vivo: o service worker avisa quando algo muda.
let timerAtualizar = 0;
function agendarAtualizacao() {
  if (timerAtualizar) return;
  timerAtualizar = setTimeout(() => {
    timerAtualizar = 0;
    atualizar();
  }, 80);
}

function conectarAoVivo() {
  try {
    const porta = chrome.runtime.connect({ name: 'ui' });
    porta.onMessage.addListener(() => agendarAtualizacao());
    porta.onDisconnect.addListener(() => setTimeout(conectarAoVivo, 500));
  } catch {
    /* ok */
  }
}

// Para fonte "app", perguntamos ao ajudante o que está tocando.
async function atualizarStatusApp() {
  if (ultimo?.estado.fonte?.tipo !== 'app') {
    statusApp = null;
    return;
  }
  const r = await enviar({ tipo: 'ajudante-status', app: ultimo.estado.fonte.app });
  statusApp = r;
  desenhar();
}

function nomeDoSite(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function descreverFonte(estado, fonteIcone) {
  const f = estado.fonte;
  if (!f) return null;
  if (f.tipo === 'app') {
    const nome = f.titulo || 'Spotify';
    const faixa = statusApp?.ok && statusApp.titulo ? [statusApp.titulo, statusApp.artista].filter(Boolean).join(' — ') : '';
    return { nome, faixa, onde: t('popupDesktopApp'), icone: '' };
  }
  const meta = estado.fonteMeta;
  const faixa = meta ? [meta.titulo, meta.artista].filter(Boolean).join(' — ') : f.titulo;
  return { nome: f.titulo, faixa, onde: nomeDoSite(f.url), icone: fonteIcone };
}

function desenhar() {
  if (!ultimo) return;
  const { estado, abaAtual, sugestoes, config, ajudante, fonteIcone } = ultimo;

  $('ligado').checked = estado.ligado;

  // ── Situação ──
  const caixa = $('situacao');
  caixa.className = 'situacao';
  const titulo = $('situacao-titulo');
  const detalhe = $('situacao-detalhe');
  const fonte = descreverFonte(estado, fonteIcone);
  const pausadoPorNos = estado.aplicado !== null && ['pausado', 'aguardando', 'pausando'].includes(estado.fase);
  $('voltar-agora').classList.toggle('escondido', !(pausadoPorNos && estado.fase !== 'pausando'));

  if (!estado.ligado) {
    caixa.classList.add('desligado');
    titulo.textContent = t('stateOffTitle');
    detalhe.textContent = t('stateOffText');
  } else if (!fonte) {
    caixa.classList.add('vazio');
    titulo.textContent = t('stateNoSourceTitle');
    detalhe.textContent = t('stateNoSourceText');
  } else if (pausadoPorNos) {
    caixa.classList.add('pausado');
    const quem = estado.motivo?.titulo || t('somethingElse');
    if (estado.fase === 'aguardando') {
      titulo.textContent = t('stateComingBackTitle');
      detalhe.textContent = t('stateComingBackText');
    } else {
      titulo.textContent = estado.aplicado === 'abaixar' ? t('stateDuckedTitle') : t('statePausedTitle');
      detalhe.textContent = t('statePausedText', [quem]);
    }
  } else {
    const tocando = estado.fonte.tipo === 'app' ? !!statusApp?.tocando : !!estado.fonteTocando;
    caixa.classList.add(tocando ? 'tocando' : 'parado');
    titulo.textContent = fonte.faixa || fonte.nome || t('stateWatchingTitle');
    detalhe.textContent = tocando
      ? t('stateWatchingText', [fonte.onde || fonte.nome])
      : t('stateSourceStoppedText', [fonte.onde || fonte.nome]);
    if (estado.ultimoErro) detalhe.textContent = textoDoErro(estado.ultimoErro);
  }

  // ── Fonte: outra aba (a música está em uma aba que não é a atual) ──
  const ehFonteAba = !!abaAtual?.ehFonte;
  const fonteEhOutraAba = estado.fonte?.tipo === 'aba' && !ehFonteAba;
  $('fonte-outra').classList.toggle('escondido', !fonteEhOutraAba);
  if (fonteEhOutraAba) {
    $('fonte-outra-nome').textContent = fonte.faixa || estado.fonte.titulo || nomeDoSite(estado.fonte.url);
    $('fonte-outra-sub').textContent = nomeDoSite(estado.fonte.url) || t('aTab');
    const icone = $('fonte-outra-icone');
    if (fonteIcone) icone.src = fonteIcone;
    icone.classList.toggle('escondido', !fonteIcone);
  }

  // ── Fonte: esta aba ──
  const botaoAba = $('fonte-aba');
  botaoAba.setAttribute('aria-checked', String(ehFonteAba));
  botaoAba.disabled = !abaAtual?.podeUsar;
  const img = $('fonte-aba-icone');
  if (abaAtual?.icone) {
    img.src = abaAtual.icone;
    img.classList.remove('escondido');
  } else {
    img.removeAttribute('src');
    img.classList.add('escondido');
  }
  if (!abaAtual?.podeUsar) {
    $('fonte-aba-titulo').textContent = t('popupTabForbidden');
  } else if (fonteEhOutraAba) {
    $('fonte-aba-titulo').textContent = t('popupTabSwitchShort', [abaAtual.titulo || nomeDoSite(abaAtual.url)]);
  } else {
    $('fonte-aba-titulo').textContent = abaAtual.titulo || nomeDoSite(abaAtual.url);
  }

  // ── Fonte: app do computador ──
  const botaoApp = $('fonte-app');
  const ehFonteApp = estado.fonte?.tipo === 'app';
  botaoApp.setAttribute('aria-checked', String(ehFonteApp));
  const nomeApp = ehFonteApp ? estado.fonte.titulo : nomeDoAppConfig(config.appDesktop, ajudante);
  $('fonte-app-nome').textContent = nomeApp;
  let subApp = t('popupDesktopApp');
  if (ehFonteApp && statusApp?.ok) {
    if (!statusApp.rodando) subApp = t('popupAppClosed', [nomeApp]);
    else if (statusApp.titulo) subApp = [statusApp.titulo, statusApp.artista].filter(Boolean).join(' — ');
  }
  $('fonte-app-sub').textContent = subApp;

  // Aviso quando o ajudante não está instalado/funcionando.
  const erroAjudante = ehFonteApp && (ajudante.estado === 'ausente' || ajudante.estado === 'erro' || statusApp?.ok === false);
  $('aviso-ajudante').classList.toggle('escondido', !erroAjudante);
  if (erroAjudante) {
    const codigo = statusApp?.erro || ajudante.ultimoErro;
    $('aviso-ajudante-texto').textContent =
      codigo && codigo !== 'ajudante-ausente' ? textoDoErro(codigo) : t('popupHelperMissingText');
  }

  // ── Sugestões ──
  const lista = $('lista-sugestoes');
  lista.replaceChildren();
  for (const s of sugestoes) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    const nome = document.createElement('span');
    nome.className = 'nome';
    nome.textContent = s.meta?.titulo || s.titulo || nomeDoSite(s.url);
    const usar = document.createElement('span');
    usar.className = 'usar';
    usar.textContent = t('popupUseThis');
    b.append(nome, usar);
    b.title = s.titulo;
    b.addEventListener('click', () => acao({ tipo: 'usar-aba', abaId: s.abaId }));
    li.append(b);
    lista.append(li);
  }
  $('sugestoes').classList.toggle('escondido', sugestoes.length === 0);

  $('remover-fonte').classList.toggle('escondido', !estado.fonte);

  // ── Modo ──
  $('modo-pausar').setAttribute('aria-pressed', String(config.modo === 'pausar'));
  $('modo-abaixar').setAttribute('aria-pressed', String(config.modo === 'abaixar'));
}

function nomeDoAppConfig(id, ajudante) {
  const app = ajudante?.info?.apps?.find((a) => a.id === id);
  if (app) return app.nome;
  if (id === 'spotify') return 'Spotify';
  if (id === 'music') return 'Apple Music';
  return String(id).split('!').pop();
}

async function acao(msg) {
  if (ocupado) return;
  ocupado = true;
  try {
    const r = await enviar(msg);
    if (r && r.ok === false && r.erro) mostrarErro(r.erro);
  } finally {
    ocupado = false;
    await atualizar();
    await atualizarStatusApp();
  }
}

function mostrarErro(codigo) {
  const detalhe = $('situacao-detalhe');
  detalhe.textContent = textoDoErro(codigo);
}

// ── Eventos ──
$('ligado').addEventListener('change', (e) => acao({ tipo: 'ligar', ligado: e.target.checked }));
$('fonte-aba').addEventListener('click', () => {
  if (ultimo?.abaAtual?.ehFonte) return;
  acao({ tipo: 'usar-aba', abaId: abaAtualId });
});
$('fonte-app').addEventListener('click', () => {
  if (ultimo?.estado.fonte?.tipo === 'app') return;
  acao({ tipo: 'usar-app' });
});
$('remover-fonte').addEventListener('click', () => acao({ tipo: 'remover-fonte' }));
$('ir-para-fonte').addEventListener('click', async () => {
  const f = ultimo?.estado.fonte;
  if (f?.tipo !== 'aba') return;
  try {
    const aba = await chrome.tabs.update(f.abaId, { active: true });
    await chrome.windows.update(aba.windowId, { focused: true });
  } catch {
    /* a aba pode ter fechado */
  }
  window.close();
});
$('voltar-agora').addEventListener('click', () => acao({ tipo: 'voltar-agora' }));
$('modo-pausar').addEventListener('click', () => acao({ tipo: 'config', config: { modo: 'pausar' } }));
$('modo-abaixar').addEventListener('click', () => acao({ tipo: 'config', config: { modo: 'abaixar' } }));
$('abrir-opcoes').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
  window.close();
});
$('link-ajudante').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('opcoes/opcoes.html#ajudante') });
  window.close();
});

// ── Início ──
(async () => {
  // ?aba=<id> permite abrir o popup "como se" estivesse sobre outra aba (prints da documentação e testes).
  const forcada = Number(new URLSearchParams(location.search).get('aba'));
  try {
    const [aba] = await chrome.tabs.query({ active: true, currentWindow: true });
    abaAtualId = forcada || aba?.id || null;
  } catch {
    abaAtualId = forcada || null;
  }
  await atualizar();
  conectarAoVivo();
  await atualizarStatusApp();
  setInterval(atualizarStatusApp, 3000);
})();
