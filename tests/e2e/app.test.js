// Ponta a ponta com o ajudante do Windows: Chrome de testes + extensão + ajudante instalado
// numa pasta temporária + um "app de música" falso (player silencioso do Windows).
// O registro do Chrome de verdade não é tocado: o Chrome de testes lê a chave do Chromium,
// e qualquer valor que já existisse nela é guardado e devolvido no final.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { abrirAmbiente, esperarAte, dormir, RAIZ } from './ajuda/ambiente.js';
import { gerarWav } from './ajuda/wav.js';
import { abrirAjudante } from '../host/ajuda/cliente-nativo.js';

const pular = process.platform !== 'win32' && 'só roda no Windows';
const CHAVE_TESTES = 'HKCU:\\Software\\Chromium\\NativeMessagingHosts';
const CHAVE_REG = 'HKCU\\Software\\Chromium\\NativeMessagingHosts\\com.maestro.ajudante';
const APP = 'powershell.exe';
let valorAnterior = null;

function lerValorAnterior() {
  try {
    const saida = execFileSync('reg', ['query', CHAVE_REG, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = /REG_SZ\s+(.+?)\s*$/m.exec(saida);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function devolverValorAnterior() {
  if (valorAnterior === null) return;
  execFileSync('reg', ['add', CHAVE_REG, '/ve', '/d', valorAnterior, '/f'], { stdio: 'ignore' });
}
const WIN = path.join(RAIZ, 'ajudante', 'windows');

let pasta;
let destino;
let player;
let espiao;
let amb;

function powershell(arquivo, ...args) {
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', arquivo, ...args], {
    encoding: 'utf8',
  });
}

const playerTocando = async () => (await espiao.pedir('status', { app: APP })).tocando;

before(async () => {
  if (pular) return;
  valorAnterior = lerValorAnterior();
  pasta = mkdtempSync(path.join(tmpdir(), 'maestro-app-'));
  destino = path.join(pasta, 'ajudante');
  powershell(path.join(WIN, 'instalar.ps1'), '-Destino', destino, '-ApenasChavesExtras', '-ChavesExtras', CHAVE_TESTES, '-SemTeste');

  const wav = path.join(pasta, 'silencio.wav');
  writeFileSync(wav, gerarWav({ segundos: 30, amplitude: 0 }));
  player = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(RAIZ, 'tests', 'host', 'ajuda', 'player-falso.ps1'), '-Arquivo', wav, '-Segundos', '300'],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  await new Promise((ok) => player.stdout.on('data', (d) => d.toString().includes('tocando') && ok()));

  // Um segundo ajudante, só para o teste conferir o estado do "app".
  espiao = abrirAjudante('cmd.exe', ['/d', '/s', '/c', `"${path.join(destino, 'maestro-ajudante.cmd')}"`]);
  await esperarAte(playerTocando, { mensagem: 'player falso aparecer', limite: 15000 });

  amb = await abrirAmbiente();
  await amb.sw.evaluate(async () => {
    const { motor } = globalThis.maestro;
    const config = { ...motor.config, fadeSaidaMs: 300, fadeEntradaMs: 400, toleranciaMs: 600, atrasoAtivacaoMs: 150 };
    await chrome.storage.sync.set({ config });
    motor.definirConfig(config);
  });
});

after(async () => {
  if (pular) return;
  await amb?.fechar();
  await espiao?.fechar();
  player?.kill();
  try {
    powershell(path.join(WIN, 'desinstalar.ps1'), '-Destino', destino, '-ApenasChavesExtras', '-ChavesExtras', CHAVE_TESTES);
  } catch {
    /* ok */
  }
  devolverValorAnterior();
  if (pasta) rmSync(pasta, { recursive: true, force: true });
});

test('a extensão encontra o ajudante instalado', { skip: pular }, async () => {
  const r = await amb.sw.evaluate(() => globalThis.maestro.ajudante.ola());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.sistema, 'windows');
  assert.ok(r.apps.some((a) => a.id === 'powershell.exe'));
});

test('app do computador como fonte: aula pausa o app e, ao terminar, ele volta', { skip: pular }, async () => {
  const r = await amb.sw.evaluate((app) => globalThis.maestro.usarApp(app), APP);
  assert.equal(r.ok, true);
  assert.equal(r.ajudante, 'ok');
  await dormir(500);

  const aula = await amb.abrir('outro.html');
  try {
    await aula.evaluate(() => window.v.play());
    const tPausa = await esperarAte(async () => !(await playerTocando()), { mensagem: 'app pausar', limite: 8000 });
    assert.ok(tPausa < 3000, `pausou em ${tPausa} ms`);
    await dormir(700);
    assert.equal(await playerTocando(), false, 'continua pausado durante a aula');

    await aula.evaluate(() => window.v.pause());
    await esperarAte(playerTocando, { mensagem: 'app voltar', limite: 8000 });
    // o volume do app termina no original
    await esperarAte(async () => {
      const d = await espiao.pedir('diagnostico');
      return d.audio.some((a) => a.processo === 'powershell' && a.volume === 1) && !d.backup;
    }, { mensagem: 'volume do app voltar a 100%' });
  } finally {
    await aula.close();
  }
});

test('com o app pausado pela pessoa, a aula não liga o app depois', { skip: pular }, async () => {
  await espiao.pedir('pausar', { app: APP, fadeMs: 0 });
  await esperarAte(async () => !(await playerTocando()), { mensagem: 'pausar manualmente' });
  const aula = await amb.abrir('outro.html');
  try {
    await aula.evaluate(() => window.v.play());
    await dormir(800);
    await aula.evaluate(() => window.v.pause());
    await dormir(1500);
    assert.equal(await playerTocando(), false);
  } finally {
    await aula.close();
    await espiao.pedir('tocar', { app: APP, fadeMs: 0 });
  }
});
