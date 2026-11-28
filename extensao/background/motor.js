// O motor do Maestro: decide QUANDO pausar e QUANDO devolver a música.
//
// Ele não sabe nada de Chrome. Recebe fatos ("a aba 12 começou a tocar",
// "a aba 12 ficou muda") e chama ações injetadas ("pause a fonte", "retome a fonte").
// Isso deixa toda a lógica testável com um relógio falso (ver tests/unit/motor.test.js).
//
// Ciclo de vida de uma interrupção:
//
//   OCIOSO ──(outro áudio começa)──► ARMANDO ──(durou o atraso de ativação)──► PAUSANDO
//     ▲                                │ (parou antes)                           │
//     │◄───────────────────────────────┘                                         ▼
//     │                                                                       PAUSADO
//     │                                                   (outro áudio parou)    │  ▲ (voltou a tocar)
//     │                                                                          ▼  │
//     └──────────────── RETOMANDO ◄──(passou a tolerância)────────────────── AGUARDANDO

import { normalizarConfig, siteIgnorado } from './config.js';

export const FASE = Object.freeze({
  OCIOSO: 'ocioso',
  ARMANDO: 'armando',
  PAUSANDO: 'pausando',
  PAUSADO: 'pausado',
  AGUARDANDO: 'aguardando',
  RETOMANDO: 'retomando',
});

// Depois que um <video>/<audio> para, o Chrome ainda marca a aba como "audível"
// por ~2 s. Nesse intervalo ignoramos o "audível" da aba para não segurar a música à toa.
export const ECO_AUDIVEL_MS = 3000;

// Depois de reiniciar (o Chrome desliga o service worker quando está ocioso),
// esperamos um instante para as abas se reapresentarem antes de concluir que a
// interrupção acabou. O estado das abas é salvo, então isso é só uma margem.
export const AQUECIMENTO_MS = 400;

const FASES_COM_FONTE_PAUSADA = new Set([FASE.PAUSADO, FASE.AGUARDANDO]);

function abaVazia() {
  return {
    quadros: new Map(),
    audivel: false,
    audivelDesde: 0,
    mudo: false,
    titulo: '',
    url: '',
    ultimaParadaMidia: -Infinity,
  };
}

export class Motor {
  /**
   * @param {object} deps
   * @param {() => number} deps.relogio            agora em ms
   * @param {(fn: Function, ms: number) => any} deps.agendar
   * @param {(h: any) => void} deps.cancelar
   * @param {object} deps.acoes
   * @param {(fonte, ctx) => Promise<boolean|null>} deps.acoes.fonteTocando
   * @param {(fonte, opcoes) => Promise<{ok: boolean, erro?: string}>} deps.acoes.pausar
   * @param {(fonte, opcoes) => Promise<{ok: boolean, erro?: string}>} deps.acoes.retomar
   * @param {(fonte, opcoes) => Promise<{ok: boolean, erro?: string}>} deps.acoes.abaixar
   * @param {(fonte, opcoes) => Promise<{ok: boolean, erro?: string}>} deps.acoes.restaurar
   * @param {(estado) => void} [deps.aoMudar]
   * @param {(...args) => void} [deps.log]
   */
  constructor({ relogio, agendar, cancelar, acoes, aoMudar, log, config } = {}) {
    this.relogio = relogio ?? (() => Date.now());
    this.agendar = agendar ?? ((fn, ms) => setTimeout(fn, ms));
    this.cancelar = cancelar ?? ((h) => clearTimeout(h));
    this.acoes = acoes;
    this.aoMudar = aoMudar ?? (() => {});
    this.log = log ?? (() => {});

    this.config = normalizarConfig(config);
    this.fonte = null;
    this.abas = new Map();

    this.fase = FASE.OCIOSO;
    this.desde = this.relogio();
    // O que fizemos com a fonte: null, 'pausar' ou 'abaixar'.
    this.aplicado = null;
    // true quando já reagimos (ou decidimos não reagir) à interrupção atual.
    // Só zera quando a interrupção termina: assim cada interrupção é tratada uma vez.
    this.interrupcaoTratada = false;
    this.motivo = null;
    this.ultimoErro = null;
    this.aquecendoAte = 0;

    this._timerFase = null;
    this._timerReavaliar = null;
    this._reavaliarEm = Infinity;
    // Incrementa sempre que fonte/ligado mudam: resultados de ações antigas são descartados.
    this._geracao = 0;
    this._fila = Promise.resolve();
  }

