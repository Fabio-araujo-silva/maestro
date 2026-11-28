import { t, traduzirPagina, textoDoErro } from '../comum/i18n.js';

traduzirPagina();

const $ = (id) => document.getElementById(id);
const enviar = (msg) => chrome.runtime.sendMessage(msg).catch((e) => ({ ok: false, erro: String(e?.message ?? e) }));

let config = null;

// ───────────── formatação dos valores ao lado dos controles ─────────────

const FORMATOS = {
  ms: (v) => (v === 0 ? t('optInstant') : `${Math.round(v)} ms`),
  s: (v) => (v === 0 ? t('optInstant') : `${(v / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} s`),
  seg: (v) => (v === 0 ? t('optOff') : `${v} s`),
  porcento: (v) => `${Math.round(v * 100)}%`,
};

function desenharConfig() {
  for (const input of document.querySelectorAll('[data-chave]')) {
    const chave = input.dataset.chave;
    if (input.type === 'checkbox') input.checked = !!config[chave];
    else input.value = config[chave];
  }
  for (const out of document.querySelectorAll('[data-saida]')) {
    const v = config[out.dataset.saida];
    out.textContent = (FORMATOS[out.dataset.formato] ?? String)(v);
  }
  for (const b of document.querySelectorAll('[data-modo]')) {
    b.setAttribute('aria-pressed', String(b.dataset.modo === config.modo));
  }
  for (const el of document.querySelectorAll('[data-so-modo]')) {
    el.classList.toggle('escondido', el.dataset.soModo !== config.modo);
  }
  for (const el of document.querySelectorAll('[data-so-qualquer-som]')) {
    el.classList.toggle('escondido', !config.detectarQualquerSom);
  }
  desenharSites();
}

function desenharSites() {
  const lista = $('lista-sites');
  lista.replaceChildren();
  if (config.sitesIgnorados.length === 0) {
    const li = document.createElement('li');
    li.className = 'vazio';
    li.textContent = t('optIgnoredEmpty');
    lista.append(li);
    return;
  }
  for (const site of config.sitesIgnorados) {
    const li = document.createElement('li');
    li.textContent = site;
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', t('optRemoveSite', [site]));
    x.addEventListener('click', () => salvar({ sitesIgnorados: config.sitesIgnorados.filter((s) => s !== site) }));
    li.append(x);
    lista.append(li);
  }
}

let timerSalvo = 0;
async function salvar(parcial) {
  const r = await enviar({ tipo: 'config', config: parcial });
  if (r?.ok && r.config) {
    config = r.config;
    desenharConfig();
    const selo = $('salvo');
    selo.classList.remove('escondido');
    clearTimeout(timerSalvo);
    timerSalvo = setTimeout(() => selo.classList.add('escondido'), 1400);
  }
}

// Valor ao vivo enquanto arrasta; salva quando solta.
for (const input of document.querySelectorAll('input[type="range"][data-chave]')) {
  input.addEventListener('input', () => {
    const out = document.querySelector(`[data-saida="${input.dataset.chave}"]`);
    if (out) out.textContent = (FORMATOS[out.dataset.formato] ?? String)(Number(input.value));
  });
  input.addEventListener('change', () => salvar({ [input.dataset.chave]: Number(input.value) }));
}
for (const input of document.querySelectorAll('input[type="checkbox"][data-chave]')) {
  input.addEventListener('change', () => salvar({ [input.dataset.chave]: input.checked }));
}
for (const b of document.querySelectorAll('[data-modo]')) {
  b.addEventListener('click', () => salvar({ modo: b.dataset.modo }));
}

$('form-site').addEventListener('submit', (e) => {
  e.preventDefault();
  const valor = $('novo-site').value.trim();
  if (!valor) return;
  $('novo-site').value = '';
  salvar({ sitesIgnorados: [...config.sitesIgnorados, valor] });
});

$('restaurar').addEventListener('click', async () => {
  const r = await enviar({ tipo: 'restaurar-padrao' });
  if (r?.ok) {
    config = r.config;
    desenharConfig();
  }
});

