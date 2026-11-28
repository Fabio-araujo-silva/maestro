import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor, FASE, ECO_AUDIVEL_MS, AQUECIMENTO_MS, mesmaFonte } from '../../extensao/background/motor.js';
import { criarRelogio } from './ajuda/relogio-falso.js';

const FONTE_ABA = { tipo: 'aba', abaId: 1, titulo: 'Música' };
const FONTE_APP = { tipo: 'app', app: 'spotify', titulo: 'Spotify' };

function montar({ config = {}, tocando = true, falhaPausar = false, falhaRetomar = false } = {}) {
  const relogio = criarRelogio();
  const chamadas = [];
  const estado = { tocando };
  const acoes = {
    async fonteTocando(fonte) {
      chamadas.push(['fonteTocando', fonte.tipo]);
      return estado.tocando;
    },
    async pausar(fonte, opcoes) {
      chamadas.push(['pausar', fonte.tipo, opcoes]);
      if (falhaPausar) return { ok: false, erro: 'sem-resposta' };
      estado.tocando = false;
      return { ok: true };
    },
    async retomar(fonte, opcoes) {
      chamadas.push(['retomar', fonte.tipo, opcoes]);
      if (falhaRetomar) return { ok: false, erro: 'sem-resposta' };
      estado.tocando = true;
      return { ok: true };
    },
    async abaixar(fonte, opcoes) {
      chamadas.push(['abaixar', fonte.tipo, opcoes]);
      return { ok: true };
    },
    async restaurar(fonte, opcoes) {
      chamadas.push(['restaurar', fonte.tipo, opcoes]);
      return { ok: true };
    },
  };
  const emitidos = [];
  const motor = new Motor({
    relogio: relogio.agora,
    agendar: relogio.agendar,
    cancelar: relogio.cancelar,
    acoes,
    config,
    aoMudar: (e) => emitidos.push(e),
  });
  const nomes = () => chamadas.map((c) => c[0]).filter((n) => n !== 'fonteTocando');
  return { motor, relogio, chamadas, nomes, estado, emitidos };
}

// Coloca a música tocando na aba 1 e define ela como fonte.
function comMusicaNaAba(ctx) {
  ctx.motor.atualizarAba(1, { titulo: 'Música', url: 'https://www.youtube.com/watch?v=a' });
  ctx.motor.atualizarQuadro(1, 0, { tocando: true });
  ctx.motor.definirFonte(FONTE_ABA);
  return ctx;
}

test('mesmaFonte compara pelo id certo', () => {
  assert.equal(mesmaFonte(null, null), true);
  assert.equal(mesmaFonte(FONTE_ABA, null), false);
  assert.equal(mesmaFonte(FONTE_ABA, { tipo: 'aba', abaId: 1, titulo: 'outro título' }), true);
  assert.equal(mesmaFonte(FONTE_ABA, { tipo: 'aba', abaId: 2 }), false);
  assert.equal(mesmaFonte(FONTE_APP, { tipo: 'app', app: 'spotify' }), true);
  assert.equal(mesmaFonte(FONTE_APP, FONTE_ABA), false);
});

test('sem fonte definida nada acontece', async () => {
  const ctx = montar();
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), []);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
});

test('outro vídeo começa → pausa a música depois do atraso de ativação', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  assert.equal(ctx.motor.fase, FASE.ARMANDO);
  await ctx.relogio.avancar(200);
  assert.deepEqual(ctx.nomes(), []);
  await ctx.relogio.avancar(60);
  assert.deepEqual(ctx.nomes(), ['pausar']);
  assert.equal(ctx.motor.fase, FASE.PAUSADO);
  assert.equal(ctx.chamadas.find((c) => c[0] === 'pausar')[2].fadeMs, 350);
});

test('som curtinho (menor que o atraso) não pausa nada', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(100);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), []);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
});

test('outro áudio para → música volta depois da tolerância, com fade de entrada', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  assert.equal(ctx.motor.fase, FASE.AGUARDANDO);
  await ctx.relogio.avancar(1400);
  assert.deepEqual(ctx.nomes(), ['pausar']);
  await ctx.relogio.avancar(200);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
  const opcoes = ctx.chamadas.find((c) => c[0] === 'retomar')[2];
  assert.equal(opcoes.fadeMs, 900);
  assert.equal(opcoes.voltarSegundos, 0);
});

test('vídeo seguinte começa dentro da tolerância → música continua pausada', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(800);
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  assert.equal(ctx.motor.fase, FASE.PAUSADO);
  await ctx.relogio.avancar(10000);
  assert.deepEqual(ctx.nomes(), ['pausar']);
});

