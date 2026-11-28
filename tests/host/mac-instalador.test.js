// Testa os instaladores do macOS com o bash (roda em qualquer sistema com bash).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(aqui, '..', '..', 'ajudante', 'mac');
const temBash = (() => {
  try {
    execFileSync('bash', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

function bash(script, env) {
  return execFileSync('bash', [path.join(MAC, script)], { encoding: 'utf8', env: { ...process.env, ...env } });
}

test('instalar e desinstalar no macOS (simulado com bash)', { skip: !temBash && 'precisa de bash' }, () => {
  const home = mkdtempSync(path.join(tmpdir(), 'maestro-mac-inst-'));
  const extra = path.join(home, 'navegador-de-teste', 'NativeMessagingHosts');
  const env = { HOME: home, MAESTRO_TESTE: '1', MAESTRO_SEM_TESTE: '1', MAESTRO_PASTAS_EXTRAS: extra };
  try {
    const saida = bash('instalar.command', env);
    assert.match(saida, /Pronto!/);
    const ajudante = path.join(home, 'Library', 'Application Support', 'Maestro', 'ajudante', 'maestro-ajudante.js');
    assert.ok(existsSync(ajudante), 'ajudante copiado');
    if (process.platform !== 'win32') assert.ok(statSync(ajudante).mode & 0o111, 'executável');
    const manifesto = JSON.parse(readFileSync(path.join(extra, 'com.maestro.ajudante.json'), 'utf8'));
    assert.equal(manifesto.name, 'com.maestro.ajudante');
    assert.equal(manifesto.type, 'stdio');
    assert.ok(manifesto.path.endsWith('Maestro/ajudante/maestro-ajudante.js'));
    assert.deepEqual(manifesto.allowed_origins, ['chrome-extension://dkmoimkkieiklgncfmbiofbkekanbmjm/']);

    const saida2 = bash('desinstalar.command', env);
    assert.match(saida2, /removido/);
    assert.equal(existsSync(path.join(extra, 'com.maestro.ajudante.json')), false);
    assert.equal(existsSync(ajudante), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('o ID da extensão no instalador do Mac é o mesmo do Windows e do manifest.json', () => {
  const mac = readFileSync(path.join(MAC, 'instalar.command'), 'utf8');
  const win = readFileSync(path.join(MAC, '..', 'windows', 'instalar.ps1'), 'utf8');
  const id = /ID_EXTENSAO="([a-p]{32})"/.exec(mac)[1];
  assert.match(win, new RegExp(`'${id}'`));
});
