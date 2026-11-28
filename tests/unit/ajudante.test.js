import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ajudante, classificarErro, NOME_HOST } from '../../extensao/background/ajudante.js';

// Porta falsa no formato do chrome.runtime.Port.
function portaFalsa({ responder = true, atrasoMs = 0, resposta = (m) => ({ id: m.id, ok: true, eco: m.op }) } = {}) {
  const ouvintesMsg = [];
  const ouvintesDesc = [];
  const enviados = [];
  const porta = {
    enviados,
    desconectada: false,
    onMessage: { addListener: (fn) => ouvintesMsg.push(fn) },
    onDisconnect: { addListener: (fn) => ouvintesDesc.push(fn) },
    postMessage(m) {
      enviados.push(m);
      if (!responder) return;
      setTimeout(() => ouvintesMsg.forEach((fn) => fn(resposta(m))), atrasoMs);
    },
    disconnect() {
      porta.desconectada = true;
    },
    cair() {
      ouvintesDesc.forEach((fn) => fn());
    },
  };
  return porta;
}

test('nome do host segue o formato exigido pelo Chrome', () => {
  assert.match(NOME_HOST, /^[a-z0-9_]+(\.[a-z0-9_]+)+$/);
});

test('classificarErro entende as mensagens do Chrome', () => {
  assert.equal(classificarErro('Specified native messaging host not found.'), 'ajudante-ausente');
  assert.equal(classificarErro('Access to the specified native messaging host is forbidden.'), 'ajudante-sem-permissao');
  assert.equal(classificarErro('Native host has exited.'), 'ajudante-encerrou');
  assert.equal(classificarErro('Error when communicating with the native messaging host.'), 'ajudante-falhou');
  assert.equal(classificarErro(undefined), 'ajudante-desconectou');
});

test('pedir manda id+op e resolve com a resposta', async () => {
  const porta = portaFalsa();
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined });
  const r = await a.pedir('status', { app: 'spotify' });
  assert.equal(r.ok, true);
  assert.equal(r.eco, 'status');
  assert.deepEqual(porta.enviados[0], { app: 'spotify', id: 1, op: 'status' });
  assert.equal(a.estado, 'conectado');
  a.desconectar();
});

test('host ausente: onDisconnect com erro resolve pendentes com ajudante-ausente', async () => {
  const porta = portaFalsa({ responder: false });
  const a = new Ajudante({ conectar: () => porta, lerErro: () => 'Specified native messaging host not found.' });
  const p = a.pedir('ola');
  porta.cair();
  const r = await p;
  assert.deepEqual(r, { ok: false, erro: 'ajudante-ausente' });
  assert.equal(a.estado, 'ausente');
});

test('connectNative que lança exceção vira ajudante-ausente sem travar', async () => {
  const a = new Ajudante({
    conectar: () => {
      throw new Error('Specified native messaging host not found.');
    },
  });
  const r = await a.pedir('ola');
  assert.equal(r.ok, false);
  assert.equal(r.erro, 'ajudante-ausente');
});

test('pedido sem resposta estoura o tempo limite', async () => {
  const porta = portaFalsa({ responder: false });
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined });
  const r = await a.pedir('pausar', {}, 30);
  assert.deepEqual(r, { ok: false, erro: 'ajudante-demorou' });
  a.desconectar();
});

test('reconecta sozinho depois de cair', async () => {
  let conexoes = 0;
  let atual;
  const a = new Ajudante({
    conectar: () => {
      conexoes++;
      atual = portaFalsa();
      return atual;
    },
    lerErro: () => 'Native host has exited.',
  });
  await a.pedir('ola');
  atual.cair();
  assert.equal(a.estado, 'erro');
  const r = await a.pedir('ola');
  assert.equal(r.ok, true);
  assert.equal(conexoes, 2);
  a.desconectar();
});

test('respostas fora de ordem chegam no pedido certo', async () => {
  const porta = portaFalsa({
    resposta: (m) => ({ id: m.id, ok: true, valor: m.op }),
    atrasoMs: 0,
  });
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined });
  const [x, y] = await Promise.all([a.pedir('um'), a.pedir('dois')]);
  assert.equal(x.valor, 'um');
  assert.equal(y.valor, 'dois');
  a.desconectar();
});

test('desconecta depois de ficar ocioso, mas não enquanto mantido', async () => {
  const porta = portaFalsa();
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined, ociosoMs: 20 });
  a.definirManterConectado(true);
  await a.pedir('ola');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(porta.desconectada, false);
  a.definirManterConectado(false);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(porta.desconectada, true);
  assert.equal(a.estado, 'conectado', 'desconexão por ociosidade não marca erro');
});

test('ola guarda versão, sistema e apps', async () => {
  const porta = portaFalsa({
    resposta: (m) => ({ id: m.id, ok: true, versao: '1.0.0', sistema: 'windows', apps: [{ id: 'spotify', nome: 'Spotify' }] }),
  });
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined });
  const mudancas = [];
  a.aoMudar((r) => mudancas.push(r.estado));
  await a.ola();
  assert.equal(a.info.sistema, 'windows');
  assert.equal(a.info.apps[0].nome, 'Spotify');
  assert.ok(mudancas.includes('conectado'));
  a.desconectar();
});

test('motivos diferentes para manter aberto não se anulam', async () => {
  const porta = portaFalsa();
  const a = new Ajudante({ conectar: () => porta, lerErro: () => undefined, ociosoMs: 20 });
  a.definirManterConectado(true, 'fonte');
  a.definirManterConectado(true, 'pausa');
  await a.pedir('ola');
  a.definirManterConectado(false, 'pausa');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(porta.desconectada, false, "ainda há o motivo 'fonte'");
  assert.equal(a.conectado, true);
  a.definirManterConectado(false, 'fonte');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(porta.desconectada, true);
  assert.equal(a.conectado, false);
});
