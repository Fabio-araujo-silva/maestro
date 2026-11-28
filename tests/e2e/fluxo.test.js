// Testes de ponta a ponta: Chrome de verdade, extensão de verdade, áudio de verdade (mudo).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirAmbiente, esperarAte, dormir, COM_JANELA } from './ajuda/ambiente.js';

let amb;
let musica;
let idMusica;

const tocandoMusica = () => musica.evaluate(() => !window.m.paused);
const volumeMusica = () => musica.evaluate(() => window.m.volume);
const faseMotor = () => amb.sw.evaluate(() => globalThis.maestro.motor.fase);

// Configuração rápida para os testes não demorarem.
const CONFIG_TESTE = { fadeSaidaMs: 200, fadeEntradaMs: 400, toleranciaMs: 600, atrasoAtivacaoMs: 150 };

before(async () => {
  amb = await abrirAmbiente();
  await amb.sw.evaluate(async (c) => {
    const { motor } = globalThis.maestro;
    await chrome.storage.sync.set({ config: { ...motor.config, ...c } });
    motor.definirConfig({ ...motor.config, ...c });
  }, CONFIG_TESTE);
  musica = await amb.abrir('musica.html');
  await musica.evaluate(() => window.m.play());
  idMusica = await amb.idDaAba(musica);
  const r = await amb.sw.evaluate((id) => globalThis.maestro.usarAba(id), idMusica);
  assert.equal(r.ok, true, 'definir a aba da música como fonte');
  await esperarAte(() => amb.sw.evaluate(() => globalThis.maestro.motor.estado().fonteTocando), {
    mensagem: 'motor perceber a música tocando',
  });
});

after(async () => {
  await amb?.fechar();
});

function comLimite(promessa, ms, mensagem) {
  return Promise.race([
    promessa,
    new Promise((_, falha) => setTimeout(() => falha(new Error(`tempo esgotado: ${mensagem}`)), ms)),
  ]);
}

async function garantirMusicaTocando() {
  // Fecha o que sobrou de testes anteriores (uma aba tocando seguraria a interrupção).
  for (const p of await amb.navegador.pages()) {
    if (p !== musica && /outro|mudo|solto|sombra|quadro|sessao|curto|webaudio/.test(p.url())) await p.close();
  }
  if (!(await tocandoMusica())) await musica.evaluate(() => window.m.play());
  await esperarAte(async () => (await faseMotor()) === 'ocioso', { mensagem: 'motor ocioso' });
}

test('outro vídeo pausa a música e, quando para, ela volta do mesmo ponto com o volume original', async () => {
  await garantirMusicaTocando();
  const aula = await amb.abrir('outro.html');
  await dormir(300);
  const antes = await musica.evaluate(() => window.m.currentTime);

  await aula.evaluate(() => window.v.play());
  const tempoPausa = await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'música pausar' });
  assert.ok(tempoPausa < 2000, `pausou em ${tempoPausa} ms`);
  await esperarAte(async () => (await volumeMusica()) === 0.8, { limite: 1000, mensagem: 'volume restaurado logo após pausar' });
  const pausadaEm = await musica.evaluate(() => window.m.currentTime);
  assert.ok(pausadaEm >= antes, 'posição não andou para trás');

  await dormir(800);
  const parada = await musica.evaluate(() => window.m.currentTime);
  assert.ok(Math.abs(parada - pausadaEm) < 0.05, 'música ficou parada durante a aula');

  await aula.evaluate(() => window.v.pause());
  const tempoVolta = await esperarAte(tocandoMusica, { mensagem: 'música voltar' });
  assert.ok(tempoVolta >= 500, `respeitou a tolerância (${tempoVolta} ms)`);
  // Durante o fade de entrada o volume cresce até o original.
  await esperarAte(async () => Math.abs((await volumeMusica()) - 0.8) < 0.001, { mensagem: 'volume voltar a 0.8' });
  const retomadaEm = await musica.evaluate(() => window.m.currentTime);
  assert.ok(retomadaEm - pausadaEm < 1.5, 'retomou de onde parou');
  await aula.close();
});

test('som curto (notificação) não pausa a música', async () => {
  await garantirMusicaTocando();
  const p = await amb.abrir('curto.html');
  await p.evaluate(() => window.tocarPlim());
  await dormir(1500);
  assert.equal(await tocandoMusica(), true);
  await p.close();
});

test('vídeo mudo em autoplay não pausa a música', async () => {
  await garantirMusicaTocando();
  const p = await amb.abrir('mudo.html');
  await p.evaluate(() => window.v.play());
  await dormir(1200);
  assert.equal(await tocandoMusica(), true);
  // ...mas se a pessoa tirar o mudo, aí sim pausa
  await p.evaluate(() => {
    window.v.muted = false;
  });
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar quando tira o mudo' });
  await p.evaluate(() => window.v.pause());
  await esperarAte(tocandoMusica, { mensagem: 'voltar' });
  await p.close();
});

