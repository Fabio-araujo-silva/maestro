// Configurações do Maestro: valores padrão, limites e normalização.
// Este arquivo é puro (não usa chrome.*) para poder ser testado no Node.

export const PADRAO = Object.freeze({
  // Liga/desliga geral.
  ligado: true,
  // 'pausar' para a música; 'abaixar' só diminui o volume enquanto o outro áudio toca.
  modo: 'pausar',
  // Duração do fade quando a música sai (ms).
  fadeSaidaMs: 350,
  // Duração do fade quando a música volta (ms).
  fadeEntradaMs: 900,
  // Quanto esperar depois que o outro áudio para antes de devolver a música (ms).
  // Evita que a música volte entre um vídeo e outro, ou numa pausa rápida.
  toleranciaMs: 1500,
  // Quanto o outro áudio precisa durar antes de pausarmos a música (ms).
  // Filtra "plins" de notificação e cliques acidentais.
  atrasoAtivacaoMs: 250,
  // Volume relativo da música no modo 'abaixar' (0–1).
  volumeAbaixado: 0.2,
  // Segundos para voltar na música ao retomar (0 = continua exatamente de onde parou).
  voltarSegundos: 0,
  // Também reagir a sons que não vêm de <video>/<audio> (jogos, chamadas, Web Audio).
  detectarQualquerSom: true,
  // Para esses sons "genéricos", quanto tempo de som contínuo conta como interrupção (ms).
  somMinimoMs: 1200,
  // Vídeos/áudios mais curtos que isso (s) são ignorados (sons de interface, notificações).
  duracaoMinimaMidiaS: 3,
  // Sites que nunca pausam a música (ex.: "meet.google.com").
  sitesIgnorados: [],
  // App do computador usado como fonte quando a fonte é "app" ('spotify', 'music' ou um id do Windows).
  appDesktop: 'spotify',
});

// Limites aceitos para cada número. Valores fora disso são cortados.
export const LIMITES = Object.freeze({
  fadeSaidaMs: [0, 5000],
  fadeEntradaMs: [0, 8000],
  toleranciaMs: [0, 30000],
  atrasoAtivacaoMs: [0, 5000],
  volumeAbaixado: [0, 1],
  voltarSegundos: [0, 30],
  somMinimoMs: [0, 10000],
  duracaoMinimaMidiaS: [0, 60],
});

const MODOS = new Set(['pausar', 'abaixar']);

function cortar(valor, [min, max], padrao) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, n));
}

// Normaliza um domínio digitado pela pessoa: tira protocolo, caminho, "www." e espaços.
export function normalizarSite(texto) {
  if (typeof texto !== 'string') return '';
  let s = texto.trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '');
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, '');
  s = s.replace(/^\*\./, '').replace(/^www\./, '');
  return /^[a-z0-9.-]+$/.test(s) ? s : '';
}

// Recebe qualquer objeto (vindo do storage, que pode estar velho ou corrompido)
// e devolve uma configuração completa e válida.
export function normalizarConfig(bruto) {
  const entrada = bruto && typeof bruto === 'object' ? bruto : {};
  const saida = { ...PADRAO };
  for (const [chave, limite] of Object.entries(LIMITES)) {
    if (chave in entrada) saida[chave] = cortar(entrada[chave], limite, PADRAO[chave]);
  }
  if (typeof entrada.ligado === 'boolean') saida.ligado = entrada.ligado;
  if (typeof entrada.detectarQualquerSom === 'boolean') saida.detectarQualquerSom = entrada.detectarQualquerSom;
  if (MODOS.has(entrada.modo)) saida.modo = entrada.modo;
  if (typeof entrada.appDesktop === 'string' && entrada.appDesktop.trim()) {
    saida.appDesktop = entrada.appDesktop.trim().slice(0, 300);
  }
  if (Array.isArray(entrada.sitesIgnorados)) {
    const vistos = new Set();
    for (const item of entrada.sitesIgnorados) {
      const site = normalizarSite(item);
      if (site) vistos.add(site);
    }
    saida.sitesIgnorados = [...vistos].slice(0, 200);
  }
  return saida;
}

// true se a URL pertence a algum site da lista (o próprio domínio ou subdomínios).
export function siteIgnorado(url, lista) {
  if (!url || !lista || lista.length === 0) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  return lista.some((site) => host === site || host.endsWith('.' + site));
}
