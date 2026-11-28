// Gancho da página (roda no "mundo" da própria página, em todos os quadros).
//
// Faz duas coisas:
//  1. Percebe quando algum <video>/<audio> começa ou para de tocar com som —
//     inclusive elementos criados com `new Audio()` que nem estão no DOM.
//  2. Quando esta aba é a fonte de música, executa os comandos do Maestro:
//     fade de volume, pausa, retomada exatamente do mesmo ponto, abaixar/restaurar.
//
// Conversa com a ponte (content/ponte.js, mundo isolado) por eventos no `document`
// com texto JSON. Não fala com a internet e não guarda nada.
(() => {
  'use strict';

  if (window.__maestroGancho) return;
  try {
    Object.defineProperty(window, '__maestroGancho', { value: true });
  } catch {
    return;
  }

  const EV_ESTADO = '__maestro:estado';
  const EV_CMD = '__maestro:cmd';
  const EV_RESP = '__maestro:resp';
  const EV_EVENTO = '__maestro:evento';
  const EV_OLA = '__maestro:ola';

  const Midia = window.HTMLMediaElement;
  if (!Midia) return;

  // Guardamos as funções originais antes que a página possa trocá-las.
  const playOriginal = Midia.prototype.play;
  const pauseOriginal = Midia.prototype.pause;
  const despachar = EventTarget.prototype.dispatchEvent;
  const ouvir = EventTarget.prototype.addEventListener;
  const agora = () => performance.now();

  // Volume mínimo das rampas: abaixo disso (~ -46 dB) já é silêncio para o ouvido.
  const PISO = 0.005;

  let duracaoMinimaS = 3;
  const rastreados = new Set();
  const comOuvintes = new WeakSet();
  const pausadosPorNos = new Map(); // elemento → { volumeOriginal }
  const abaixadosPorNos = new Map(); // elemento → { volumeOriginal }
  const esperandoPlayNosso = new WeakSet();
  const rampas = new WeakMap();
  const eventosVistos = new WeakSet();
  const handlers = { play: null, pause: null };

  // ───────────────────────────── utilidades ─────────────────────────────

  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

  async function esperar(condicao, limiteMs, passoMs = 20) {
    const fim = agora() + limiteMs;
    while (agora() < fim) {
      if (condicao()) return true;
      await dormir(passoMs);
    }
    return condicao();
  }

  function definirVolume(el, v) {
    const x = Math.min(1, Math.max(0, v));
    try {
      if (Math.abs(el.volume - x) > 1e-4) el.volume = x;
    } catch {
      /* elementos com volume bloqueado (iOS-like) — ignoramos */
    }
  }

  // Interpola no espaço de decibéis com suavização nas pontas (smoothstep):
  // o ouvido percebe a variação como uniforme, sem "degrau" no começo ou no fim.
  function curva(de, ate, t) {
    const e = t * t * (3 - 2 * t);
    const a = Math.max(de, PISO);
    const b = Math.max(ate, PISO);
    const v = a * Math.pow(b / a, e);
    return t >= 1 ? ate : v;
  }

  function rampa(el, alvo, ms) {
    return new Promise((resolver) => {
      const token = {};
      rampas.set(el, token);
      const de = el.volume;
      if (!(ms > 0) || Math.abs(de - alvo) < 0.002) {
        definirVolume(el, alvo);
        rampas.delete(el);
        resolver(true);
        return;
      }
      const inicio = agora();
      const passo = () => {
        if (rampas.get(el) !== token) return resolver(false);
        const t = Math.min(1, (agora() - inicio) / ms);
        definirVolume(el, curva(de, alvo, t));
        if (t >= 1) {
          rampas.delete(el);
          resolver(true);
        } else {
          setTimeout(passo, 15);
        }
      };
      passo();
    });
  }

  function cancelarRampa(el) {
    rampas.delete(el);
  }

  // ───────────────────────────── rastreamento ─────────────────────────────

  function tocandoComSom(el) {
    try {
      if (el.paused || el.ended) return false;
      if (el.muted || el.volume <= 0) return false;
      if (el.playbackRate === 0) return false;
      const d = el.duration;
      if (Number.isFinite(d) && d > 0 && d < duracaoMinimaS) return false;
      return true;
    } catch {
      return false;
    }
  }

  const EVENTOS_MIDIA = [
    'play',
    'playing',
    'pause',
    'ended',
    'volumechange',
    'emptied',
    'durationchange',
    'loadedmetadata',
    'ratechange',
    'abort',
    'error',
  ];

  function rastrear(el) {
    if (!(el instanceof Midia)) return;
    rastreados.add(el);
    if (comOuvintes.has(el)) return;
    comOuvintes.add(el);
    for (const tipo of EVENTOS_MIDIA) ouvir.call(el, tipo, aoEventoMidia, true);
  }

  function aoEventoMidia(ev) {
    if (eventosVistos.has(ev)) return;
    eventosVistos.add(ev);
    const el = ev.currentTarget instanceof Midia ? ev.currentTarget : ev.target;
    if (ev.type === 'play') {
      if (esperandoPlayNosso.has(el)) {
        esperandoPlayNosso.delete(el);
      } else if (pausadosPorNos.has(el)) {
        // A pessoa deu play na música por conta própria: ela manda.
        const { volumeOriginal } = pausadosPorNos.get(el);
        pausadosPorNos.delete(el);
        cancelarRampa(el);
        definirVolume(el, volumeOriginal);
        emitirEvento({ tipo: 'usuario-retomou' });
      }
    }
    agendarRelatorio();
  }

  // Descobre elementos que estão no DOM (inclusive os que tocam sozinhos com autoplay).
  for (const tipo of ['play', 'playing', 'volumechange', 'loadedmetadata']) {
    ouvir.call(
      window,
      tipo,
      (ev) => {
        if (ev.target instanceof Midia && !comOuvintes.has(ev.target)) {
          rastrear(ev.target);
          aoEventoMidia(ev);
        }
      },
      true,
    );
  }

  // Descobre elementos fora do DOM ou dentro de shadow DOM: todo play() passa por aqui.
  try {
    const playComRastreio = {
      play() {
        try {
          rastrear(this);
        } catch {
          /* nunca atrapalhar a página */
        }
        return playOriginal.apply(this, arguments);
      },
    }.play;
    Object.defineProperty(playComRastreio, 'toString', {
      value: () => playOriginal.toString(),
    });
    Object.defineProperty(Midia.prototype, 'play', {
      value: playComRastreio,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  } catch {
    /* se não der para trocar, ficamos só com os eventos do DOM */
  }

  // Guarda os controles que o próprio site registrou para as teclas de mídia.
  // Usá-los mantém a interface do site sincronizada (botão de play/pause certo).
  try {
    const Sessao = window.MediaSession;
    if (Sessao && Sessao.prototype.setActionHandler) {
      const setOriginal = Sessao.prototype.setActionHandler;
      Object.defineProperty(Sessao.prototype, 'setActionHandler', {
        value: function setActionHandler(acao, fn) {
          if (acao === 'play' || acao === 'pause') handlers[acao] = typeof fn === 'function' ? fn : null;
          return setOriginal.apply(this, arguments);
        },
        writable: true,
        configurable: true,
      });
      const desc = Object.getOwnPropertyDescriptor(Sessao.prototype, 'metadata');
      if (desc && desc.set) {
        Object.defineProperty(Sessao.prototype, 'metadata', {
          ...desc,
          set(v) {
            desc.set.call(this, v);
            agendarRelatorio();
          },
        });
      }
    }
  } catch {
    /* ok */
  }

  function metadados() {
    try {
      const m = navigator.mediaSession && navigator.mediaSession.metadata;
      if (!m) return null;
      const titulo = String(m.title || '').slice(0, 200);
      const artista = String(m.artist || '').slice(0, 200);
      const album = String(m.album || '').slice(0, 200);
      if (!titulo && !artista) return null;
      return { titulo, artista, album };
    } catch {
      return null;
    }
  }

  function limparRastreados() {
    for (const el of rastreados) {
      if (!el.isConnected && el.paused && !pausadosPorNos.has(el) && !abaixadosPorNos.has(el)) {
        rastreados.delete(el);
      }
    }
  }

  function estadoAtual() {
    limparRastreados();
    let tocando = false;
    for (const el of rastreados) {
      if (tocandoComSom(el)) {
        tocando = true;
        break;
      }
    }
    // Durante a nossa própria pausa/fade a fonte não deve parecer "tocando com som".
    return {
      tocando,
      temMidia: rastreados.size > 0,
      meta: metadados(),
      pausadosPorNos: pausadosPorNos.size,
      abaixadosPorNos: abaixadosPorNos.size,
    };
  }

  let ultimoEnviado = '';
  let timerRelatorio = 0;
  let vigia = 0;

  function agendarRelatorio() {
    if (timerRelatorio) return;
    timerRelatorio = setTimeout(() => {
      timerRelatorio = 0;
      relatar(false);
    }, 30);
  }

  function relatar(forcar) {
    const estado = estadoAtual();
    const texto = JSON.stringify(estado);
    // Enquanto algo toca, conferimos de vez em quando (mudanças sem evento, ex.: duração).
    if (estado.tocando && !vigia) {
      vigia = setInterval(() => relatar(false), 2000);
    } else if (!estado.tocando && vigia) {
      clearInterval(vigia);
      vigia = 0;
    }
    if (!forcar && texto === ultimoEnviado) return;
    // Páginas sem nenhuma mídia não precisam falar nada.
    if (!forcar && !ultimoEnviado && !estado.temMidia) return;
    ultimoEnviado = texto;
    emitir(EV_ESTADO, estado);
  }

  function emitir(tipo, dados) {
    try {
      despachar.call(document, new CustomEvent(tipo, { detail: JSON.stringify(dados) }));
    } catch {
      /* ok */
    }
  }

  function emitirEvento(dados) {
    emitir(EV_EVENTO, dados);
  }

  // ───────────────────────────── comandos ─────────────────────────────

  function chamarHandler(acao) {
    const fn = handlers[acao];
    if (!fn) return false;
    try {
      fn({ action: acao });
      return true;
    } catch {
      return false;
    }
  }

  async function pausar({ fadeMs = 0 } = {}) {
    const alvos = [...rastreados].filter(tocandoComSom);
    if (alvos.length === 0) return { ok: false, erro: 'nada-tocando' };
    for (const el of alvos) {
      const ducado = abaixadosPorNos.get(el);
      abaixadosPorNos.delete(el);
      pausadosPorNos.set(el, { volumeOriginal: ducado ? ducado.volumeOriginal : el.volume });
    }
    await Promise.all(alvos.map((el) => rampa(el, 0, fadeMs)));

    const usouSite = alvos.length === 1 && chamarHandler('pause');
    if (usouSite) await esperar(() => alvos.every((el) => el.paused), 400);
    for (const el of alvos) {
      if (!el.paused) {
        try {
          pauseOriginal.call(el);
        } catch {
          /* ok */
        }
      }
    }
    // Um respiro para o buffer de áudio esvaziar antes de devolver o volume (evita "estalo").
    await dormir(60);
    for (const el of alvos) {
      const info = pausadosPorNos.get(el);
      if (info) definirVolume(el, info.volumeOriginal);
    }
    relatar(true);
    return { ok: true, quantos: alvos.length };
  }

  async function retomar({ fadeMs = 0, voltarSegundos = 0 } = {}) {
    const entradas = [...pausadosPorNos];
    pausadosPorNos.clear();
    if (entradas.length === 0) return { ok: true, quantos: 0 };
    const originais = new Map(entradas.map(([el, info]) => [el, info.volumeOriginal]));
    const alvos = entradas.map(([el]) => el).filter((el) => el.paused && !el.ended);
    if (alvos.length === 0) {
      for (const [el, v] of originais) definirVolume(el, v);
      return { ok: true, quantos: 0 };
    }

    for (const el of alvos) {
      cancelarRampa(el);
      if (fadeMs > 0) definirVolume(el, 0);
      if (voltarSegundos > 0) {
        try {
          el.currentTime = Math.max(0, el.currentTime - voltarSegundos);
        } catch {
          /* ok */
        }
      }
      esperandoPlayNosso.add(el);
    }
    setTimeout(() => alvos.forEach((el) => esperandoPlayNosso.delete(el)), 3000);

    let bloqueado = false;
    const tocar = (el) => {
      try {
        const p = playOriginal.call(el);
        if (p && p.catch) {
          p.catch((e) => {
            if (e && e.name === 'NotAllowedError') bloqueado = true;
          });
        }
      } catch {
        /* ok */
      }
    };

    const usouSite = alvos.length === 1 && chamarHandler('play');
    if (usouSite) await esperar(() => alvos.every((el) => !el.paused), 500);
    for (const el of alvos) if (el.paused) tocar(el);

    // Só começa o fade quando o som realmente está saindo (depois de carregar o buffer).
    await esperar(() => alvos.every((el) => el.paused || el.readyState >= 3), 2500);

    const resultados = await Promise.all(
      alvos.map(async (el) => {
        const original = originais.get(el);
        if (el.paused) {
          definirVolume(el, original);
          return false;
        }
        await rampa(el, original, fadeMs);
        return true;
      }),
    );
    for (const [el, v] of originais) if (!alvos.includes(el)) definirVolume(el, v);
    relatar(true);
    const algum = resultados.some(Boolean);
    return algum ? { ok: true, quantos: alvos.length } : { ok: false, erro: bloqueado ? 'autoplay-bloqueado' : 'nao-tocou' };
  }

  async function abaixar({ fadeMs = 0, nivel = 0.2 } = {}) {
    const alvos = [...rastreados].filter(tocandoComSom);
    if (alvos.length === 0) return { ok: false, erro: 'nada-tocando' };
    await Promise.all(
      alvos.map((el) => {
        const info = abaixadosPorNos.get(el) || { volumeOriginal: el.volume };
        abaixadosPorNos.set(el, info);
        return rampa(el, info.volumeOriginal * nivel, fadeMs);
      }),
    );
    relatar(true);
    return { ok: true, quantos: alvos.length };
  }

  async function restaurar({ fadeMs = 0 } = {}) {
    const entradas = [...abaixadosPorNos];
    abaixadosPorNos.clear();
    await Promise.all(entradas.map(([el, info]) => rampa(el, info.volumeOriginal, fadeMs)));
    relatar(true);
    return { ok: true, quantos: entradas.length };
  }

  const COMANDOS = {
    pausar,
    retomar,
    abaixar,
    restaurar,
    async consultar() {
      return { ok: true, ...estadoAtual() };
    },
    async config(args = {}) {
      if (Number.isFinite(args.duracaoMinimaS)) duracaoMinimaS = Math.max(0, args.duracaoMinimaS);
      agendarRelatorio();
      return { ok: true };
    },
  };

  ouvir.call(document, EV_CMD, async (ev) => {
    let pedido;
    try {
      pedido = JSON.parse(ev.detail);
    } catch {
      return;
    }
    if (!pedido || typeof pedido.id !== 'string') return;
    const fn = COMANDOS[pedido.op];
    let resultado;
    try {
      resultado = fn ? await fn(pedido.args || {}) : { ok: false, erro: 'comando-desconhecido' };
    } catch (e) {
      resultado = { ok: false, erro: String((e && e.message) || e) };
    }
    emitir(EV_RESP, { id: pedido.id, resultado });
  });

  ouvir.call(document, EV_OLA, () => relatar(true));

  // Elementos que já existiam antes de chegarmos (injeção depois da instalação).
  try {
    for (const el of document.querySelectorAll('video, audio')) rastrear(el);
  } catch {
    /* ok */
  }
  agendarRelatorio();
})();
