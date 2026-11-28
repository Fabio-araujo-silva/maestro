// Gera os PNGs do ícone (16, 32, 48, 128 px) a partir de extensao/icones/icone.svg.
// Uso: node scripts/gerar-icones.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import puppeteer from 'puppeteer';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pasta = path.join(raiz, 'extensao', 'icones');
const svg = await readFile(path.join(pasta, 'icone.svg'), 'utf8');

const navegador = await puppeteer.launch({ headless: true });
try {
  const pagina = await navegador.newPage();
  for (const tamanho of [16, 32, 48, 128]) {
    await pagina.setViewport({ width: tamanho, height: tamanho, deviceScaleFactor: 1 });
    await pagina.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">
        <img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"
             width="${tamanho}" height="${tamanho}" style="display:block"></body></html>`,
    );
    await pagina.waitForFunction(() => document.querySelector('img').complete);
    const png = await pagina.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: tamanho, height: tamanho } });
    await writeFile(path.join(pasta, `icone-${tamanho}.png`), png);
    console.log(`icone-${tamanho}.png`);
  }
} finally {
  await navegador.close();
}