  // ───────────────────────────── entradas ─────────────────────────────

  definirConfig(bruto) {
    const antes = this.config;
    this.config = normalizarConfig(bruto);
    if (antes.ligado !== this.config.ligado) this._aoMudarLigado(this.config.ligado);
    this._avaliar();
  }

  definirLigado(ligado) {
    this.definirConfig({ ...this.config, ligado: !!ligado });
  }

  /** Troca a fonte de música. `null` remove. */
  definirFonte(fonte) {
    const mesma = mesmaFonte(this.fonte, fonte);
    if (mesma) {
      // Só atualiza título/url para exibição.
      if (fonte) this.fonte = { ...this.fonte, ...fonte };
      this._emitir();
      return;
    }
    this._geracao++;
    this._cancelarTimerFase();
    this.fonte = fonte ? { ...fonte } : null;
    this.aplicado = null;
    this.ultimoErro = null;
    this._mudarFase(FASE.OCIOSO);
    // Não reagimos a uma interrupção que já estava rolando quando a pessoa escolheu a fonte.
    this.interrupcaoTratada = this._interrupcaoAtual() !== null;
    this._avaliar();
  }

  atualizarQuadro(abaId, quadroId, { tocando = false, meta = null } = {}) {
    const aba = this._aba(abaId);
    const antes = aba.quadros.get(quadroId);
    if (antes?.tocando && !tocando) aba.ultimaParadaMidia = this.relogio();
    aba.quadros.set(quadroId, { tocando: !!tocando, meta: meta ?? antes?.meta ?? null, em: this.relogio() });
    this._avaliar();
  }

  removerQuadro(abaId, quadroId) {
    const aba = this.abas.get(abaId);
    if (!aba) return;
    const antes = aba.quadros.get(quadroId);
    if (antes?.tocando) aba.ultimaParadaMidia = this.relogio();
    aba.quadros.delete(quadroId);
    this._avaliar();
  }

  /** Apaga todos os quadros de uma aba (navegou para outra página). */
  limparQuadros(abaId) {
    const aba = this.abas.get(abaId);
    if (!aba) return;
    if ([...aba.quadros.values()].some((q) => q.tocando)) aba.ultimaParadaMidia = this.relogio();
    aba.quadros.clear();
    this._avaliar();
  }

  atualizarAba(abaId, dados = {}) {
    const aba = this._aba(abaId);
    if (typeof dados.audivel === 'boolean' && dados.audivel !== aba.audivel) {
      aba.audivel = dados.audivel;
      aba.audivelDesde = this.relogio();
    }
    if (typeof dados.mudo === 'boolean') aba.mudo = dados.mudo;
    if (typeof dados.titulo === 'string') aba.titulo = dados.titulo;
    if (typeof dados.url === 'string') aba.url = dados.url;
    if (this.fonte?.tipo === 'aba' && this.fonte.abaId === abaId) {
      if (typeof dados.titulo === 'string') this.fonte.titulo = dados.titulo;
      if (typeof dados.url === 'string') this.fonte.url = dados.url;
    }
    this._avaliar();
  }

  removerAba(abaId) {
    this.abas.delete(abaId);
    if (this.fonte?.tipo === 'aba' && this.fonte.abaId === abaId) {
      this.definirFonte(null);
      return;
    }
    this._avaliar();
  }

  /** O Chrome trocou a aba por outra (pré-renderização). */
  substituirAba(novaId, velhaId) {
    const velha = this.abas.get(velhaId);
    if (velha) {
      this.abas.delete(velhaId);
      this.abas.set(novaId, velha);
    }
    if (this.fonte?.tipo === 'aba' && this.fonte.abaId === velhaId) {
      this.fonte = { ...this.fonte, abaId: novaId };
    }
    this._avaliar();
  }

  /**
   * A própria pessoa deu play na música enquanto a outra coisa tocava.
   * Respeitamos: paramos de controlar a fonte até essa interrupção acabar.
   */
  usuarioRetomouFonte() {
    if (!FASES_COM_FONTE_PAUSADA.has(this.fase) && this.fase !== FASE.PAUSANDO) return;
    this.log('pessoa retomou a fonte por conta própria');
    this._geracao++;
    this._cancelarTimerFase();
    this.aplicado = null;
    this.interrupcaoTratada = true;
    this._mudarFase(FASE.OCIOSO);
    this._avaliar();
  }

