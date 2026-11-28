// Testes do ajudante do macOS rodando num simulador de JXA (funciona em qualquer sistema).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rodarAjudanteMac, criarAppFalso } from './ajuda/simulador-jxa.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ARQUIVO = path.resolve(aqui, '..', '..', 'ajudante', 'mac', 'maestro-ajudante.js');

function cenario(fn) {
  return () => {
    const home = mkdtempSync(path.join(tmpdir(), 'maestro-mac-'));
    try {
      return fn(home);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  };
}

const rodar = (home, mensagens, apps) => rodarAjudanteMac({ arquivo: ARQUIVO, home, mensagens, apps });
const backup = (home) => path.join(home, 'Library', 'Application Support', 'Maestro', 'volume-backup.json');

test(
  'ola: versão, sistema e apps abertos',
  cenario((home) => {
    const spotify = criarAppFalso();
    const { respostas, codigoSaida } = rodar(home, [{ id: 1, op: 'ola' }], { Spotify: spotify });
    assert.equal(codigoSaida, 0, 'sai com $.exit(0) quando a entrada acaba');
    assert.equal(respostas.length, 1);
    const r = respostas[0];
    assert.equal(r.id, 1);
    assert.equal(r.ok, true);
    assert.equal(r.sistema, 'macos');
    assert.deepEqual(r.apps, [{ id: 'spotify', nome: 'Spotify', tocando: true }]);
  }),
);

test(
  'status traz a faixa atual',
  cenario((home) => {
    const { respostas } = rodar(home, [{ id: 7, op: 'status', app: 'spotify' }], { Spotify: criarAppFalso() });
    assert.deepEqual(respostas[0], {
      ok: true,
      rodando: true,
      tocando: true,
      nome: 'Spotify',
      titulo: 'Clair de Lune',
      artista: 'Debussy',
      id: 7,
    });
  }),
);

test(
  'app fechado ou não instalado: status sem erro e sem abrir o app',
  cenario((home) => {
    const spotify = criarAppFalso();
    spotify.rodando = false;
    const { respostas } = rodar(
      home,
      [
        { id: 1, op: 'status', app: 'spotify' },
        { id: 2, op: 'status', app: 'music' },
        { id: 3, op: 'pausar', app: 'spotify' },
      ],
      { Spotify: spotify },
    );
    assert.equal(respostas[0].rodando, false);
    assert.equal(respostas[1].rodando, false, 'Apple Music "não instalado"');
    assert.deepEqual([respostas[2].ok, respostas[2].erro], [false, 'app-nao-encontrado']);
    assert.deepEqual(spotify.comandos, [], 'nenhum comando enviado a um app fechado');
  }),
);

test(
  'pausar com fade: volume desce suave, pausa e volta exatamente ao original',
  cenario((home) => {
    const spotify = criarAppFalso({ volume: 80 });
    const inicio = Date.now();
    const { respostas } = rodar(home, [{ id: 1, op: 'pausar', app: 'spotify', fadeMs: 300 }], { Spotify: spotify });
    const duracao = Date.now() - inicio;
    assert.deepEqual(respostas[0], { ok: true, tocava: true, id: 1 });
    assert.equal(spotify.estado, 'paused');
    assert.ok(duracao >= 300, `o fade levou ${duracao} ms`);
    // durante o fade o volume só desce
    const fade = spotify.historico.slice(0, spotify.historico.indexOf(0) + 1);
    assert.ok(fade.length > 5, `passos do fade: ${fade.length}`);
    for (let i = 1; i < fade.length; i++) assert.ok(fade[i] <= fade[i - 1], `subiu no passo ${i}: ${fade}`);
    assert.equal(spotify.volumeAtual, 80, 'volume original (corrigindo o bug do "1 a menos")');
    assert.equal(existsSync(backup(home)), false, 'backup apagado no fim');
  }),
);

test(
  'tocar com fade: começa do zero, sobe até o original',
  cenario((home) => {
    const spotify = criarAppFalso({ estado: 'paused', volume: 60 });
    const { respostas } = rodar(home, [{ id: 1, op: 'tocar', app: 'spotify', fadeMs: 200 }], { Spotify: spotify });
    assert.deepEqual(respostas[0], { ok: true, id: 1 });
    assert.equal(spotify.estado, 'playing');
    assert.equal(spotify.historico[0], 0, 'primeiro passo: silêncio');
    const subida = spotify.historico.slice(1, -2);
    for (let i = 1; i < subida.length; i++) assert.ok(subida[i] >= subida[i - 1], `desceu: ${subida}`);
    assert.equal(spotify.volumeAtual, 60);
  }),
);

test(
  'tocar volta alguns segundos quando pedido',
  cenario((home) => {
    const spotify = criarAppFalso({ estado: 'paused' });
    rodar(home, [{ id: 1, op: 'tocar', app: 'spotify', fadeMs: 0, voltarSegundos: 5 }], { Spotify: spotify });
    assert.deepEqual(spotify.comandos, ['posicao:37', 'play']);
  }),
);

test(
  'pausar quando já está pausado não faz nada',
  cenario((home) => {
    const spotify = criarAppFalso({ estado: 'paused' });
    const { respostas } = rodar(home, [{ id: 1, op: 'pausar', app: 'spotify', fadeMs: 300 }], { Spotify: spotify });
    assert.deepEqual(respostas[0], { ok: true, tocava: false, id: 1 });
    assert.deepEqual(spotify.comandos, []);
  }),
);

test(
  'abaixar e restaurar sem pausar',
  cenario((home) => {
    const spotify = criarAppFalso({ volume: 80, bugMenosUm: false });
    const { respostas } = rodar(
      home,
      [
        { id: 1, op: 'abaixar', app: 'spotify', fadeMs: 100, nivel: 0.25 },
        { id: 2, op: 'status', app: 'spotify' },
        { id: 3, op: 'restaurar', app: 'spotify', fadeMs: 100 },
      ],
      { Spotify: spotify },
    );
    assert.equal(respostas[0].ok, true);
    assert.ok(spotify.historico.includes(20), `chegou a 20: ${spotify.historico}`);
    assert.equal(respostas[1].tocando, true, 'continua tocando enquanto abaixado');
    assert.equal(respostas[2].ok, true);
    assert.equal(spotify.volumeAtual, 80);
    assert.deepEqual(spotify.comandos, [], 'nem pausou nem deu play');
  }),
);

test(
  'backup esquecido (queda no meio do fade) é devolvido ao abrir',
  cenario((home) => {
    const pasta = path.dirname(backup(home));
    mkdirSync(pasta, { recursive: true });
    writeFileSync(backup(home), JSON.stringify({ app: 'spotify', volume: 73 }));
    const spotify = criarAppFalso({ volume: 4, bugMenosUm: false });
    rodar(home, [{ id: 1, op: 'ola' }], { Spotify: spotify });
    assert.equal(spotify.volumeAtual, 73);
    assert.equal(existsSync(backup(home)), false);
  }),
);

test(
  'Apple Music também é controlado',
  cenario((home) => {
    const music = criarAppFalso({ nome: 'Music' });
    const { respostas } = rodar(
      home,
      [
        { id: 1, op: 'listar' },
        { id: 2, op: 'pausar', app: 'music', fadeMs: 0 },
      ],
      { Music: music },
    );
    assert.deepEqual(respostas[0].apps, [{ id: 'music', nome: 'Apple Music', tocando: true }]);
    assert.equal(respostas[1].ok, true);
    assert.equal(music.estado, 'paused');
  }),
);

test(
  'sem permissão de Automação: erro claro (automacao-negada)',
  cenario((home) => {
    const spotify = criarAppFalso();
    spotify.objeto.pause = () => {
      const e = new Error('Error: Not authorized to send Apple events to Spotify.');
      e.errorNumber = -1743;
      throw e;
    };
    const { respostas } = rodar(home, [{ id: 1, op: 'pausar', app: 'spotify', fadeMs: 0 }], { Spotify: spotify });
    assert.deepEqual(respostas[0], { ok: false, erro: 'automacao-negada', id: 1 });
  }),
);

test(
  'comando desconhecido e app desconhecido',
  cenario((home) => {
    const { respostas } = rodar(
      home,
      [
        { id: 1, op: 'dancar' },
        { id: 2, op: 'status', app: 'winamp' },
      ],
      {},
    );
    assert.deepEqual(respostas[0], { ok: false, erro: 'comando-desconhecido', id: 1 });
    assert.deepEqual(respostas[1], { ok: false, erro: 'app-desconhecido', id: 2 });
  }),
);

test(
  'acentos e emoji atravessam o protocolo',
  cenario((home) => {
    const spotify = criarAppFalso();
    spotify.objeto.currentTrack = { name: () => 'Águas de Março 🌧️', artist: () => 'Elis & Tom' };
    const { respostas } = rodar(home, [{ id: 1, op: 'status', app: 'spotify' }], { Spotify: spotify });
    assert.equal(respostas[0].titulo, 'Águas de Março 🌧️');
  }),
);

test(
  'mensagem com tamanho absurdo encerra sem travar',
  cenario((home) => {
    const lixo = Buffer.alloc(8);
    lixo.writeUInt32LE(0x7fffffff, 0);
    const r = rodarAjudanteMac({ arquivo: ARQUIVO, home, mensagens: [{ id: 1, op: 'ola' }], apps: {}, bytesExtras: lixo });
    assert.equal(r.respostas.length, 1);
    assert.equal(r.codigoSaida, 0);
  }),
);

test(
  '--verificar imprime um JSON legível e sai',
  cenario((home) => {
    const r = rodarAjudanteMac({ arquivo: ARQUIVO, home, argv: ['--verificar'], apps: { Spotify: criarAppFalso() } });
    const texto = r.bruto.toString('utf8');
    const json = JSON.parse(texto);
    assert.equal(json.ok, true);
    assert.equal(json.apps[0].id, 'spotify');
    assert.equal(r.codigoSaida, 0);
  }),
);

test('o arquivo começa com o shebang do osascript em JavaScript', () => {
  const primeira = readFileSync(ARQUIVO, 'utf8').split('\n')[0];
  assert.equal(primeira, '#!/usr/bin/osascript -l JavaScript');
});
