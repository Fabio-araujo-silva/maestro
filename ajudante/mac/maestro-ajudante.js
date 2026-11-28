#!/usr/bin/osascript -l JavaScript
// Maestro — ajudante para macOS (JavaScript for Automation, já vem com o Mac).
//
// O Chrome abre este programa (Native Messaging) quando a extensão precisa controlar
// um app de música do computador. A conversa é pela entrada/saída padrão: cada
// mensagem é um JSON precedido de 4 bytes com o tamanho (little-endian).
//
// Spotify e Apple Music expõem pausar/tocar e o volume do próprio app por AppleScript.
// Na primeira vez, o macOS pergunta se o Chrome pode controlar o Spotify: é só clicar OK.
//
// Diagnóstico manual:  osascript -l JavaScript maestro-ajudante.js --verificar

ObjC.import('Foundation');
ObjC.import('stdlib');

var VERSAO = '1.0.0';
var PISO = 0.005;
var APPS_CONHECIDOS = [
  { id: 'spotify', nome: 'Spotify', aplicativo: 'Spotify' },
  { id: 'music', nome: 'Apple Music', aplicativo: 'Music' },
];

// ───────────────────────── base64 (para converter bytes ↔ NSData) ─────────────────────────

var ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ParaBytes(texto) {
  var limpo = String(texto).replace(/[^A-Za-z0-9+/]/g, '');
  var bytes = [];
  var buffer = 0;
  var bits = 0;
  for (var i = 0; i < limpo.length; i++) {
    buffer = (buffer << 6) | ALFABETO.indexOf(limpo.charAt(i));
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return bytes;
}

function bytesParaBase64(bytes) {
  var saida = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i];
    var b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    var c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    var trio = (a << 16) | (b << 8) | c;
    saida += ALFABETO.charAt((trio >> 18) & 63) + ALFABETO.charAt((trio >> 12) & 63);
    saida += i + 1 < bytes.length ? ALFABETO.charAt((trio >> 6) & 63) : '=';
    saida += i + 2 < bytes.length ? ALFABETO.charAt(trio & 63) : '=';
  }
  return saida;
}

// ───────────────────────── protocolo do Chrome ─────────────────────────

var entrada = $.NSFileHandle.fileHandleWithStandardInput;
var saida = $.NSFileHandle.fileHandleWithStandardOutput;

function lerExato(n) {
  var dados;
  try {
    dados = entrada.readDataOfLength(n);
  } catch (e) {
    return null; // entrada fechada: o Chrome desconectou
  }
  if (!dados || Number(dados.length) < n) return null;
  return dados;
}

