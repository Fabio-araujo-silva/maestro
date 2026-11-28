// Testes do ajudante do Windows com um "app de música" falso (player silencioso).
// Rodar: npm run test:host   (só no Windows)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirAjudante } from './ajuda/cliente-nativo.js';
import { gerarWav } from '../e2e/ajuda/wav.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(aqui, '..', '..');
const LANCADOR = path.join(RAIZ, 'ajudante', 'windows', 'maestro-ajudante.cmd');
const PLAYER = path.join(aqui, 'ajuda', 'player-falso.ps1');
const APP = 'powershell.exe'; // é assim que o player falso aparece para o Windows
const pular = process.platform !== 'win32' && 'só roda no Windows';

let pasta;
let player;
let ajudante;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Abre o ajudante como o Chrome faz: cmd.exe /c "caminho\maestro-ajudante.cmd"
const abrir = () => abrirAjudante('cmd.exe', ['/d', '/s', '/c', `"${LANCADOR}"`]);

async function volumeDoPlayer(cliente = ajudante) {
  const d = await cliente.pedir('diagnostico');
  const sessao = d.audio.find((a) => a.pid === player.pid || a.processo === 'powershell');
  return sessao?.volume;
}

before(async () => {
  if (pular) return;
  pasta = mkdtempSync(path.join(tmpdir(), 'maestro-host-'));
  const wav = path.join(pasta, 'silencio.wav');
  writeFileSync(wav, gerarWav({ segundos: 30, amplitude: 0 }));
  player = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PLAYER, '-Arquivo', wav, '-Segundos', '300'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('player falso não começou')), 20000);
    player.stdout.on('data', (d) => {
      if (d.toString().includes('tocando')) {
        clearTimeout(t);
        ok();
      }
    });
  });
  ajudante = abrir();
  // espera o Windows registrar a sessão de mídia do player
  for (let i = 0; i < 40; i++) {
    const r = await ajudante.pedir('status', { app: APP });
    if (r.tocando) break;
    await dormir(250);
  }
});

after(async () => {
  if (pular) return;
  await ajudante?.fechar();
  player?.kill();
  if (pasta) rmSync(pasta, { recursive: true, force: true });
});

test('ola responde versão, sistema e lista o app falso', { skip: pular }, async () => {
  const r = await ajudante.pedir('ola');
  assert.equal(r.ok, true);
  assert.equal(r.sistema, 'windows');
  assert.match(r.versao, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(r.apps));
  assert.ok(r.apps.some((a) => a.id === APP && a.tocando), JSON.stringify(r.apps));
});

test('navegadores ficam fora da lista de apps', { skip: pular }, async () => {
  const r = await ajudante.pedir('listar');
  assert.ok(!r.apps.some((a) => /chrome|msedge|firefox/i.test(a.id)));
});

test('status do app falso diz que está tocando', { skip: pular }, async () => {
  const r = await ajudante.pedir('status', { app: APP });
  assert.equal(r.ok, true);
  assert.equal(r.rodando, true);
  assert.equal(r.tocando, true);
});

test('Spotify fechado: status responde sem erro', { skip: pular }, async () => {
  const r = await ajudante.pedir('status', { app: 'spotify' });
  assert.equal(r.ok, true);
  assert.equal(typeof r.rodando, 'boolean');
});

test('pausar com fade: o volume do app desce, pausa e volta ao original', { skip: pular }, async () => {
  assert.equal(await volumeDoPlayer(), 1);
  // Um segundo ajudante "espia" o volume no meio do fade.
  const espiao = abrir();
  const pausa = ajudante.pedir('pausar', { app: APP, fadeMs: 1500 });
  await dormir(900);
  const meio = await volumeDoPlayer(espiao);
  await espiao.fechar();
  const r = await pausa;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.tocava, true);
  assert.ok(meio > 0 && meio < 0.9, `volume no meio do fade: ${meio}`);
  const s = await ajudante.pedir('status', { app: APP });
  assert.equal(s.tocando, false);
  assert.equal(await volumeDoPlayer(), 1, 'volume original devolvido depois de pausar');
});

test('pausar de novo quando já está pausado não faz nada', { skip: pular }, async () => {
  const r = await ajudante.pedir('pausar', { app: APP, fadeMs: 200 });
  assert.equal(r.ok, true);
  assert.equal(r.tocava, false);
});

test('tocar com fade: volta a tocar e termina no volume original', { skip: pular }, async () => {
  const r = await ajudante.pedir('tocar', { app: APP, fadeMs: 400 });
  assert.equal(r.ok, true, JSON.stringify(r));
  const s = await ajudante.pedir('status', { app: APP });
  assert.equal(s.tocando, true);
  assert.equal(await volumeDoPlayer(), 1);
});

test('abaixar e restaurar ajustam só o volume, sem pausar', { skip: pular }, async () => {
  const a = await ajudante.pedir('abaixar', { app: APP, fadeMs: 200, nivel: 0.25 });
  assert.equal(a.ok, true, JSON.stringify(a));
  const v = await volumeDoPlayer();
  assert.ok(Math.abs(v - 0.25) < 0.01, `volume abaixado: ${v}`);
  assert.equal((await ajudante.pedir('status', { app: APP })).tocando, true);
  const r = await ajudante.pedir('restaurar', { app: APP, fadeMs: 200 });
  assert.equal(r.ok, true);
  assert.equal(await volumeDoPlayer(), 1);
});

test('se o ajudante cair no meio do fade, o volume é devolvido na próxima abertura', { skip: pular }, async () => {
  const vitima = abrir();
  await vitima.pedir('ola');
  vitima.pedir('pausar', { app: APP, fadeMs: 4000 }).catch(() => {});
  await dormir(1500);
  vitima.matar();
  await dormir(300);
  const meio = await volumeDoPlayer();
  assert.ok(meio < 0.95, `o volume ficou no meio do caminho (${meio})`);
  // Abrir outro ajudante restaura o backup.
  const novo = abrir();
  await novo.pedir('ola');
  assert.equal(await volumeDoPlayer(novo), 1);
  const d = await novo.pedir('diagnostico');
  assert.equal(d.backup, false);
  await novo.fechar();
});

test('app que não existe: erro claro', { skip: pular }, async () => {
  const r = await ajudante.pedir('pausar', { app: 'NaoExiste!App' });
  assert.deepEqual([r.ok, r.erro], [false, 'app-nao-encontrado']);
});

test('comando desconhecido: erro claro e o ajudante continua vivo', { skip: pular }, async () => {
  const r = await ajudante.pedir('dancar');
  assert.deepEqual([r.ok, r.erro], [false, 'comando-desconhecido']);
  assert.equal((await ajudante.pedir('ola')).ok, true);
});

test('texto com acentos e emoji atravessa o protocolo intacto', { skip: pular }, async () => {
  const r = await ajudante.pedir('status', { app: 'ação-🎵' });
  assert.equal(r.ok, true);
});

test('mensagem com tamanho absurdo encerra o ajudante sem travar', { skip: pular }, async () => {
  const c = abrir();
  await c.pedir('ola');
  c.escreverBruto(Buffer.from('{}'), 0x7fffffff);
  const codigo = await Promise.race([c.saida, dormir(8000).then(() => 'travou')]);
  assert.notEqual(codigo, 'travou');
});

test('fechar a entrada (Chrome desconectou) encerra o ajudante', { skip: pular }, async () => {
  const c = abrir();
  await c.pedir('ola');
  const codigo = await c.fechar();
  assert.equal(c.saiu, true, `código ${codigo}`);
});
