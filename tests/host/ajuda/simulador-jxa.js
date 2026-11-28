// Simulador mínimo do JavaScript for Automation (JXA) do macOS, para testar o
// ajudante do Mac em qualquer sistema. Imita só o pedaço da ponte ObjC que o
// ajudante usa (NSFileHandle, NSData, NSString, NSFileManager) e um Spotify falso.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

class SaidaDoPrograma extends Error {
  constructor(codigo) {
    super(`exit(${codigo})`);
    this.codigo = codigo;
  }
}

function dormirSincrono(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, ms));
}

function nsData(buf) {
  return {
    __dados: buf,
    get length() {
      return buf.length;
    },
    base64EncodedStringWithOptions: () => nsString(buf.toString('base64')),
  };
}

function nsString(texto) {
  return {
    __ns: texto,
    js: texto,
    dataUsingEncoding: () => nsData(Buffer.from(texto, 'utf8')),
    writeToFileAtomicallyEncodingError: (caminho) => {
      fs.writeFileSync(caminho.js ?? caminho, texto, 'utf8');
      return true;
    },
  };
}

/** Um app de música falso com a mesma "cara" que o Spotify tem no JXA. */
export function criarAppFalso({ nome = 'Spotify', estado = 'playing', volume = 80, bugMenosUm = true } = {}) {
  const historico = [];
  let vol = volume;
  let posicao = 42;
  const app = {
    nome,
    rodando: true,
    estado,
    historico,
    comandos: [],
    get volumeAtual() {
      return vol;
    },
  };
  const objeto = {
    running: () => app.rodando,
    playerState: () => app.estado,
    pause: () => {
      app.comandos.push('pause');
      app.estado = 'paused';
    },
    play: () => {
      app.comandos.push('play');
      app.estado = 'playing';
    },
    currentTrack: { name: () => 'Clair de Lune', artist: () => 'Debussy' },
  };
  Object.defineProperty(objeto, 'soundVolume', {
    get: () => () => vol,
    set: (v) => {
      // O Spotify real às vezes grava 1 a menos do que foi pedido.
      vol = bugMenosUm && v > 0 && v < 100 ? v - 1 : v;
      historico.push(vol);
    },
  });
  Object.defineProperty(objeto, 'playerPosition', {
    get: () => () => posicao,
    set: (v) => {
      posicao = v;
      app.comandos.push(`posicao:${v}`);
    },
  });
  app.objeto = objeto;
  return app;
}

/**
 * Roda o ajudante do Mac com as mensagens dadas e devolve as respostas.
 * @param {object} opcoes
 * @param {object[]} opcoes.mensagens  mensagens que o "Chrome" manda
 * @param {Record<string, any>} opcoes.apps  apps falsos por nome ("Spotify", "Music")
 * @param {string} opcoes.home  pasta que faz o papel de ~
 * @param {string[]} [opcoes.argv]
 */
export function rodarAjudanteMac({ arquivo, mensagens = [], apps = {}, home, argv = ['chrome-extension://teste/'], bytesExtras = null }) {
  let codigo = fs.readFileSync(arquivo, 'utf8');
  if (codigo.startsWith('#!')) codigo = '//' + codigo.slice(2);

  const quadros = mensagens.map((m) => {
    const corpo = Buffer.from(JSON.stringify(m), 'utf8');
    const cab = Buffer.alloc(4);
    cab.writeUInt32LE(corpo.length);
    return Buffer.concat([cab, corpo]);
  });
  let entrada = Buffer.concat([...quadros, ...(bytesExtras ? [bytesExtras] : [])]);
  const saidas = [];

  const $ = (texto) => nsString(texto === undefined ? '' : String(texto));
  Object.assign($, {
    NSUTF8StringEncoding: 4,
    NSFileHandle: {
      fileHandleWithStandardInput: {
        readDataOfLength: (n) => {
          const pedaco = entrada.subarray(0, n);
          entrada = entrada.subarray(pedaco.length);
          return nsData(Buffer.from(pedaco));
        },
      },
      fileHandleWithStandardOutput: {
        writeData: (d) => saidas.push(Buffer.from(d.__dados)),
      },
    },
    NSData: {
      alloc: {
        initWithBase64EncodedStringOptions: (s) => nsData(Buffer.from(s.js ?? s, 'base64')),
      },
    },
    NSString: {
      alloc: {
        initWithDataEncoding: (d) => nsString(d.__dados.toString('utf8')),
      },
      stringWithContentsOfFileEncodingError: (p) => {
        const caminho = p.js ?? p;
        return fs.existsSync(caminho) ? nsString(fs.readFileSync(caminho, 'utf8')) : null;
      },
    },
    NSHomeDirectory: () => nsString(home),
    NSFileManager: {
      defaultManager: {
        createDirectoryAtPathWithIntermediateDirectoriesAttributesError: (p) => {
          fs.mkdirSync(p.js ?? p, { recursive: true });
          return true;
        },
        fileExistsAtPath: (p) => fs.existsSync(p.js ?? p),
        removeItemAtPathError: (p) => {
          fs.rmSync(p.js ?? p, { force: true });
          return true;
        },
      },
    },
    exit: (c) => {
      throw new SaidaDoPrograma(c);
    },
  });

  const contexto = vm.createContext({
    $,
    ObjC: { import: () => {}, unwrap: (x) => (x && typeof x === 'object' && '__ns' in x ? x.__ns : x) },
    Application: (nome) => {
      const app = apps[nome];
      if (!app) {
        const e = new Error("Error: Application can't be found.");
        e.errorNumber = -2700;
        throw e;
      }
      return app.objeto;
    },
    delay: (s) => dormirSincrono(s * 1000),
    console,
  });
  vm.runInContext(codigo, contexto, { filename: path.basename(arquivo) });

  let codigoSaida = null;
  try {
    contexto.run(argv);
  } catch (e) {
    if (e instanceof SaidaDoPrograma) codigoSaida = e.codigo;
    else throw e;
  }

  // Decodifica as respostas (mesmo formato que o Chrome lê).
  const tudo = Buffer.concat(saidas);
  const respostas = [];
  let i = 0;
  while (i + 4 <= tudo.length) {
    const n = tudo.readUInt32LE(i);
    if (i + 4 + n > tudo.length) break;
    respostas.push(JSON.parse(tudo.subarray(i + 4, i + 4 + n).toString('utf8')));
    i += 4 + n;
  }
  return { respostas, codigoSaida, bruto: tudo };
}
