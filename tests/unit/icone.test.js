import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aparenciaDoIcone } from '../../extensao/background/icone.js';
import { FASE } from '../../extensao/background/motor.js';

const traduzir = (chave, subs) => (subs ? `${chave}(${subs.join(',')})` : chave);
const base = { ligado: true, fase: FASE.OCIOSO, fonte: null, aplicado: null, motivo: null, ultimoErro: null };

test('desligado mostra "off"', () => {
  const a = aparenciaDoIcone({ ...base, ligado: false }, traduzir);
  assert.equal(a.texto, 'off');
});

test('sem fonte não mostra selo', () => {
  assert.equal(aparenciaDoIcone(base, traduzir).texto, '');
});

test('com fonte e ocioso mostra a nota', () => {
  const a = aparenciaDoIcone({ ...base, fonte: { tipo: 'app', app: 'spotify', titulo: 'Spotify' } }, traduzir);
  assert.equal(a.texto, '♪');
  assert.match(a.dica, /tipWatching\(Spotify\)/);
});

test('pausado mostra quem interrompeu', () => {
  const a = aparenciaDoIcone(
    { ...base, fonte: { tipo: 'aba', abaId: 1 }, fase: FASE.PAUSADO, aplicado: 'pausar', motivo: { titulo: 'Aula 3' } },
    traduzir,
  );
  assert.equal(a.texto, '❚❚');
  assert.match(a.dica, /tipPaused\(Aula 3\)/);
});

test('abaixado mostra seta', () => {
  const a = aparenciaDoIcone({ ...base, fonte: { tipo: 'aba', abaId: 1 }, fase: FASE.AGUARDANDO, aplicado: 'abaixar' }, traduzir);
  assert.equal(a.texto, '↓');
});

test('erro aparece quando nada está pausado', () => {
  const a = aparenciaDoIcone({ ...base, fonte: { tipo: 'app', app: 'spotify' }, ultimoErro: 'ajudante-ausente' }, traduzir);
  assert.equal(a.texto, '!');
});