  /** Botão "voltar a música agora". */
  retomarAgora() {
    if (!FASES_COM_FONTE_PAUSADA.has(this.fase)) return false;
    this._cancelarTimerFase();
    this._retomar({ manual: true });
    return true;
  }

  /** Reconstrói o estado salvo antes de o service worker ser desligado. */
  restaurar(salvo) {
    if (!salvo || typeof salvo !== 'object') return;
    this.fonte = salvo.fonte ?? null;
    this.aplicado = salvo.aplicado ?? null;
    this.interrupcaoTratada = !!salvo.interrupcaoTratada;
    this.motivo = salvo.motivo ?? null;
    if (Array.isArray(salvo.abas)) {
      for (const [id, a] of salvo.abas) {
        const aba = abaVazia();
        aba.audivel = !!a.audivel;
        aba.audivelDesde = a.audivelDesde ?? 0;
        aba.mudo = !!a.mudo;
        aba.titulo = a.titulo ?? '';
        aba.url = a.url ?? '';
        aba.ultimaParadaMidia = a.ultimaParadaMidia ?? -Infinity;
        for (const [qid, q] of a.quadros ?? []) aba.quadros.set(qid, q);
        this.abas.set(id, aba);
      }
    }
    let fase = salvo.fase;
    // Se morremos no meio de uma ação, assumimos o cenário mais seguro.
    if (fase === FASE.PAUSANDO) fase = this.aplicado ? FASE.PAUSADO : FASE.OCIOSO;
    if (fase === FASE.RETOMANDO || fase === FASE.ARMANDO) fase = FASE.OCIOSO;
    if (FASES_COM_FONTE_PAUSADA.has(fase) && (!this.aplicado || !this.fonte)) fase = FASE.OCIOSO;
    if (fase === FASE.AGUARDANDO) fase = FASE.PAUSADO; // o _avaliar refaz a espera
    this.fase = Object.values(FASE).includes(fase) ? fase : FASE.OCIOSO;
    if (this.fase === FASE.OCIOSO) this.aplicado = null;
    this.desde = salvo.desde ?? this.relogio();
    this.aquecendoAte = this.relogio() + AQUECIMENTO_MS;
    this._avaliar();
  }

  /** Estado serializável para guardar no chrome.storage.session. */
  serializar() {
    return {
      fase: this.fase,
      desde: this.desde,
      fonte: this.fonte,
      aplicado: this.aplicado,
      interrupcaoTratada: this.interrupcaoTratada,
      motivo: this.motivo,
      abas: [...this.abas].map(([id, a]) => [
        id,
        {
          audivel: a.audivel,
          audivelDesde: a.audivelDesde,
          mudo: a.mudo,
          titulo: a.titulo,
          url: a.url,
          ultimaParadaMidia: Number.isFinite(a.ultimaParadaMidia) ? a.ultimaParadaMidia : null,
          quadros: [...a.quadros],
        },
      ]),
    };
  }

  /** Resumo para o popup e para o ícone. */
  estado() {
    const fonteAba = this.fonte?.tipo === 'aba' ? this.abas.get(this.fonte.abaId) : null;
    return {
      ligado: this.config.ligado,
      modo: this.config.modo,
      fase: this.fase,
      desde: this.desde,
      fonte: this.fonte,
      fonteTocando: fonteAba ? [...fonteAba.quadros.values()].some((q) => q.tocando) : null,
      fonteMeta: fonteAba ? metaDe(fonteAba) : null,
      aplicado: this.aplicado,
      motivo: this.motivo,
      interrompendo: this._interrupcaoAtual() !== null,
      ultimoErro: this.ultimoErro,
    };
  }

  /** Abas que estão tocando algo agora (para o popup sugerir como fonte). */
  abasTocando() {
    const lista = [];
    for (const [id, aba] of this.abas) {
      const midia = [...aba.quadros.values()].some((q) => q.tocando);
      if (midia || aba.audivel) lista.push({ abaId: id, titulo: aba.titulo, url: aba.url, meta: metaDe(aba) });
    }
    return lista;
  }

  /** Quadros conhecidos de uma aba (para mandar comandos só a quem tem mídia). */
  quadrosDe(abaId) {
    const aba = this.abas.get(abaId);
    return aba ? [...aba.quadros.keys()] : [];
  }

