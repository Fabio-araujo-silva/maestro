// Registro de diagnóstico: guarda as últimas linhas do que o Maestro decidiu.
// Fica só na memória do navegador (chrome.storage.session), nunca sai do computador.
// A página de configurações tem um botão "Copiar diagnóstico" para relatos de problema.

const MAXIMO = 300;

export function criarRegistro({ agora = () => Date.now(), espelharNoConsole = false } = {}) {
  let linhas = [];

  function formatar(valor) {
    if (valor instanceof Error) return valor.message;
    if (typeof valor === 'string') return valor;
    try {
      return JSON.stringify(valor);
    } catch {
      return String(valor);
    }
  }

  function log(...partes) {
    const linha = `${new Date(agora()).toISOString().slice(11, 23)} ${partes.map(formatar).join(' ')}`;
    linhas.push(linha.slice(0, 500));
    if (linhas.length > MAXIMO) linhas = linhas.slice(-MAXIMO);
    if (espelharNoConsole) console.log('[Maestro]', ...partes);
  }

  return {
    log,
    linhas: () => [...linhas],
    /** Junta linhas salvas de uma vida anterior do service worker. */
    restaurar(salvas) {
      if (Array.isArray(salvas)) linhas = [...salvas.slice(-MAXIMO), ...linhas].slice(-MAXIMO);
    },
  };
}