function lerMensagem() {
  var cabecalho = lerExato(4);
  if (!cabecalho) return null;
  var b = base64ParaBytes(cabecalho.base64EncodedStringWithOptions(0).js);
  var tamanho = (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
  if (tamanho <= 0 || tamanho > 1048576) return null;
  var corpo = lerExato(tamanho);
  if (!corpo) return null;
  var texto = $.NSString.alloc.initWithDataEncoding(corpo, $.NSUTF8StringEncoding).js;
  return JSON.parse(texto);
}

function escreverMensagem(obj) {
  var corpo = $(JSON.stringify(obj)).dataUsingEncoding($.NSUTF8StringEncoding);
  var n = Number(corpo.length);
  var cabecalho = $.NSData.alloc.initWithBase64EncodedStringOptions(
    $(bytesParaBase64([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff])),
    0,
  );
  saida.writeData(cabecalho);
  saida.writeData(corpo);
}

function escreverTexto(texto) {
  saida.writeData($(texto + '\n').dataUsingEncoding($.NSUTF8StringEncoding));
}

// ───────────────────────── arquivos (backup do volume e registro) ─────────────────────────

var PASTA = $.NSHomeDirectory().js + '/Library/Application Support/Maestro';
var BACKUP = PASTA + '/volume-backup.json';
var REGISTRO = PASTA + '/ajudante.log';
var arquivos = $.NSFileManager.defaultManager;

function garantirPasta() {
  arquivos.createDirectoryAtPathWithIntermediateDirectoriesAttributesError($(PASTA), true, $(), null);
}

function escreverArquivo(caminho, texto) {
  garantirPasta();
  $(texto).writeToFileAtomicallyEncodingError($(caminho), true, $.NSUTF8StringEncoding, null);
}

function lerArquivo(caminho) {
  if (!arquivos.fileExistsAtPath($(caminho))) return null;
  var conteudo = $.NSString.stringWithContentsOfFileEncodingError($(caminho), $.NSUTF8StringEncoding, null);
  var texto = ObjC.unwrap(conteudo);
  return typeof texto === 'string' ? texto : null;
}

function apagarArquivo(caminho) {
  if (arquivos.fileExistsAtPath($(caminho))) arquivos.removeItemAtPathError($(caminho), null);
}

function registrar(texto) {
  try {
    var anterior = lerArquivo(REGISTRO) || '';
    if (anterior.length > 200000) anterior = anterior.slice(-100000);
    escreverArquivo(REGISTRO, anterior + new Date().toISOString() + ' ' + texto + '\n');
  } catch (e) {
    /* registro é opcional */
  }
}

// ───────────────────────── apps de música ─────────────────────────

function infoDoApp(id) {
  for (var i = 0; i < APPS_CONHECIDOS.length; i++) if (APPS_CONHECIDOS[i].id === id) return APPS_CONHECIDOS[i];
  return null;
}

function estaRodando(nomeAplicativo) {
  try {
    return Application(nomeAplicativo).running();
  } catch (e) {
    return false; // app não instalado
  }
}

function erroDeAutomacao(e) {
  var numero = e && (e.errorNumber || e.number);
  return numero === -1743 || /not authorized|não autorizado|-1743/i.test(String(e && e.message));
}

// Abre o app só se ele já estiver aberto (consultar um app fechado faria o Mac abri-lo).
function abrirApp(id) {
  var info = infoDoApp(id);
  if (!info) return { erro: 'app-desconhecido' };
  if (!estaRodando(info.aplicativo)) return { info: info, rodando: false };
  return { info: info, rodando: true, app: Application(info.aplicativo) };
}

function estadoDoPlayer(app) {
  return String(app.playerState()); // 'playing' | 'paused' | 'stopped' | ...
}

function faixaAtual(app) {
  try {
    var faixa = app.currentTrack;
    return { titulo: String(faixa.name() || ''), artista: String(faixa.artist() || '') };
  } catch (e) {
    return { titulo: '', artista: '' };
  }
}

function lerVolume(app) {
  return Number(app.soundVolume());
}

function definirVolume(app, valor) {
  var v = Math.max(0, Math.min(100, Math.round(valor)));
  app.soundVolume = v;
  // O Spotify às vezes grava 1 a menos do que foi pedido; corrigimos.
  try {
    var lido = Number(app.soundVolume());
    if (lido === v - 1) app.soundVolume = v + 1;
  } catch (e) {
    /* ok */
  }
}

function curva(de, para, t) {
  if (t >= 1) return para;
  var e = t * t * (3 - 2 * t);
  var a = Math.max(de, PISO);
  var b = Math.max(para, PISO);
  return a * Math.pow(b / a, e);
}

// Rampa de volume (0–100) com a mesma curva usada nas abas do navegador.
function rampa(app, de, para, ms) {
  if (!(ms > 0)) {
    definirVolume(app, para);
    return;
  }
  var inicio = Date.now();
  for (;;) {
    var t = Math.min(1, (Date.now() - inicio) / ms);
    app.soundVolume = Math.round(curva(de / 100, para / 100, t) * 100);
    if (t >= 1) break;
    delay(0.02);
  }
  definirVolume(app, para);
}

function esperarEstado(app, condicao, limiteMs) {
  var fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (condicao(estadoDoPlayer(app))) return true;
    delay(0.03);
  }
  return condicao(estadoDoPlayer(app));
}

// ───────────────────────── backup do volume ─────────────────────────

function salvarBackup(id, volume) {
  escreverArquivo(BACKUP, JSON.stringify({ app: id, volume: volume, quando: new Date().toISOString() }));
}

function lerBackup() {
  var texto = lerArquivo(BACKUP);
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch (e) {
    return null;
  }
}

function restaurarBackup() {
  var b = lerBackup();
  if (!b) return;
  try {
    var r = abrirApp(b.app);
    if (r.rodando) {
      definirVolume(r.app, b.volume);
      registrar('volume restaurado do backup: ' + b.app + ' → ' + b.volume);
    }
  } catch (e) {
    registrar('falha ao restaurar backup: ' + e);
  }
  apagarArquivo(BACKUP);
}

// ───────────────────────── comandos ─────────────────────────

var abaixado = null; // { app, volume } enquanto o volume está abaixado

function listarApps() {
  var lista = [];
  for (var i = 0; i < APPS_CONHECIDOS.length; i++) {
    var info = APPS_CONHECIDOS[i];
    if (!estaRodando(info.aplicativo)) continue;
    var tocando = false;
    try {
      tocando = estadoDoPlayer(Application(info.aplicativo)) === 'playing';
    } catch (e) {
      /* sem permissão ainda: aparece como não tocando */
    }
    lista.push({ id: info.id, nome: info.nome, tocando: tocando });
  }
  return lista;
}

function cmdStatus(id) {
  var r = abrirApp(id);
  if (r.erro) return { ok: false, erro: r.erro };
  if (!r.rodando) return { ok: true, rodando: false, tocando: false, titulo: '', artista: '', nome: r.info.nome };
  var faixa = faixaAtual(r.app);
  return {
    ok: true,
    rodando: true,
    tocando: estadoDoPlayer(r.app) === 'playing',
    nome: r.info.nome,
    titulo: faixa.titulo,
    artista: faixa.artista,
  };
}

