// Ponte (mundo isolado da extensão, em todos os quadros).
//
// O gancho da página (gancho-pagina.js) não pode falar com a extensão diretamente.
// Esta ponte repassa:
//   página → extensão: "estou tocando / parei", "a pessoa deu play na música"
//   extensão → página: comandos (pausar, retomar, abaixar, restaurar, consultar)
(() => {
  'use strict';

  if (globalThis.__maestroPonte) return;
  globalThis.__maestroPonte = true;

  const EV_ESTADO = '__maestro:estado';
  const EV_CMD = '__maestro:cmd';
  const EV_RESP = '__maestro:resp';
  const EV_EVENTO = '__maestro:evento';
  const EV_OLA = '__maestro:ola';

  let viva = true;
  let jaFalou = false;
  let ultimoEnviado = null;
  const pendentes = new Map();

  function contextoValido() {
    try {
      return viva && !!chrome.runtime?.id;
    } catch {
      return false;
    }
  }

  // Quando a extensão é atualizada/recarregada, esta cópia antiga da ponte fica órfã.
  function aposentar() {
    viva = false;
    document.removeEventListener(EV_ESTADO, aoEstado);
    document.removeEventListener(EV_EVENTO, aoEvento);
    document.removeEventListener(EV_RESP, aoResposta);
    document.removeEventListener(EV_OLA, aoOla);
  }

  function enviar(msg) {
    if (!contextoValido()) return aposentar();
    try {
      const p = chrome.runtime.sendMessage(msg);
      if (p && p.catch) p.catch(() => {});
    } catch {
      aposentar();
    }
  }

  function lerDetalhe(ev) {
    try {
      return typeof ev.detail === 'string' ? JSON.parse(ev.detail) : null;
    } catch {
      return null;
    }
  }

  function aoEstado(ev) {
    const estado = lerDetalhe(ev);
    if (!estado) return;
    if (!estado.temMidia && !jaFalou) return;
    const chave = JSON.stringify([!!estado.tocando, estado.meta || null]);
    if (chave === ultimoEnviado) return;
    ultimoEnviado = chave;
    jaFalou = true;
    enviar({ tipo: 'midia', tocando: !!estado.tocando, meta: estado.meta || null });
  }

  function aoEvento(ev) {
    const e = lerDetalhe(ev);
    if (e && e.tipo === 'usuario-retomou') enviar({ tipo: 'usuario-retomou' });
  }

  function aoResposta(ev) {
    const r = lerDetalhe(ev);
    if (!r || !pendentes.has(r.id)) return;
    const resolver = pendentes.get(r.id);
    pendentes.delete(r.id);
    resolver(r.resultado || { ok: false, erro: 'resposta-vazia' });
  }

  // Alguém (nós mesmos, ou a extensão via scripting) pediu um relatório novo.
  function aoOla() {
    ultimoEnviado = null;
  }

  document.addEventListener(EV_ESTADO, aoEstado);
  document.addEventListener(EV_EVENTO, aoEvento);
  document.addEventListener(EV_RESP, aoResposta);
  document.addEventListener(EV_OLA, aoOla);

  function comandar(op, args, limiteMs) {
    return new Promise((resolver) => {
      const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      const timer = setTimeout(() => {
        pendentes.delete(id);
        resolver({ ok: false, erro: 'pagina-nao-respondeu' });
      }, limiteMs);
      pendentes.set(id, (r) => {
        clearTimeout(timer);
        resolver(r);
      });
      document.dispatchEvent(new CustomEvent(EV_CMD, { detail: JSON.stringify({ id, op, args: args || {} }) }));
    });
  }

  try {
    chrome.runtime.onMessage.addListener((msg, _remetente, responder) => {
      if (!msg || msg.tipo !== 'comando' || typeof msg.op !== 'string') return false;
      const limite = Math.min(20000, Math.max(500, Number(msg.limiteMs) || 8000));
      comandar(msg.op, msg.args, limite).then((r) => {
        if (msg.op === 'consultar' && r && r.ok) jaFalou = jaFalou || !!r.temMidia;
        responder(r);
      });
      return true; // resposta assíncrona
    });
  } catch {
    aposentar();
    return;
  }

  // Página saindo (navegação, aba fechando, indo para o bfcache).
  window.addEventListener('pagehide', () => {
    if (jaFalou) enviar({ tipo: 'quadro-saiu' });
    ultimoEnviado = null;
  });
  // Voltou do bfcache (botão "voltar"): reapresenta o estado.
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) document.dispatchEvent(new CustomEvent(EV_OLA));
  });

  // Repassa as configurações que o gancho usa.
  function aplicarConfig(config) {
    const s = config && Number(config.duracaoMinimaMidiaS);
    if (Number.isFinite(s)) comandar('config', { duracaoMinimaS: s }, 2000);
  }
  try {
    chrome.storage.sync.get('config').then((r) => aplicarConfig(r && r.config)).catch(() => {});
    chrome.storage.onChanged.addListener((mudancas, area) => {
      if (area === 'sync' && mudancas.config && contextoValido()) aplicarConfig(mudancas.config.newValue);
    });
  } catch {
    /* sem storage (contexto estranho): seguimos com o padrão */
  }

  document.dispatchEvent(new CustomEvent(EV_OLA));
})();