test('se a música já estava parada, não pausa e não devolve depois', async () => {
  const ctx = comMusicaNaAba(montar({ tocando: false }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.nomes(), []);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), []);
});

test('cada interrupção é tratada só uma vez (música ligada pela pessoa durante a aula fica)', async () => {
  const ctx = comMusicaNaAba(montar({ tocando: false }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  // A pessoa liga a música no meio da aula, de propósito.
  ctx.estado.tocando = true;
  ctx.motor.atualizarQuadro(1, 0, { tocando: true });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), []);
});

test('a própria aba da música nunca conta como interrupção', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(1, 7, { tocando: true });
  ctx.motor.atualizarAba(1, { audivel: true });
  await ctx.relogio.avancar(10000);
  assert.deepEqual(ctx.nomes(), []);
});

test('aba silenciada pelo Chrome não interrompe', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarAba(2, { mudo: true });
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(1000);
  assert.deepEqual(ctx.nomes(), []);
  // tirou do mudo → agora interrompe
  ctx.motor.atualizarAba(2, { mudo: false });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.nomes(), ['pausar']);
});

test('sites ignorados não interrompem', async () => {
  const ctx = comMusicaNaAba(montar({ config: { sitesIgnorados: ['meet.google.com'] } }));
  ctx.motor.atualizarAba(2, { url: 'https://meet.google.com/abc' });
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(1000);
  assert.deepEqual(ctx.nomes(), []);
});

test('som genérico (Web Audio) precisa durar somMinimoMs para contar', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarAba(3, { audivel: true });
  await ctx.relogio.avancar(1000);
  assert.deepEqual(ctx.nomes(), []);
  await ctx.relogio.avancar(500);
  assert.deepEqual(ctx.nomes(), ['pausar']);
  ctx.motor.atualizarAba(3, { audivel: false });
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('som genérico desligado nas configurações é ignorado', async () => {
  const ctx = comMusicaNaAba(montar({ config: { detectarQualquerSom: false } }));
  ctx.motor.atualizarAba(3, { audivel: true });
  await ctx.relogio.avancar(10000);
  assert.deepEqual(ctx.nomes(), []);
});

test('o "eco" do audível depois que o vídeo para não segura a música', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarAba(2, { audivel: true });
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.equal(ctx.motor.fase, FASE.PAUSADO);
  // vídeo pausou, mas o Chrome ainda diz "audível" por 2 s
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  ctx.motor.atualizarAba(2, { audivel: false });
  await ctx.relogio.avancar(ECO_AUDIVEL_MS);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('pessoa dá play na música durante a interrupção → paramos de mexer', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.estado.tocando = true;
  ctx.motor.usuarioRetomouFonte();
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), ['pausar']);
  // uma interrupção NOVA volta a ser tratada normalmente
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.nomes(), ['pausar', 'pausar']);
});

test('botão "voltar agora" devolve na hora e não pausa de novo pela mesma interrupção', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.equal(ctx.motor.retomarAgora(), true);
  await ctx.relogio.avancar(10);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  assert.equal(ctx.motor.retomarAgora(), false);
});

test('desligar com a música pausada devolve a música', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.definirLigado(false);
  await ctx.relogio.avancar(10);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
  assert.equal(ctx.motor.estado().ligado, false);
});

test('desligar durante o "armando" cancela a pausa', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(100);
  ctx.motor.definirLigado(false);
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), []);
});

test('fechar a aba que interrompia devolve a música', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.removerAba(2);
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('fechar a aba da música esquece a fonte', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.removerAba(1);
  assert.equal(ctx.motor.fonte, null);
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(1000);
  assert.deepEqual(ctx.nomes(), []);
});