function cmdPausar(id, fadeMs) {
  var r = abrirApp(id);
  if (r.erro) return { ok: false, erro: r.erro };
  if (!r.rodando) return { ok: false, erro: 'app-nao-encontrado' };
  var app = r.app;
  if (estadoDoPlayer(app) !== 'playing') return { ok: true, tocava: false };
  var original = abaixado && abaixado.app === id ? abaixado.volume : lerVolume(app);
  abaixado = null;
  if (fadeMs > 0) {
    salvarBackup(id, original);
    rampa(app, lerVolume(app), 0, fadeMs);
  }
  app.pause();
  var parou = esperarEstado(
    app,
    function (s) {
      return s !== 'playing';
    },
    1500,
  );
  delay(0.15); // deixa o app esvaziar o buffer de áudio antes de devolver o volume
  definirVolume(app, original);
  apagarArquivo(BACKUP);
  return parou ? { ok: true, tocava: true } : { ok: false, erro: 'app-recusou' };
}

function cmdTocar(id, fadeMs, voltarSegundos) {
  var r = abrirApp(id);
  if (r.erro) return { ok: false, erro: r.erro };
  if (!r.rodando) return { ok: false, erro: 'app-nao-encontrado' };
  var app = r.app;
  if (estadoDoPlayer(app) === 'playing') return { ok: true, jaTocava: true };
  var original = lerVolume(app);
  if (fadeMs > 0) {
    salvarBackup(id, original);
    app.soundVolume = 0;
  }
  if (voltarSegundos > 0) {
    try {
      app.playerPosition = Math.max(0, Number(app.playerPosition()) - voltarSegundos);
    } catch (e) {
      /* nem todo app permite */
    }
  }
  app.play();
  var comecou = esperarEstado(
    app,
    function (s) {
      return s === 'playing';
    },
    2500,
  );
  if (fadeMs > 0 && comecou) rampa(app, 0, original, fadeMs);
  else definirVolume(app, original);
  apagarArquivo(BACKUP);
  return comecou ? { ok: true } : { ok: false, erro: 'app-recusou' };
}

function cmdAbaixar(id, fadeMs, nivel) {
  var r = abrirApp(id);
  if (r.erro) return { ok: false, erro: r.erro };
  if (!r.rodando) return { ok: false, erro: 'app-nao-encontrado' };
  var app = r.app;
  if (estadoDoPlayer(app) !== 'playing') return { ok: true, tocava: false };
  var original = abaixado ? abaixado.volume : lerVolume(app);
  abaixado = { app: id, volume: original };
  salvarBackup(id, original);
  rampa(app, lerVolume(app), original * nivel, fadeMs);
  return { ok: true, tocava: true };
}

function cmdRestaurar(id, fadeMs) {
  var estado = abaixado;
  if (!estado) {
    var b = lerBackup();
    if (b) estado = { app: b.app, volume: b.volume };
  }
  if (!estado) return { ok: true, nada: true };
  var r = abrirApp(estado.app);
  if (r.rodando) rampa(r.app, lerVolume(r.app), estado.volume, fadeMs);
  abaixado = null;
  apagarArquivo(BACKUP);
  return { ok: true };
}

function numero(msg, nome, padrao) {
  var v = Number(msg[nome]);
  return isFinite(v) ? v : padrao;
}

function tratar(msg) {
  var app = typeof msg.app === 'string' && msg.app ? msg.app : 'spotify';
  var fade = numero(msg, 'fadeMs', 0);
  switch (msg.op) {
    case 'ola':
      return { ok: true, versao: VERSAO, sistema: 'macos', apps: listarApps() };
    case 'listar':
      return { ok: true, apps: listarApps() };
    case 'status':
      return cmdStatus(app);
    case 'pausar':
      return cmdPausar(app, fade);
    case 'tocar':
      return cmdTocar(app, fade, numero(msg, 'voltarSegundos', 0));
    case 'abaixar':
      return cmdAbaixar(app, fade, numero(msg, 'nivel', 0.2));
    case 'restaurar':
      return cmdRestaurar(app, fade);
    case 'diagnostico':
      return { ok: true, versao: VERSAO, sistema: 'macos', apps: listarApps(), backup: lerBackup() !== null };
    default:
      return { ok: false, erro: 'comando-desconhecido' };
  }
}

function responder(msg) {
  var resposta;
  try {
    resposta = tratar(msg);
  } catch (e) {
    registrar('erro em ' + msg.op + ': ' + e);
    resposta = erroDeAutomacao(e)
      ? { ok: false, erro: 'automacao-negada' }
      : { ok: false, erro: 'falha-interna', detalhe: String(e && e.message ? e.message : e) };
  }
  resposta.id = msg.id;
  return resposta;
}

// ───────────────────────── início ─────────────────────────

// eslint-disable-next-line no-unused-vars
function run(argv) {
  var args = argv || [];
  restaurarBackup();
  if (args.indexOf('--verificar') !== -1) {
    escreverTexto(JSON.stringify({ ok: true, versao: VERSAO, sistema: 'macos', apps: listarApps() }));
    $.exit(0);
  }
  registrar('ajudante iniciou (v' + VERSAO + ')');
  for (;;) {
    var msg = lerMensagem();
    if (!msg) break;
    escreverMensagem(responder(msg));
  }
  restaurarBackup();
  registrar('ajudante encerrou');
  // Sai direto: assim o osascript não imprime nada depois (o Chrome só pode receber mensagens).
  $.exit(0);
}
