// Validação manual com o YouTube de verdade (precisa de internet).
// Abre dois vídeos: o primeiro é a "música", o segundo a "aula". Mede quanto tempo a
// música leva para pausar, se ela volta do mesmo ponto e como o volume sobe no fade.
//
// Uso: MAESTRO_E2E_JANELA=1 node scripts/validar-youtube.mjs [idMusica] [idAula]
// (com janela: no modo headless o YouTube às vezes não carrega o vídeo)
import { abrirAmbiente, dormir } from '../tests/e2e/ajuda/ambiente.js';

const [idMusica = 'aircAruvnKk', idAula = 'IHZwWFHWa-w'] = process.argv.slice(2);
const amb = await abrirAmbiente();
const t0 = Date.now();
const log = (...a) => console.log(`${String(Date.now() - t0).padStart(6)} ms`, ...a);

async function abrirYT(id) {
  const p = await amb.navegador.newPage();
  await p.goto(`https://www.youtube.com/watch?v=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('video', { timeout: 30000 });
  await dormir(2000);
  return p;
}

// Dá play e espera o vídeo de fato andar (e qualquer anúncio terminar).
async function tocarDeVerdade(p, nome) {
  await p.evaluate(() => {
    document.querySelector('video').play();
  });
  const fim = Date.now() + 60000;
  while (Date.now() < fim) {
    const ok = await p.evaluate(() => {
      const v = document.querySelector('video');
      const anuncio = !!document.querySelector('.ad-showing');
      if (anuncio) document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click();
      if (v.paused && !anuncio) v.play();
      return !anuncio && !v.paused && v.currentTime > 1;
    });
    if (ok) return;
    await dormir(250);
  }
  const estado = await p.evaluate(() => {
    const v = document.querySelector('video');
    return { pausado: v.paused, tempo: v.currentTime, prontidao: v.readyState, anuncio: !!document.querySelector('.ad-showing'), src: !!v.src };
  });
  throw new Error(`o vídeo "${nome}" não começou a tocar: ${JSON.stringify(estado)}`);
}
const video = (p) =>
  p.evaluate(() => {
    const v = document.querySelector('video');
    return { tocando: !v.paused, tempo: +v.currentTime.toFixed(2), volume: +v.volume.toFixed(3) };
  });

try {
  const musica = await abrirYT(idMusica);
  await tocarDeVerdade(musica, 'música');
  await amb.noSw((i) => globalThis.maestro.usarAba(i), await amb.idDaAba(musica));
  const volumeOriginal = (await video(musica)).volume;
  log('música tocando', await video(musica));

  const aula = await abrirYT(idAula);
  // A aula não pode ter anúncio na frente: esperamos ela tocar com a música já pausada ou não.
  const inicioAula = Date.now();
  await aula.evaluate(() => {
    document.querySelector('video').play();
  });
  while ((await video(musica)).tocando) await dormir(50);
  log(`música pausou ${Date.now() - inicioAula} ms depois de a aula começar`);
  const pausadaEm = (await video(musica)).tempo;
  await dormir(3000);

  await aula.evaluate(() => document.querySelector('video').pause());
  const fimAula = Date.now();
  while (!(await video(musica)).tocando) await dormir(50);
  log(`música voltou ${Date.now() - fimAula} ms depois de a aula parar`);
  const curva = [];
  for (let i = 0; i < 25; i++) {
    curva.push((await video(musica)).volume);
    await dormir(60);
  }
  const depois = await video(musica);
  log(`posição: pausou em ${pausadaEm}s, retomou em ~${depois.tempo}s`);
  log(`volume no fade de volta: ${curva.join(' → ')}`);
  log(depois.volume === volumeOriginal ? 'volume original devolvido ✔' : `volume diferente: ${depois.volume} ≠ ${volumeOriginal} ✖`);
} finally {
  await amb.fechar();
}
