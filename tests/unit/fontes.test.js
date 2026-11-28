import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAcoes } from '../../extensao/background/fontes.js';
import { Motor } from '../../extensao/background/motor.js';

function montar({ respostas = {}, sumidos = new Set(), ajudanteResp = { ok: true, tocando: true } } = {}) {
  const motor = new Motor({ acoes: {}, agendar: () => 0, cancelar: () => {} });
  const enviados = [];
  const pedidosAjudante = [];
  let manter = null;
  const ajudante = {
    async pedir(op, args) {
      pedidosAjudante.push([op, args]);
      return typeof ajudanteResp === 'function' ? ajudanteResp(op, args) : ajudanteResp;
    },
    definirManterConectado(v, motivo) {
      assert.equal(motivo, 'pausa');
      manter = v;
    },
  };
  const injetados = [];
  const acoes = criarAcoes({
    motor: () => motor,
    ajudante,
    async mandar(abaId, quadroId, msg) {
      enviados.push([abaId, quadroId, msg.op, msg.args]);
      if (sumidos.has(quadroId)) throw new Error('Could not establish connection. Receiving end does not exist.');
      const r = respostas[`${quadroId}:${msg.op}`] ?? respostas[msg.op] ?? { ok: true, quantos: 1 };
      return typeof r === 'function' ? r() : r;
    },
    async injetar(abaId) {
      injetados.push(abaId);
    },
  });
  return { motor, acoes, enviados, pedidosAjudante, injetados, manter: () => manter };
}

const ABA = { tipo: 'aba', abaId: 9 };
const APP = { tipo: 'app', app: 'spotify' };

test('pausar aba manda só para os quadros que estão tocando', async () => {
  const ctx = montar();
  ctx.motor.atualizarQuadro(9, 0, { tocando: false });
  ctx.motor.atualizarQuadro(9, 4, { tocando: true });
  const r = await ctx.acoes.pausar(ABA, { fadeMs: 300 });
  assert.equal(r.ok, true);
  assert.deepEqual(ctx.enviados, [[9, 4, 'pausar', { fadeMs: 300 }]]);
});

test('retomar aba manda para todos os quadros conhecidos', async () => {
  const ctx = montar();
  ctx.motor.atualizarQuadro(9, 0, { tocando: false });
  ctx.motor.atualizarQuadro(9, 4, { tocando: false });
  await ctx.acoes.retomar(ABA, { fadeMs: 800, voltarSegundos: 2 });
  assert.deepEqual(
    ctx.enviados.map((e) => e[1]),
    [0, 4],
  );
  assert.deepEqual(ctx.enviados[0][3], { fadeMs: 800, voltarSegundos: 2 });
});

test('aba sem quadros conhecidos usa o quadro principal', async () => {
  const ctx = montar();
  await ctx.acoes.pausar(ABA, { fadeMs: 0 });
  assert.equal(ctx.enviados[0][1], 0);
});

test('quadro que sumiu é removido do motor e não derruba os outros', async () => {
  const ctx = montar({ sumidos: new Set([3]) });
  ctx.motor.atualizarQuadro(9, 0, { tocando: true });
  ctx.motor.atualizarQuadro(9, 3, { tocando: true });
  const r = await ctx.acoes.pausar(ABA, {});
  assert.equal(r.ok, true);
  assert.deepEqual(ctx.motor.quadrosDe(9), [0]);
});

test('fonteTocando consulta os quadros e atualiza o motor', async () => {
  const ctx = montar({ respostas: { consultar: { ok: true, tocando: true, meta: { titulo: 'x' } } } });
  ctx.motor.atualizarQuadro(9, 0, { tocando: false });
  assert.equal(await ctx.acoes.fonteTocando(ABA), true);
  assert.equal(ctx.motor.estado().abasTocando, undefined);
  assert.deepEqual(ctx.motor.quadrosTocandoDe(9), [0]);
});

test('fonteTocando reinjeta os scripts se ninguém respondeu', async () => {
  let vez = 0;
  const ctx = montar({
    respostas: {
      consultar: () => (vez++ === 0 ? { ok: false, erro: 'pagina-nao-respondeu' } : { ok: true, tocando: true }),
    },
  });
  assert.equal(await ctx.acoes.fonteTocando(ABA), true);
  assert.deepEqual(ctx.injetados, [9]);
});

test('app: status, pausar e tocar vão para o ajudante', async () => {
  const ctx = montar();
  assert.equal(await ctx.acoes.fonteTocando(APP), true);
  await ctx.acoes.pausar(APP, { fadeMs: 350 });
  assert.equal(ctx.manter(), true, 'mantém o ajudante aberto enquanto pausado');
  await ctx.acoes.retomar(APP, { fadeMs: 900, voltarSegundos: 0 });
  assert.equal(ctx.manter(), false);
  assert.deepEqual(
    ctx.pedidosAjudante.map((p) => p[0]),
    ['status', 'pausar', 'tocar'],
  );
  assert.equal(ctx.pedidosAjudante[1][1].app, 'spotify');
});

test('app: falha no status conta como "não tocando"', async () => {
  const ctx = montar({ ajudanteResp: { ok: false, erro: 'ajudante-ausente' } });
  assert.equal(await ctx.acoes.fonteTocando(APP), false);
});

test('abaixar/restaurar app repassa o nível', async () => {
  const ctx = montar();
  await ctx.acoes.abaixar(APP, { fadeMs: 200, nivel: 0.25 });
  await ctx.acoes.restaurar(APP, { fadeMs: 200 });
  assert.equal(ctx.pedidosAjudante[0][1].nivel, 0.25);
  assert.equal(ctx.pedidosAjudante[1][0], 'restaurar');
});
