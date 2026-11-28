import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PADRAO, normalizarConfig, normalizarSite, siteIgnorado } from '../../extensao/background/config.js';

test('config vazia vira o padrão', () => {
  assert.deepEqual(normalizarConfig(undefined), { ...PADRAO });
  assert.deepEqual(normalizarConfig(null), { ...PADRAO });
  assert.deepEqual(normalizarConfig('lixo'), { ...PADRAO });
});

test('números fora do limite são cortados', () => {
  const c = normalizarConfig({ fadeSaidaMs: -10, toleranciaMs: 999999, volumeAbaixado: 3 });
  assert.equal(c.fadeSaidaMs, 0);
  assert.equal(c.toleranciaMs, 30000);
  assert.equal(c.volumeAbaixado, 1);
});

test('números inválidos voltam ao padrão', () => {
  const c = normalizarConfig({ fadeEntradaMs: 'abc', somMinimoMs: NaN });
  assert.equal(c.fadeEntradaMs, PADRAO.fadeEntradaMs);
  assert.equal(c.somMinimoMs, PADRAO.somMinimoMs);
});

test('modo desconhecido é ignorado', () => {
  assert.equal(normalizarConfig({ modo: 'explodir' }).modo, 'pausar');
  assert.equal(normalizarConfig({ modo: 'abaixar' }).modo, 'abaixar');
});

test('booleanos só aceitam booleanos', () => {
  assert.equal(normalizarConfig({ ligado: 'false' }).ligado, true);
  assert.equal(normalizarConfig({ ligado: false }).ligado, false);
});

test('normalizarSite limpa o que a pessoa digita', () => {
  assert.equal(normalizarSite('https://www.Meet.Google.com/abc-def'), 'meet.google.com');
  assert.equal(normalizarSite('  *.zoom.us  '), 'zoom.us');
  assert.equal(normalizarSite('localhost:8080/x'), 'localhost');
  assert.equal(normalizarSite('não é site'), '');
  assert.equal(normalizarSite(42), '');
});

test('lista de sites é deduplicada e limpa', () => {
  const c = normalizarConfig({ sitesIgnorados: ['meet.google.com', 'https://meet.google.com/', '', '???', 'zoom.us'] });
  assert.deepEqual(c.sitesIgnorados, ['meet.google.com', 'zoom.us']);
});

test('siteIgnorado reconhece domínio e subdomínio', () => {
  const lista = ['google.com'];
  assert.equal(siteIgnorado('https://meet.google.com/x', lista), true);
  assert.equal(siteIgnorado('https://google.com', lista), true);
  assert.equal(siteIgnorado('https://www.google.com', lista), true);
  assert.equal(siteIgnorado('https://notgoogle.com', lista), false);
  assert.equal(siteIgnorado('chrome://extensions', lista), false);
  assert.equal(siteIgnorado('', lista), false);
  assert.equal(siteIgnorado('lixo', lista), false);
});