  quadrosTocandoDe(abaId) {
    const aba = this.abas.get(abaId);
    return aba ? [...aba.quadros].filter(([, q]) => q.tocando).map(([id]) => id) : [];
  }

  // ───────────────────────────── núcleo ─────────────────────────────

  _aba(id) {
    let aba = this.abas.get(id);
    if (!aba) {
      aba = abaVazia();
      this.abas.set(id, aba);
    }
    return aba;
  }

  /** Quem está interrompendo agora? Devolve {abaId, titulo, url} ou null. */
  _interrupcaoAtual() {
    const agora = this.relogio();
    const c = this.config;
    let proximaMudanca = Infinity;
    let achada = null;
    for (const [id, aba] of this.abas) {
      if (this.fonte?.tipo === 'aba' && this.fonte.abaId === id) continue;
      if (aba.mudo) continue;
      if (siteIgnorado(aba.url, c.sitesIgnorados)) continue;
      const midia = [...aba.quadros.values()].some((q) => q.tocando);
      let conta = midia;
      if (!conta && c.detectarQualquerSom && aba.audivel) {
        // O "audível" só começa a valer depois do eco da última mídia que parou
        // e precisa durar somMinimoMs seguidos.
        const fimDoEco = aba.ultimaParadaMidia + ECO_AUDIVEL_MS;
        const pronto = Math.max(aba.audivelDesde, fimDoEco) + c.somMinimoMs;
        if (agora >= pronto) conta = true;
        else proximaMudanca = Math.min(proximaMudanca, pronto);
      }
      if (conta && !achada) achada = { abaId: id, titulo: aba.titulo, url: aba.url };
    }
    this._proximaMudancaAudivel = proximaMudanca;
    return achada;
  }

  _avaliar() {
    const atual = this._interrupcaoAtual();
    const ativa = atual !== null && this.config.ligado && this.fonte !== null;
    this._agendarReavaliacao(this._proximaMudancaAudivel);
    if (ativa) this.motivo = atual;

    switch (this.fase) {
      case FASE.OCIOSO:
        if (!ativa) {
          this.interrupcaoTratada = false;
          if (atual === null) this.motivo = null;
        } else if (!this.interrupcaoTratada) {
          this._mudarFase(FASE.ARMANDO);
          this._timerFase = this.agendar(() => {
            this._timerFase = null;
            this._armar();
          }, this.config.atrasoAtivacaoMs);
        }
        break;

      case FASE.ARMANDO:
        if (!ativa) {
          this._cancelarTimerFase();
          this._mudarFase(FASE.OCIOSO);
          this.interrupcaoTratada = false;
        }
        break;

      case FASE.PAUSADO:
        if (!ativa) {
          const agora = this.relogio();
          if (agora < this.aquecendoAte) {
            this._agendarReavaliacao(this.aquecendoAte);
            break;
          }
          if (!this.config.ligado || !this.fonte) {
            this._retomar({ manual: false });
            break;
          }
          this._mudarFase(FASE.AGUARDANDO);
          this._timerFase = this.agendar(() => {
            this._timerFase = null;
            this._retomar({ manual: false });
          }, this.config.toleranciaMs);
        }
        break;

      case FASE.AGUARDANDO:
        if (ativa) {
          this._cancelarTimerFase();
          this._mudarFase(FASE.PAUSADO);
        }
        break;

      default:
        // PAUSANDO / RETOMANDO: esperamos a ação terminar; ela chama _avaliar de novo.
        break;
    }
    this._emitir();
  }

  async _armar() {
    if (this.fase !== FASE.ARMANDO) return;
    const fonte = this.fonte;
    const geracao = this._geracao;
    const modo = this.config.modo;
    this._mudarFase(FASE.PAUSANDO);
    this._emitir();

    await this._enfileirar(async () => {
      let tocando = null;
      try {
        tocando = await this.acoes.fonteTocando(fonte, { motor: this });
      } catch (e) {
        this.log('falha ao consultar a fonte', e);
      }
      if (geracao !== this._geracao) return;
      if (!tocando) {
        // A música já estava parada: não há nada para pausar nem para devolver depois.
        this.interrupcaoTratada = true;
        this._mudarFase(FASE.OCIOSO);
        return;
      }
      const acao = modo === 'abaixar' ? this.acoes.abaixar : this.acoes.pausar;
      const opcoes =
        modo === 'abaixar'
          ? { fadeMs: this.config.fadeSaidaMs, nivel: this.config.volumeAbaixado }
          : { fadeMs: this.config.fadeSaidaMs };
      let r;
      try {
        r = await acao.call(this.acoes, fonte, opcoes);
      } catch (e) {
        r = { ok: false, erro: String(e?.message ?? e) };
      }
      if (geracao !== this._geracao) return;
      this.interrupcaoTratada = true;
      if (r?.ok) {
        this.aplicado = modo;
        this.ultimoErro = null;
        this._mudarFase(FASE.PAUSADO);
      } else {
        this.ultimoErro = r?.erro ?? 'falha-ao-pausar';
        this.log('não consegui pausar a fonte', this.ultimoErro);
        this._mudarFase(FASE.OCIOSO);
      }
    });
    this._avaliar();
  }

