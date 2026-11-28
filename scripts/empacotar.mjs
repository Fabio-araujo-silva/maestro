// Gera dist/Maestro.zip: o pacote que as pessoas baixam na página de Releases.
//
//   Maestro/
//     LEIA-ME.txt
//     extensao/            ← é esta pasta que se carrega no Chrome
//     ajudante/windows/    ← instalar.cmd (dois cliques)
//     ajudante/mac/        ← instalar.command
//
// O zip é montado aqui mesmo (sem dependências) para garantir que os arquivos
// do Mac saiam com permissão de execução, o que o "Enviar para > Pasta compactada"
// do Windows não faz.
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const versao = JSON.parse(readFileSync(path.join(raiz, 'extensao', 'manifest.json'), 'utf8')).version;

const EXECUTAVEIS = new Set(['ajudante/mac/instalar.command', 'ajudante/mac/desinstalar.command', 'ajudante/mac/maestro-ajudante.js']);
const IGNORAR = [/\.DS_Store$/, /Thumbs\.db$/, /^extensao\/icones\/icone\.svg$/];

function listar(pasta) {
  const saida = [];
  for (const nome of readdirSync(path.join(raiz, pasta)).sort()) {
    const rel = `${pasta}/${nome}`;
    if (statSync(path.join(raiz, rel)).isDirectory()) saida.push(...listar(rel));
    else if (!IGNORAR.some((r) => r.test(rel))) saida.push(rel);
  }
  return saida;
}

const LEIA_ME = `Maestro ${versao} — sua música dá a vez
==========================================

1) INSTALAR A EXTENSÃO (Chrome, Edge, Brave…)
   - Abra chrome://extensions na barra de endereço
   - Ligue o "Modo do desenvolvedor" (canto superior direito)
   - Clique em "Carregar sem compactação" e escolha a pasta "extensao"
     que está aqui dentro (a pasta, não um arquivo)

2) SÓ PARA QUEM USA O SPOTIFY DO COMPUTADOR (opcional)
   Windows: abra "ajudante" > "windows" e dê dois cliques em instalar.cmd
   macOS:   no Terminal, digite "bash " e arraste ajudante/mac/instalar.command

3) USAR
   Clique no ícone do Maestro e diga qual é a sua música.
   Pronto: quando outro áudio tocar, ela pausa; quando parar, ela volta.

IMPORTANTE: não apague esta pasta depois de instalar — o Chrome usa os
arquivos dela. Guarde-a num lugar fixo (por exemplo, Documentos).

Guia ilustrado e ajuda: https://github.com/Fabio-araujo-silva/maestro
`;

// ───────────── escritor de zip mínimo (deflate, permissões Unix) ─────────────

function dataDos(d) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const dia = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, dia };
}

function montarZip(entradas) {
  const locais = [];
  const centrais = [];
  let deslocamento = 0;
  const { hora, dia } = dataDos(new Date());
  for (const { nome, dados, modo } of entradas) {
    const nomeBuf = Buffer.from(nome, 'utf8');
    const comprimido = deflateRawSync(dados, { level: 9 });
    const crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(dia, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locais.push(local, nomeBuf, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // feito em "Unix": permissões valem no Mac/Linux
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(hora, 12);
    central.writeUInt16LE(dia, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28);
    central.writeUInt32LE(((0o100000 | modo) << 16) >>> 0, 38); // atributos externos: arquivo + modo
    central.writeUInt32LE(deslocamento, 42);
    centrais.push(central, nomeBuf);
    deslocamento += local.length + nomeBuf.length + comprimido.length;
  }
  const tamanhoCentral = centrais.reduce((s, b) => s + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8);
  fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(tamanhoCentral, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, ...centrais, fim]);
}

// ───────────── montagem ─────────────

const entradas = [{ nome: 'Maestro/LEIA-ME.txt', dados: Buffer.from(LEIA_ME.replace(/\n/g, '\r\n'), 'utf8'), modo: 0o644 }];
for (const rel of [...listar('extensao'), ...listar('ajudante')]) {
  entradas.push({
    nome: `Maestro/${rel}`,
    dados: readFileSync(path.join(raiz, rel)),
    modo: EXECUTAVEIS.has(rel) ? 0o755 : 0o644,
  });
}

mkdirSync(path.join(raiz, 'dist'), { recursive: true });
const zip = montarZip(entradas);
const destino = path.join(raiz, 'dist', 'Maestro.zip');
writeFileSync(destino, zip);
console.log(`dist/Maestro.zip — ${entradas.length} arquivos, ${(zip.length / 1024).toFixed(0)} KB (v${versao})`);
