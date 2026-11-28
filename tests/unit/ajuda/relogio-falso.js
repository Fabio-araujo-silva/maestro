// Relógio e timers falsos: deixam os testes do motor rodarem em milissegundos,
// com controle exato de "quanto tempo passou".

export function criarRelogio(inicio = 1_000_000) {
  let agora = inicio;
  let proximoId = 1;
  const timers = new Map();

  const esvaziar = () => new Promise((r) => setImmediate(r));

  return {
    agora: () => agora,
    agendar(fn, ms) {
      const id = proximoId++;
      timers.set(id, { quando: agora + Math.max(0, ms), fn });
      return id;
    },
    cancelar(id) {
      timers.delete(id);
    },
    pendentes: () => timers.size,
    /** Avança o tempo disparando os timers na ordem certa e deixando as promessas resolverem. */
    async avancar(ms) {
      const alvo = agora + ms;
      await esvaziar();
      for (;;) {
        let proximo = null;
        for (const [id, t] of timers) {
          if (t.quando <= alvo && (!proximo || t.quando < proximo[1].quando)) proximo = [id, t];
        }
        if (!proximo) break;
        timers.delete(proximo[0]);
        agora = Math.max(agora, proximo[1].quando);
        proximo[1].fn();
        await esvaziar();
      }
      agora = alvo;
      await esvaziar();
    },
    esvaziar,
  };
}
