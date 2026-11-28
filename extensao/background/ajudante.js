// Cliente do "ajudante": um programinha que roda no computador e controla
// apps de música fora do navegador (Spotify, Apple Music, Deezer…).
//
// O Chrome não deixa extensões mexerem em outros programas. O jeito oficial
// é o Native Messaging: o Chrome abre o ajudante e trocamos mensagens JSON
// pela entrada/saída padrão dele. Ver a pasta ajudante/ do repositório.

export const NOME_HOST = 'com.maestro.ajudante';

// Traduz as mensagens de erro do Chrome para códigos que a interface entende.
export function classificarErro(mensagem) {
  const m = String(mensagem || '');
  if (/not found|não encontrado|no such native/i.test(m)) return 'ajudante-ausente';
  if (/forbidden|proibido|not allowed/i.test(m)) return 'ajudante-sem-permissao';
  if (/exited|encerrado|terminated/i.test(m)) return 'ajudante-encerrou';
  if (/error when communicating|communicat/i.test(m)) return 'ajudante-falhou';
  return m ? 'ajudante-falhou' : 'ajudante-desconectou';
}

export class Ajudante {
  /**
   * @param {object} [opcoes]
   * @param {(nome: string) => any} [opcoes.conectar]  chrome.runtime.connectNative
   * @param {() => string|undefined} [opcoes.lerErro]  chrome.runtime.lastError?.message
   * @param {number} [opcoes.ociosoMs]  desconecta depois desse tempo sem uso
   */
  constructor({ conectar, lerErro, ociosoMs = 60000, log } = {}) {
    this.conectar = conectar ?? ((nome) => chrome.runtime.connectNative(nome));
    this.lerErro = lerErro ?? (() => globalThis.chrome?.runtime?.lastError?.message);
    this.ociosoMs = ociosoMs;
    this.log = log ?? (() => {});
    this.porta = null;
    this.pendentes = new Map();
    this.seq = 0;
    this.estado = 'desconhecido'; // desconhecido | conectado | ausente | erro
    this.ultimoErro = null;
    this.info = null; // resposta do 'ola' (versão, sistema, apps)
    // Motivos para manter o ajudante aberto (ex.: 'fonte' enquanto a música é um app,
    // 'pausa' enquanto a música está pausada por nós). Sem motivos, fecha quando ocioso.
    this.motivos = new Set();
    this._timerOcioso = null;
    this._aoMudar = new Set();
  }

  aoMudar(fn) {
    this._aoMudar.add(fn);
    return () => this._aoMudar.delete(fn);
  }

  resumo() {
    return { estado: this.estado, ultimoErro: this.ultimoErro, info: this.info };
  }

  /** Manda um pedido e espera a resposta. Nunca rejeita: devolve {ok:false, erro} em falhas. */
  pedir(op, args = {}, limiteMs = 6000) {
    const porta = this._garantirPorta();
    if (!porta) return Promise.resolve({ ok: false, erro: this.ultimoErro || 'ajudante-ausente' });
    const id = ++this.seq;
    return new Promise((resolver) => {
      const timer = setTimeout(() => {
        this.pendentes.delete(id);
        resolver({ ok: false, erro: 'ajudante-demorou' });
        this._agendarOcioso();
      }, limiteMs);
      this.pendentes.set(id, { resolver, timer });
      this._cancelarOcioso();
      try {
        porta.postMessage({ ...args, id, op });
      } catch (e) {
        clearTimeout(timer);
        this.pendentes.delete(id);
        this._fechar(classificarErro(e && e.message));
        resolver({ ok: false, erro: this.ultimoErro });
      }
    });
  }

  /** Testa a conexão e guarda as informações do ajudante. */
  async ola() {
    const r = await this.pedir('ola', {}, 8000);
    if (r.ok) {
      this.info = { versao: r.versao, sistema: r.sistema, apps: r.apps || [] };
      this._mudou();
    }
    return r;
  }

  desconectar() {
    this._fechar(null);
  }

  get manterConectado() {
    return this.motivos.size > 0;
  }

  /**
   * Mantém o ajudante aberto enquanto houver algum motivo (resposta em ~10 ms em vez
   * de ~1 s de partida a frio). Cada parte do código usa o próprio motivo.
   */
  definirManterConectado(sim, motivo = 'geral') {
    if (sim) this.motivos.add(motivo);
    else this.motivos.delete(motivo);
    if (this.manterConectado) this._cancelarOcioso();
    else this._agendarOcioso();
  }

  /** true se há uma conexão aberta agora. */
  get conectado() {
    return this.porta !== null;
  }

  _garantirPorta() {
    if (this.porta) return this.porta;
    let porta;
    try {
      porta = this.conectar(NOME_HOST);
    } catch (e) {
      this.estado = 'ausente';
      this.ultimoErro = classificarErro(e && e.message) || 'ajudante-ausente';
      this._mudou();
      return null;
    }
    this.porta = porta;
    porta.onMessage.addListener((msg) => this._aoReceber(msg));
    porta.onDisconnect.addListener(() => {
      if (this.porta !== porta) return;
      const erro = classificarErro(this.lerErro());
      this.log('ajudante desconectou:', erro);
      this._fechar(erro);
    });
    return porta;
  }

  _aoReceber(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (this.estado !== 'conectado') {
      this.estado = 'conectado';
      this.ultimoErro = null;
      this._mudou();
    }
    const pendente = this.pendentes.get(msg.id);
    if (!pendente) return;
    this.pendentes.delete(msg.id);
    clearTimeout(pendente.timer);
    pendente.resolver({ ok: !!msg.ok, ...msg });
    if (this.pendentes.size === 0) this._agendarOcioso();
  }

  _fechar(erro) {
    const porta = this.porta;
    this.porta = null;
    this._cancelarOcioso();
    if (porta) {
      try {
        porta.disconnect();
      } catch {
        /* já estava fechada */
      }
    }
    for (const [, p] of this.pendentes) {
      clearTimeout(p.timer);
      p.resolver({ ok: false, erro: erro || 'ajudante-desconectou' });
    }
    this.pendentes.clear();
    if (erro) {
      this.estado = erro === 'ajudante-ausente' ? 'ausente' : 'erro';
      this.ultimoErro = erro;
    }
    // Desconexão nossa (ociosidade) não muda o estado: o ajudante continua instalado.
    this._mudou();
  }

  _agendarOcioso() {
    this._cancelarOcioso();
    if (this.manterConectado || !this.porta || this.pendentes.size > 0) return;
    this._timerOcioso = setTimeout(() => this._fechar(null), this.ociosoMs);
  }

  _cancelarOcioso() {
    if (this._timerOcioso) clearTimeout(this._timerOcioso);
    this._timerOcioso = null;
  }

  _mudou() {
    for (const fn of this._aoMudar) {
      try {
        fn(this.resumo());
      } catch {
        /* ok */
      }
    }
  }
}
