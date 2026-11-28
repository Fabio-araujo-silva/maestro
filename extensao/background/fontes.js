// Ações sobre a fonte de música, do jeito que o motor espera.
//
// Fonte "aba": falamos com os quadros da aba pela ponte (content/ponte.js).
// Fonte "app": falamos com o ajudante instalado no computador.

const FOLGA_MS = 3000;

/**
 * @param {object} deps
 * @param {() => import('./motor.js').Motor} deps.motor
 * @param {import('./ajudante.js').Ajudante} deps.ajudante
 * @param {(abaId: number, quadroId: number, msg: object) => Promise<any>} deps.mandar
 *        envia uma mensagem a um quadro; rejeita se o quadro não existe mais
 * @param {(abaId: number) => Promise<void>} [deps.injetar]  reinjeta os scripts na aba
 * @param {(...a) => void} [deps.log]
 */
export function criarAcoes({ motor, ajudante, mandar, injetar, log = () => {} }) {
  async function comandarQuadro(abaId, quadroId, op, args, limiteMs) {
    try {
      const r = await mandar(abaId, quadroId, { tipo: 'comando', op, args, limiteMs });
      return r && typeof r === 'object' ? r : { ok: false, erro: 'resposta-vazia' };
    } catch (e) {
      const msg = String(e?.message ?? e);
      if (/Receiving end does not exist|No frame with id|No tab with id|Could not establish connection/i.test(msg)) {
        motor().removerQuadro(abaId, quadroId);
        return { ok: false, erro: 'quadro-sumiu' };
      }
      return { ok: false, erro: msg };
    }
  }

  async function comandarAba(abaId, quadros, op, args, limiteMs) {
    if (quadros.length === 0) return { ok: false, erro: 'sem-quadros' };
    const respostas = await Promise.all(quadros.map((q) => comandarQuadro(abaId, q, op, args, limiteMs)));
    const certos = respostas.filter((r) => r.ok);
    if (certos.length === 0) return respostas.find((r) => r.erro !== 'quadro-sumiu') ?? respostas[0];
    return { ok: true, quantos: certos.reduce((s, r) => s + (r.quantos ?? 0), 0) };
  }

  // Quadros para mandar comandos: os que tocam; senão, todos os conhecidos; senão o principal (0).
  function quadrosAlvo(abaId, soTocando) {
    const m = motor();
    const tocando = m.quadrosTocandoDe(abaId);
    if (soTocando && tocando.length) return tocando;
    const todos = m.quadrosDe(abaId);
    return todos.length ? todos : [0];
  }

  async function consultarAba(abaId) {
    const quadros = quadrosAlvo(abaId, false);
    const respostas = await Promise.all(quadros.map((q) => comandarQuadro(abaId, q, 'consultar', {}, 1500)));
    let tocando = false;
    respostas.forEach((r, i) => {
      if (!r.ok) return;
      motor().atualizarQuadro(abaId, quadros[i], { tocando: !!r.tocando, meta: r.meta ?? null });
      if (r.tocando) tocando = true;
    });
    const algumRespondeu = respostas.some((r) => r.ok);
    return { tocando, algumRespondeu };
  }

  return {
    async fonteTocando(fonte) {
      if (fonte.tipo === 'aba') {
        let { tocando, algumRespondeu } = await consultarAba(fonte.abaId);
        if (!algumRespondeu && injetar) {
          // A aba pode ter sido aberta antes da extensão: injeta e tenta de novo.
          await injetar(fonte.abaId).catch(() => {});
          ({ tocando } = await consultarAba(fonte.abaId));
        }
        return tocando;
      }
      const r = await ajudante.pedir('status', { app: fonte.app }, 4000);
      if (!r.ok) {
        log('status do app falhou', r.erro);
        return false;
      }
      return !!r.tocando;
    },

    async pausar(fonte, { fadeMs = 0 } = {}) {
      if (fonte.tipo === 'aba') {
        return comandarAba(fonte.abaId, quadrosAlvo(fonte.abaId, true), 'pausar', { fadeMs }, fadeMs + FOLGA_MS);
      }
      ajudante.definirManterConectado(true, 'pausa');
      const r = await ajudante.pedir('pausar', { app: fonte.app, fadeMs }, fadeMs + FOLGA_MS + 2000);
      if (!r.ok) ajudante.definirManterConectado(false, 'pausa');
      return r;
    },

    async retomar(fonte, { fadeMs = 0, voltarSegundos = 0 } = {}) {
      if (fonte.tipo === 'aba') {
        // A ponte pede o fade só depois que o som voltou a sair (pode levar um tempo para carregar).
        return comandarAba(
          fonte.abaId,
          quadrosAlvo(fonte.abaId, false),
          'retomar',
          { fadeMs, voltarSegundos },
          fadeMs + FOLGA_MS + 2500,
        );
      }
      const r = await ajudante.pedir('tocar', { app: fonte.app, fadeMs, voltarSegundos }, fadeMs + FOLGA_MS + 3000);
      ajudante.definirManterConectado(false, 'pausa');
      return r;
    },

    async abaixar(fonte, { fadeMs = 0, nivel = 0.2 } = {}) {
      if (fonte.tipo === 'aba') {
        return comandarAba(fonte.abaId, quadrosAlvo(fonte.abaId, true), 'abaixar', { fadeMs, nivel }, fadeMs + FOLGA_MS);
      }
      ajudante.definirManterConectado(true, 'pausa');
      return ajudante.pedir('abaixar', { app: fonte.app, fadeMs, nivel }, fadeMs + FOLGA_MS + 2000);
    },

    async restaurar(fonte, { fadeMs = 0 } = {}) {
      if (fonte.tipo === 'aba') {
        return comandarAba(fonte.abaId, quadrosAlvo(fonte.abaId, false), 'restaurar', { fadeMs }, fadeMs + FOLGA_MS);
      }
      const r = await ajudante.pedir('restaurar', { app: fonte.app, fadeMs }, fadeMs + FOLGA_MS + 2000);
      ajudante.definirManterConectado(false, 'pausa');
      return r;
    },

    consultarAba,
  };
}
