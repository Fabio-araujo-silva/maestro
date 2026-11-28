// Gera as capturas de tela reais usadas na documentação (docs/img/tela-*.png).
// Uso: node scripts/capturas.mjs
import path from 'node:path';
import { abrirAmbiente, dormir, RAIZ } from '../tests/e2e/ajuda/ambiente.js';

const DESTINO = path.join(RAIZ, 'docs', 'img');
const amb = await abrirAmbiente();
const ext = `chrome-extension://${amb.idExtensao}`;

try {
  const musica = await amb.abrir('demo-musica.html');
  await musica.evaluate(() => window.m.play());
  const idMusica = await amb.idDaAba(musica);
  await amb.noSw((i) => globalThis.maestro.usarAba(i), idMusica);
  await dormir(600);

  async function foto(nome, url, { largura = 360, altura = 600, esquema = 'dark', recorte } = {}) {
    const p = await amb.navegador.newPage();
    await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: esquema }]);
    await p.setViewport({ width: largura, height: altura, deviceScaleFactor: 2 });
    await p.goto(url);
    await dormir(800);
    const arquivo = path.join(DESTINO, `${nome}.png`);
    if (recorte) await p.screenshot({ path: arquivo, clip: recorte });
    else await p.screenshot({ path: arquivo, fullPage: true });
    await p.close();
    console.log(`docs/img/${nome}.png`);
  }

  const popup = `${ext}/popup/popup.html?aba=${idMusica}`;
  await foto('tela-popup-tocando', popup);
  await foto('tela-popup-claro', popup, { esquema: 'light' });

  const aula = await amb.abrir('demo-aula.html');
  await aula.evaluate(() => window.v.play());
  await dormir(1500);
  await foto('tela-popup-pausado', popup);
  await aula.evaluate(() => window.v.pause());
  await dormir(2500);

  await foto('tela-opcoes', `${ext}/opcoes/opcoes.html`, {
    largura: 1100,
    altura: 760,
    recorte: { x: 0, y: 0, width: 1100, height: 760 },
  });
} finally {
  await amb.fechar();
}