$('copiar-diagnostico').addEventListener('click', async () => {
  const r = await enviar({ tipo: 'diagnostico' });
  const texto = ['```json', JSON.stringify(r, null, 2), '```'].join('\n');
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    // Sem permissão de área de transferência: mostra para copiar à mão.
    window.prompt(t('optCopyManually'), texto);
    return;
  }
  const selo = $('diagnostico-copiado');
  selo.classList.remove('escondido');
  setTimeout(() => selo.classList.add('escondido'), 2000);
});

// ───────────── ajudante ─────────────

async function verificarAjudante() {
  const caixa = $('ajudante-estado');
  caixa.className = 'estado-ajudante';
  $('ajudante-titulo').textContent = t('optHelperChecking');
  $('ajudante-detalhe').textContent = '';
  const r = await enviar({ tipo: 'ajudante-ola' });
  if (r?.ok) {
    caixa.classList.add('ok');
    $('ajudante-titulo').textContent = t('optHelperOk');
    $('ajudante-detalhe').textContent = t('optHelperOkDetail', [r.versao ?? '?', r.sistema ?? '?']);
    $('ajudante-ok').classList.remove('escondido');
    $('ajudante-instalar').classList.add('escondido');
    await listarApps(r.apps ?? []);
  } else {
    caixa.classList.add(r?.erro === 'ajudante-ausente' ? 'ausente' : 'erro');
    $('ajudante-titulo').textContent = r?.erro === 'ajudante-ausente' ? t('optHelperMissing') : t('optHelperError');
    $('ajudante-detalhe').textContent = textoDoErro(r?.erro);
    $('ajudante-ok').classList.add('escondido');
    $('ajudante-instalar').classList.remove('escondido');
  }
}

async function listarApps(conhecidos) {
  const select = $('ajudante-app');
  const r = await enviar({ tipo: 'ajudante-listar' });
  const apps = new Map();
  for (const a of conhecidos) apps.set(a.id, a);
  if (r?.ok) for (const a of r.apps ?? []) apps.set(a.id, a);
  if (!apps.has(config.appDesktop)) apps.set(config.appDesktop, { id: config.appDesktop, nome: config.appDesktop });
  select.replaceChildren();
  for (const a of apps.values()) {
    const op = document.createElement('option');
    op.value = a.id;
    op.textContent = a.tocando ? `${a.nome} — ${t('optHelperPlayingNow')}` : a.nome;
    op.selected = a.id === config.appDesktop;
    select.append(op);
  }
}

$('ajudante-app').addEventListener('change', (e) => salvar({ appDesktop: e.target.value }));
$('ajudante-verificar').addEventListener('click', verificarAjudante);
$('ajudante-testar').addEventListener('click', async () => {
  const saida = $('ajudante-teste-resultado');
  saida.className = 'resultado';
  saida.textContent = t('optHelperTesting');
  $('ajudante-testar').disabled = true;
  try {
    const r = await enviar({ tipo: 'ajudante-testar', app: $('ajudante-app').value });
    if (r?.ok && r.testado) {
      saida.classList.add('ok');
      saida.textContent = t('optHelperTestOk');
    } else if (r?.ok) {
      saida.classList.add('erro');
      saida.textContent = r.motivo === 'app-fechado' ? t('optHelperTestClosed') : t('optHelperTestPaused');
    } else {
      saida.classList.add('erro');
      saida.textContent = textoDoErro(r?.erro);
    }
  } finally {
    $('ajudante-testar').disabled = false;
  }
});

// ───────────── atalhos ─────────────

function desenharTeclas(alvo, atalho) {
  alvo.replaceChildren();
  if (!atalho) {
    alvo.textContent = t('optNoShortcut');
    return;
  }
  for (const parte of atalho.split('+')) {
    const k = document.createElement('kbd');
    k.textContent = parte;
    alvo.append(k);
  }
}

async function desenharAtalhos() {
  const comandos = await chrome.commands.getAll();
  for (const c of comandos) {
    const alvo = $(`atalho-${c.name}`);
    if (alvo) desenharTeclas(alvo, c.shortcut);
  }
}
$('mudar-atalhos').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

// ───────────── início ─────────────

(async () => {
  $('versao').textContent = 'v' + chrome.runtime.getManifest().version;
  const r = await enviar({ tipo: 'estado' });
  config = r?.config;
  if (config) desenharConfig();
  desenharAtalhos();
  verificarAjudante();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
