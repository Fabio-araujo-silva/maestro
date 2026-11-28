// Verificações de consistência do projeto (rodadas também na integração contínua).
// Uso: npm run lint
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ler = (p) => readFileSync(path.join(raiz, p), 'utf8');
const problemas = [];
const ok = [];

function arquivos(pasta, filtro) {
  const saida = [];
  for (const nome of readdirSync(path.join(raiz, pasta))) {
    const rel = path.join(pasta, nome);
    if (statSync(path.join(raiz, rel)).isDirectory()) saida.push(...arquivos(rel, filtro));
    else if (filtro.test(nome)) saida.push(rel);
  }
  return saida;
}

// 1. manifest.json válido e com o que precisamos
const manifest = JSON.parse(ler('extensao/manifest.json'));
if (manifest.manifest_version !== 3) problemas.push('manifest_version deveria ser 3');

// 2. ID da extensão: derivado da chave pública do manifest
const der = Buffer.from(manifest.key, 'base64');
const hash = createHash('sha256').update(der).digest('hex').slice(0, 32);
const id = [...hash].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
for (const arq of ['ajudante/windows/instalar.ps1', 'ajudante/mac/instalar.command']) {
  if (!ler(arq).includes(id)) problemas.push(`${arq} não usa o ID da extensão ${id}`);
}
ok.push(`ID da extensão: ${id}`);

// 3. Versões iguais em todos os lugares
const versao = manifest.version;
const versoes = {
  'package.json': JSON.parse(ler('package.json')).version,
  'ajudante/windows/maestro-ajudante.ps1': /\$script:Versao = '([^']+)'/.exec(ler('ajudante/windows/maestro-ajudante.ps1'))?.[1],
  'ajudante/mac/maestro-ajudante.js': /var VERSAO = '([^']+)'/.exec(ler('ajudante/mac/maestro-ajudante.js'))?.[1],
};
for (const [arq, v] of Object.entries(versoes)) {
  if (v !== versao) problemas.push(`${arq} está na versão ${v}, o manifest em ${versao}`);
}
ok.push(`versão ${versao} em todos os arquivos`);

// 4. Nome do host nativo igual na extensão e nos instaladores
const nomeHost = /NOME_HOST = '([^']+)'/.exec(ler('extensao/background/ajudante.js'))[1];
for (const arq of ['ajudante/windows/instalar.ps1', 'ajudante/mac/instalar.command', 'ajudante/windows/desinstalar.ps1', 'ajudante/mac/desinstalar.command']) {
  if (!ler(arq).includes(nomeHost)) problemas.push(`${arq} não usa o host ${nomeHost}`);
}

// 5. Traduções: toda chave usada existe nos dois idiomas, e os idiomas têm as mesmas chaves
const locais = {};
for (const loc of readdirSync(path.join(raiz, 'extensao/_locales'))) {
  locais[loc] = JSON.parse(ler(`extensao/_locales/${loc}/messages.json`));
}
const [base, ...outros] = Object.keys(locais);
for (const loc of outros) {
  const a = new Set(Object.keys(locais[base]));
  const b = new Set(Object.keys(locais[loc]));
  for (const k of a) if (!b.has(k)) problemas.push(`chave "${k}" falta em ${loc}`);
  for (const k of b) if (!a.has(k)) problemas.push(`chave "${k}" falta em ${base}`);
}
const usadas = new Set();
for (const arq of arquivos('extensao', /\.(js|html|json)$/)) {
  if (arq.includes('_locales')) continue;
  const texto = ler(arq);
  for (const m of texto.matchAll(/data-i18n(?:-html|-title|-aria|-placeholder)?="([A-Za-z0-9]+)"/g)) usadas.add(m[1]);
  for (const m of texto.matchAll(/\b(?:t|traduzir|getMessage)\('([A-Za-z0-9]+)'/g)) usadas.add(m[1]);
  for (const m of texto.matchAll(/__MSG_([A-Za-z0-9]+)__/g)) usadas.add(m[1]);
  for (const m of texto.matchAll(/'(err[A-Z][A-Za-z]+)'/g)) usadas.add(m[1]);
}
for (const k of usadas) if (!locais[base][k] && k !== "nomeDaChave") problemas.push(`chave de tradução usada mas não definida: ${k}`);
const sobrando = Object.keys(locais[base]).filter((k) => !usadas.has(k));
if (sobrando.length) problemas.push(`chaves de tradução sem uso: ${sobrando.join(', ')}`);
ok.push(`${usadas.size} textos traduzidos em ${Object.keys(locais).join(' e ')}`);

// 6. Arquivos referenciados no manifest existem
const referenciados = [
  ...Object.values(manifest.icons),
  manifest.action.default_popup,
  manifest.background.service_worker,
  manifest.options_ui.page,
  ...manifest.content_scripts.flatMap((c) => c.js),
];
for (const r of referenciados) {
  try {
    statSync(path.join(raiz, 'extensao', r));
  } catch {
    problemas.push(`manifest aponta para um arquivo que não existe: ${r}`);
  }
}

// 7. Scripts do Windows com BOM (o PowerShell 5 lê acentos errado sem ele)
for (const arq of arquivos('ajudante/windows', /\.ps1$/)) {
  const bytes = readFileSync(path.join(raiz, arq));
  if (!(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)) problemas.push(`${arq} precisa ser salvo em UTF-8 com BOM`);
}

if (problemas.length) {
  console.error('✖ Problemas encontrados:');
  for (const p of problemas) console.error('  - ' + p);
  process.exit(1);
}
for (const o of ok) console.log('✔ ' + o);
console.log('✔ tudo certo');