test('áudio criado com new Audio() fora da página é detectado', async () => {
  await garantirMusicaTocando();
  const p = await amb.abrir('solto.html');
  await p.evaluate(() => window.a.play());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar por áudio solto' });
  await p.evaluate(() => window.a.pause());
  await esperarAte(tocandoMusica, { mensagem: 'voltar' });
  await p.close();
});

test('áudio dentro de shadow DOM fechado é detectado', async () => {
  await garantirMusicaTocando();
  const p = await amb.abrir('sombra.html');
  await p.evaluate(() => window.a.play());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar por shadow DOM' });
  await p.evaluate(() => window.a.pause());
  await esperarAte(tocandoMusica, { mensagem: 'voltar' });
  await p.close();
});

test('vídeo dentro de iframe é detectado', async () => {
  await garantirMusicaTocando();
  const p = await amb.abrir('quadro.html');
  await dormir(300);
  await p.evaluate(() => window.tocarNoQuadro());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar por iframe' });
  await p.evaluate(() => window.pausarNoQuadro());
  await esperarAte(tocandoMusica, { mensagem: 'voltar' });
  await p.close();
});

test('fechar a aba que interrompia devolve a música', async () => {
  await garantirMusicaTocando();
  const aula = await amb.abrir('outro.html');
  await aula.evaluate(() => window.v.play());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar' });
  await aula.close();
  await esperarAte(tocandoMusica, { mensagem: 'voltar depois de fechar' });
});

test('se a pessoa der play na música durante a aula, o Maestro respeita', async () => {
  await garantirMusicaTocando();
  const aula = await amb.abrir('outro.html');
  await aula.evaluate(() => window.v.play());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar' });
  await musica.evaluate(() => window.m.play());
  await esperarAte(async () => (await faseMotor()) === 'ocioso', { mensagem: 'motor soltar a fonte' });
  await dormir(600);
  assert.equal(await tocandoMusica(), true, 'continua tocando');
  await aula.evaluate(() => window.v.pause());
  await dormir(1200);
  assert.equal(await tocandoMusica(), true);
  await aula.close();
});

test('música que já estava pausada não é ligada depois da aula', async () => {
  await garantirMusicaTocando();
  await musica.evaluate(() => window.m.pause());
  await dormir(200);
  const aula = await amb.abrir('outro.html');
  await aula.evaluate(() => window.v.play());
  await dormir(800);
  await aula.evaluate(() => window.v.pause());
  await dormir(1400);
  assert.equal(await tocandoMusica(), false, 'continua pausada');
  await aula.close();
});

test('modo abaixar: reduz o volume e devolve sem pausar', async () => {
  await garantirMusicaTocando();
  await amb.sw.evaluate(() => {
    const { motor } = globalThis.maestro;
    motor.definirConfig({ ...motor.config, modo: 'abaixar', volumeAbaixado: 0.25 });
  });
  const aula = await amb.abrir('outro.html');
  await aula.evaluate(() => window.v.play());
  await esperarAte(async () => Math.abs((await volumeMusica()) - 0.2) < 0.01, { mensagem: 'abaixar para 0.8×0.25' });
  assert.equal(await tocandoMusica(), true, 'continua tocando baixinho');
  await aula.evaluate(() => window.v.pause());
  await esperarAte(async () => Math.abs((await volumeMusica()) - 0.8) < 0.001, { mensagem: 'volume voltar' });
  await amb.sw.evaluate(() => {
    const { motor } = globalThis.maestro;
    motor.definirConfig({ ...motor.config, modo: 'pausar' });
  });
  await aula.close();
});

test('player com Media Session é controlado pelos botões do próprio site', async () => {
  await garantirMusicaTocando();
  // A música de teste para, para não virar "outro áudio" enquanto a fonte é o player.
  await musica.evaluate(() => window.m.pause());
  const p = await amb.abrir('sessao.html');
  const aula = await amb.abrir('outro.html');
  try {
    await p.evaluate(() => window.tocar());
    const id = await amb.idDaAba(p);
    await amb.sw.evaluate((i) => globalThis.maestro.usarAba(i), id);
    await dormir(300);
    await aula.evaluate(() => window.v.play());
    await esperarAte(() => p.evaluate(() => window.m.paused), { mensagem: 'pausar pelo site' });
    assert.equal(await p.evaluate(() => window.estadoDoSite), 'parado', 'interface do site ficou sincronizada');
    await aula.evaluate(() => window.v.pause());
    await esperarAte(() => p.evaluate(() => !window.m.paused), { mensagem: 'voltar pelo site' });
    assert.equal(await p.evaluate(() => window.estadoDoSite), 'tocando');
    assert.deepEqual(await p.evaluate(() => window.chamadasDoSite), ['play', 'pause', 'play']);
    const meta = await amb.sw.evaluate(() => globalThis.maestro.motor.estado().fonteMeta);
    assert.equal(meta?.titulo, 'Faixa de Teste');
  } finally {
    await aula.close();
    await p.close();
    // volta a fonte original para os próximos testes
    await amb.sw.evaluate((i) => globalThis.maestro.usarAba(i), idMusica);
  }
});

