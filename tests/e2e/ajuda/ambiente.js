// Sobe um servidor local com as páginas de teste e um Chrome de testes com a extensão carregada.
import http from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { gerarWav } from './wav.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ = path.resolve(aqui, '..', '..', '..');
// MAESTRO_EXTENSAO permite testar outra cópia (ex.: a pasta extraída do Maestro.zip publicado).
export const EXTENSAO = process.env.MAESTRO_EXTENSAO || path.join(RAIZ, 'extensao');
const PAGINAS = path.join(aqui, '..', 'paginas');

const AUDIOS = {
  'musica.wav': gerarWav({ segundos: 120, frequencia: 440, amplitude: 0.15 }),
  'outro.wav': gerarWav({ segundos: 60, frequencia: 660, amplitude: 0.15 }),
  'curto.wav': gerarWav({ segundos: 0.8, frequencia: 880, amplitude: 0.15 }),
};

function servir() {
  const servidor = http.createServer(async (req, res) => {
    const nome = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1));
    if (AUDIOS[nome]) {
      const dados = AUDIOS[nome];
      // Suporte a Range: o Chrome usa para tocar/buscar posição em mídia.
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (range) {
        const ini = Number(range[1]);
        const fim = range[2] ? Number(range[2]) : dados.length - 1;
        res.writeHead(206, {
          'Content-Type': 'audio/wav',
          'Content-Range': `bytes ${ini}-${fim}/${dados.length}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': fim - ini + 1,
        });
        res.end(dados.subarray(ini, fim + 1));
      } else {
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': dados.length });
        res.end(dados);
      }
      return;
    }
    try {
      const html = await readFile(path.join(PAGINAS, path.basename(nome || 'index.html')));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch {
      res.writeHead(404);
      res.end('não encontrado');
    }
  });
  return new Promise((ok) => servidor.listen(0, '127.0.0.1', () => ok(servidor)));
}

// Em modo headless o Chrome não calcula o "audível" das abas. Para testar isso,
// rode com MAESTRO_E2E_JANELA=1 (abre uma janela fora da tela; o som continua mudo).
export const COM_JANELA = process.env.MAESTRO_E2E_JANELA === '1';

export async function abrirAmbiente({ mudo = true } = {}) {
  const servidor = await servir();
  const porta = servidor.address().port;
  const perfil = await mkdtemp(path.join(tmpdir(), 'maestro-e2e-'));
  const args = [
    `--disable-extensions-except=${EXTENSAO}`,
    `--load-extension=${EXTENSAO}`,
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
  ];
  if (COM_JANELA) args.push('--window-position=-2400,-2400', '--window-size=800,600');
  // Nos servidores de integração contínua (Linux), o Chrome não tem a sandbox disponível.
  if (process.env.CI) args.push('--no-sandbox');
  // Saída de áudio falsa: nada sai nas caixas de som, mas o Chrome continua medindo o "audível" das abas.
  if (mudo) args.push('--disable-audio-output');
  const navegador = await puppeteer.launch({
    headless: !COM_JANELA,
    userDataDir: perfil,
    args,
    enableExtensions: true,
  });
  const alvoSw = await navegador.waitForTarget(
    (t) => t.type() === 'service_worker' && t.url().endsWith('background/service-worker.js'),
    { timeout: 20000 },
  );
  // Logo após instalar, o Chrome às vezes reinicia o service worker: procuramos um que responda.
  const sw = await workerVivo(navegador);

  const url = (p) => `http://127.0.0.1:${porta}/${p}`;

  async function abrir(pagina) {
    const p = await navegador.newPage();
    await p.goto(url(pagina), { waitUntil: 'load' });
    // dá tempo da ponte se apresentar
    await new Promise((r) => setTimeout(r, 150));
    return p;
  }

  async function idDaAba(pagina) {
    const alvo = pagina.url();
    return amb.noSw(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, alvo);
  }

  async function fechar() {
    await navegador.close().catch(() => {});
    servidor.close();
    await rm(perfil, { recursive: true, force: true }).catch(() => {});
  }

  const idExtensao = new URL(alvoSw.url()).hostname;
  const amb = { navegador, sw, url, abrir, idDaAba, fechar, idExtensao };
  /** Avalia no service worker; se ele foi reiniciado pelo Chrome, acha o novo e tenta de novo. */
  amb.noSw = async (fn, ...args) => {
    try {
      return await comLimite(amb.sw.evaluate(fn, ...args), 8000);
    } catch {
      amb.sw = await workerVivo(navegador);
      return amb.sw.evaluate(fn, ...args);
    }
  };
  return amb;
}

function comLimite(promessa, ms) {
  return Promise.race([promessa, new Promise((_, falha) => setTimeout(() => falha(new Error('tempo esgotado')), ms))]);
}

export async function workerVivo(navegador, limiteMs = 30000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    for (const alvo of navegador.targets()) {
      if (alvo.type() !== 'service_worker' || !alvo.url().endsWith('background/service-worker.js')) continue;
      try {
        const w = await comLimite(alvo.worker(), 2000);
        await comLimite(w.evaluate(() => globalThis.maestro.pronto), 4000);
        return w;
      } catch {
        /* alvo velho ou ainda iniciando */
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('nenhum service worker do Maestro respondeu');
}

/** Espera uma condição (avaliada no Node) virar verdadeira. */
export async function esperarAte(fn, { limite = 8000, passo = 50, mensagem = 'condição' } = {}) {
  const inicio = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return Date.now() - inicio;
    if (Date.now() - inicio > limite) throw new Error(`tempo esgotado esperando: ${mensagem}`);
    await new Promise((r) => setTimeout(r, passo));
  }
}

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