test('modo abaixar usa abaixar/restaurar com o nível configurado', async () => {
  const ctx = comMusicaNaAba(montar({ config: { modo: 'abaixar', volumeAbaixado: 0.3 } }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['abaixar', 'restaurar']);
  assert.equal(ctx.chamadas.find((c) => c[0] === 'abaixar')[2].nivel, 0.3);
});

test('mudar o modo no meio de uma pausa devolve do jeito que foi aplicado', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.definirConfig({ ...ctx.motor.config, modo: 'abaixar' });
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('falha ao pausar registra erro e não tenta retomar', async () => {
  const ctx = comMusicaNaAba(montar({ falhaPausar: true }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
  assert.equal(ctx.motor.estado().ultimoErro, 'sem-resposta');
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(5000);
  assert.deepEqual(ctx.nomes(), ['pausar']);
});

test('falha ao retomar não trava: volta para ocioso e trata a próxima', async () => {
  const ctx = comMusicaNaAba(montar({ falhaRetomar: true }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(1600);
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
  assert.equal(ctx.motor.estado().ultimoErro, 'sem-resposta');
});

test('fonte "app do computador" consulta e pausa pelo ajudante', async () => {
  const ctx = montar();
  ctx.motor.definirFonte(FONTE_APP);
  ctx.motor.atualizarQuadro(5, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.chamadas.map((c) => c[0]), ['fonteTocando', 'pausar']);
  assert.equal(ctx.chamadas[1][1], 'app');
});

test('escolher a fonte com algo já tocando não pausa na hora', async () => {
  const ctx = montar();
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  ctx.motor.definirFonte(FONTE_APP);
  await ctx.relogio.avancar(1000);
  assert.deepEqual(ctx.nomes(), []);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(100);
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.nomes(), ['pausar']);
});

test('nova interrupção durante o fade de volta é tratada', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(1600);
  ctx.motor.atualizarQuadro(3, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar', 'pausar']);
});

test('estado salvo é restaurado sem devolver a música antes do aquecimento', async () => {
  const a = comMusicaNaAba(montar());
  a.motor.atualizarAba(2, { titulo: 'Aula' });
  a.motor.atualizarQuadro(2, 0, { tocando: true });
  await a.relogio.avancar(300);
  const salvo = JSON.parse(JSON.stringify(a.motor.serializar()));

  // "service worker reiniciou": motor novo, só com o que foi salvo
  const b = montar();
  b.motor.restaurar(salvo);
  assert.equal(b.motor.fase, FASE.PAUSADO);
  assert.equal(b.motor.estado().motivo.titulo, 'Aula');
  // a aula ainda está tocando: nada muda
  await b.relogio.avancar(AQUECIMENTO_MS + 100);
  assert.deepEqual(b.nomes(), []);
  // a aula acaba
  b.motor.atualizarQuadro(2, 0, { tocando: false });
  await b.relogio.avancar(1600);
  assert.deepEqual(b.nomes(), ['retomar']);
});

test('restaurar no meio de "pausando" sem aplicado vira ocioso', () => {
  const ctx = montar();
  ctx.motor.restaurar({ fase: FASE.PAUSANDO, fonte: FONTE_APP, aplicado: null });
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
});

test('restaurar lixo não quebra', () => {
  const ctx = montar();
  ctx.motor.restaurar(null);
  ctx.motor.restaurar({ fase: 'inventada', abas: 'x' });
  assert.equal(ctx.motor.fase, FASE.OCIOSO);
});

test('estado() expõe metadados da música da aba fonte', () => {
  const ctx = montar();
  ctx.motor.atualizarQuadro(1, 0, { tocando: true, meta: { titulo: 'Clair de Lune', artista: 'Debussy' } });
  ctx.motor.definirFonte(FONTE_ABA);
  const e = ctx.motor.estado();
  assert.equal(e.fonteTocando, true);
  assert.equal(e.fonteMeta.artista, 'Debussy');
});

test('abasTocando lista o que está tocando (para sugerir como fonte)', () => {
  const ctx = montar();
  ctx.motor.atualizarAba(4, { titulo: 'Lo-fi', url: 'https://music.youtube.com' });
  ctx.motor.atualizarQuadro(4, 0, { tocando: true });
  ctx.motor.atualizarAba(5, { titulo: 'Parado' });
  const lista = ctx.motor.abasTocando();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].abaId, 4);
});

test('substituirAba mantém a fonte apontando para a aba nova', () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.substituirAba(10, 1);
  assert.equal(ctx.motor.fonte.abaId, 10);
  assert.deepEqual(ctx.motor.quadrosDe(10), [0]);
});

test('iframe que some (quadro removido) encerra a interrupção', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 5, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.removerQuadro(2, 5);
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('navegar para outra página limpa os quadros', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  ctx.motor.atualizarQuadro(2, 3, { tocando: true });
  await ctx.relogio.avancar(300);
  ctx.motor.limparQuadros(2);
  await ctx.relogio.avancar(1600);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});

test('aoMudar é chamado com o estado atual', async () => {
  const ctx = comMusicaNaAba(montar());
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(300);
  const ultimo = ctx.emitidos.at(-1);
  assert.equal(ultimo.fase, FASE.PAUSADO);
  assert.equal(ultimo.aplicado, 'pausar');
});

test('tolerância zero devolve imediatamente', async () => {
  const ctx = comMusicaNaAba(montar({ config: { toleranciaMs: 0, atrasoAtivacaoMs: 0 } }));
  ctx.motor.atualizarQuadro(2, 0, { tocando: true });
  await ctx.relogio.avancar(0);
  ctx.motor.atualizarQuadro(2, 0, { tocando: false });
  await ctx.relogio.avancar(0);
  assert.deepEqual(ctx.nomes(), ['pausar', 'retomar']);
});