  async _retomar({ manual }) {
    if (!FASES_COM_FONTE_PAUSADA.has(this.fase)) return;
    const fonte = this.fonte;
    const aplicado = this.aplicado;
    const geracao = this._geracao;
    this._mudarFase(FASE.RETOMANDO);
    this._emitir();

    await this._enfileirar(async () => {
      if (fonte && aplicado) {
        const acao = aplicado === 'abaixar' ? this.acoes.restaurar : this.acoes.retomar;
        const opcoes = { fadeMs: this.config.fadeEntradaMs, voltarSegundos: this.config.voltarSegundos };
        let r;
        try {
          r = await acao.call(this.acoes, fonte, opcoes);
        } catch (e) {
          r = { ok: false, erro: String(e?.message ?? e) };
        }
        if (!r?.ok) {
          this.ultimoErro = r?.erro ?? 'falha-ao-retomar';
          this.log('não consegui retomar a fonte', this.ultimoErro);
        } else {
          this.ultimoErro = null;
        }
      }
      if (geracao !== this._geracao && this.fase !== FASE.RETOMANDO) return;
      this.aplicado = null;
      // Voltar manualmente "consome" a interrupção atual; voltar sozinho deixa
      // uma nova interrupção (outro vídeo que começou durante o fade) ser tratada.
      this.interrupcaoTratada = manual ? this._interrupcaoAtual() !== null : false;
      this._mudarFase(FASE.OCIOSO);
    });
    this._avaliar();
  }

  _aoMudarLigado(ligado) {
    if (ligado) return;
    if (this.fase === FASE.ARMANDO) {
      this._cancelarTimerFase();
      this._mudarFase(FASE.OCIOSO);
    }
    if (FASES_COM_FONTE_PAUSADA.has(this.fase)) {
      // Desligou com a música pausada: devolve na hora.
      this._cancelarTimerFase();
      this._retomar({ manual: true });
    }
    // Se estiver PAUSANDO, deixamos a ação terminar: o _avaliar vê que está
    // desligado e devolve a música logo em seguida.
  }

  _enfileirar(tarefa) {
    const p = this._fila.then(tarefa, tarefa);
    this._fila = p.catch(() => {});
    return p;
  }

  _mudarFase(fase) {
    if (this.fase === fase) return;
    this.log(`fase: ${this.fase} → ${fase}`);
    this.fase = fase;
    this.desde = this.relogio();
  }

  _cancelarTimerFase() {
    if (this._timerFase !== null) {
      this.cancelar(this._timerFase);
      this._timerFase = null;
    }
  }

  _agendarReavaliacao(quando) {
    if (!Number.isFinite(quando)) return;
    const agora = this.relogio();
    if (quando <= agora) return;
    if (this._timerReavaliar !== null && this._reavaliarEm <= quando) return;
    if (this._timerReavaliar !== null) this.cancelar(this._timerReavaliar);
    this._reavaliarEm = quando;
    this._timerReavaliar = this.agendar(() => {
      this._timerReavaliar = null;
      this._reavaliarEm = Infinity;
      this._avaliar();
    }, quando - agora + 1);
  }

  _emitir() {
    try {
      this.aoMudar(this.estado());
    } catch (e) {
      this.log('erro no aoMudar', e);
    }
  }
}

export function mesmaFonte(a, b) {
  if (!a || !b) return a === b;
  if (a.tipo !== b.tipo) return false;
  if (a.tipo === 'aba') return a.abaId === b.abaId;
  return a.app === b.app;
}

function metaDe(aba) {
  for (const q of aba.quadros.values()) if (q.tocando && q.meta) return q.meta;
  for (const q of aba.quadros.values()) if (q.meta) return q.meta;
  return null;
}
