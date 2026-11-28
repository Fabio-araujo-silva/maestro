// Selo (badge) e dica (tooltip) do ícone do Maestro na barra do Chrome.
import { FASE } from './motor.js';

const CORES = {
  desligado: '#6b7280',
  pausado: '#f59e0b',
  abaixado: '#38bdf8',
  pronto: '#22c55e',
  erro: '#ef4444',
};

const t = (chave, subs) => {
  try {
    return chrome.i18n.getMessage(chave, subs) || chave;
  } catch {
    return chave;
  }
};

/** Calcula o que mostrar no ícone a partir do estado do motor (função pura, testável). */
export function aparenciaDoIcone(estado, traduzir = t) {
  const nome = traduzir('extName');
  if (!estado.ligado) {
    return { texto: 'off', cor: CORES.desligado, dica: `${nome} — ${traduzir('tipDisabled')}` };
  }
  if (!estado.fonte) {
    return { texto: '', cor: CORES.pronto, dica: `${nome} — ${traduzir('tipNoSource')}` };
  }
  const comFontePausada = [FASE.PAUSADO, FASE.AGUARDANDO, FASE.PAUSANDO].includes(estado.fase);
  if (comFontePausada && estado.aplicado !== null) {
    const quem = estado.motivo?.titulo || traduzir('somethingElse');
    if (estado.aplicado === 'abaixar') {
      return { texto: '↓', cor: CORES.abaixado, dica: `${nome} — ${traduzir('tipDucked', [quem])}` };
    }
    return { texto: '❚❚', cor: CORES.pausado, dica: `${nome} — ${traduzir('tipPaused', [quem])}` };
  }
  if (estado.ultimoErro) {
    return { texto: '!', cor: CORES.erro, dica: `${nome} — ${traduzir('tipError')}` };
  }
  const fonte = estado.fonte.tipo === 'app' ? estado.fonte.titulo || 'Spotify' : estado.fonte.titulo || traduzir('aTab');
  return { texto: '♪', cor: CORES.pronto, dica: `${nome} — ${traduzir('tipWatching', [fonte])}` };
}

let ultima = '';

export async function atualizarIcone(estado) {
  const a = aparenciaDoIcone(estado);
  const chave = JSON.stringify(a);
  if (chave === ultima) return;
  ultima = chave;
  try {
    await Promise.all([
      chrome.action.setBadgeText({ text: a.texto }),
      chrome.action.setBadgeBackgroundColor({ color: a.cor }),
      chrome.action.setTitle({ title: a.dica.slice(0, 250) }),
      chrome.action.setBadgeTextColor?.({ color: '#ffffff' }),
    ]);
  } catch {
    ultima = '';
  }
}