test('desligar o Maestro devolve a música na hora', async () => {
  await garantirMusicaTocando();
  const aula = await amb.abrir('outro.html');
  await aula.evaluate(() => window.v.play());
  await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar' });
  await amb.sw.evaluate(() => globalThis.maestro.motor.definirLigado(false));
  await esperarAte(tocandoMusica, { mensagem: 'voltar ao desligar', limite: 3000 });
  await amb.sw.evaluate(() => globalThis.maestro.motor.definirLigado(true));
  await aula.evaluate(() => window.v.pause());
  await aula.close();
});

test('som de Web Audio (sem <audio>/<video>) também pausa, pelo indicador de som da aba', { skip: !COM_JANELA && 'precisa de MAESTRO_E2E_JANELA=1 (o modo headless não calcula o “audível”)' }, async () => {
  await garantirMusicaTocando();
  await amb.sw.evaluate(() => {
    const { motor } = globalThis.maestro;
    motor.definirConfig({ ...motor.config, somMinimoMs: 300 });
  });
  const p = await amb.abrir('webaudio.html');
  try {
    await p.evaluate(() => window.ligar());
    await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar por Web Audio', limite: 10000 });
    await p.evaluate(() => window.desligar());
    await esperarAte(tocandoMusica, { mensagem: 'voltar depois do Web Audio', limite: 10000 });
  } finally {
    await p.close();
  }
});

// Simula o Chrome encerrando o service worker no meio de uma pausa e confere que o worker
// novo lembra de tudo: que a música foi pausada por nós, quem interrompeu e qual é a fonte.
// Observação: depois de um "parar worker" do DevTools, o Chrome às vezes só religa o worker
// quando uma página da extensão abre (as mensagens das abas ficam na fila). Por isso o teste
// religa o worker abrindo a página de opções — no uso real o Maestro nem dorme durante uma
// interrupção (ver ajustarManterVivo no service worker).
test('o Chrome desligar o service worker no meio da pausa não trava nada', async () => {
  await garantirMusicaTocando();
  const aula = await amb.abrir('outro.html');
  try {
    await aula.evaluate(() => window.v.play());
    await esperarAte(async () => !(await tocandoMusica()), { mensagem: 'pausar' });
    await dormir(200);

    const cdp = await aula.createCDPSession();
    await cdp.send('ServiceWorker.enable');
    const parou = new Promise((ok) =>
      cdp.on('ServiceWorker.workerVersionUpdated', (e) => {
        if (e.versions.some((v) => v.scriptURL.endsWith('service-worker.js') && v.runningStatus === 'stopped')) ok();
      }),
    );
    await cdp.send('ServiceWorker.stopAllWorkers');
    await comLimite(parou, 5000, 'o service worker parar');

    // Religa o worker: ele tem que acordar ainda "pausado", sem devolver a música antes da hora.
    const pagina = await amb.navegador.newPage();
    await pagina.goto(`chrome-extension://${amb.idExtensao}/opcoes/opcoes.html`);
    const r = await pagina.evaluate(() => chrome.runtime.sendMessage({ tipo: 'estado' }));
    assert.equal(r.estado.fase, 'pausado', 'acordou lembrando que a música está pausada');
    assert.equal(r.estado.fonte?.tipo, 'aba', 'lembrou a fonte');
    await dormir(1500);
    assert.equal(await tocandoMusica(), false, 'não devolveu a música com a aula ainda tocando');

    // A aula termina: o worker novo devolve a música.
    await aula.evaluate(() => window.v.pause());
    await esperarAte(tocandoMusica, { mensagem: 'voltar depois do reinício', limite: 8000 });
    await esperarAte(
      async () => (await pagina.evaluate(() => chrome.runtime.sendMessage({ tipo: 'estado' }))).estado.fase === 'ocioso',
      { mensagem: 'motor voltar a ocioso' },
    );
    await pagina.close();
  } finally {
    await aula.close();
  }
});
