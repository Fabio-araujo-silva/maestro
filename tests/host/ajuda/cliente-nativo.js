// Conversa com o ajudante do mesmo jeito que o Chrome: abre o programa e troca
// mensagens JSON com 4 bytes de tamanho na frente (Native Messaging).
import { spawn, execFileSync } from 'node:child_process';

export function abrirAjudante(comando, argumentos = []) {
  const proc = spawn(comando, argumentos, {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsVerbatimArguments: true,
  });
  let buffer = Buffer.alloc(0);
  let erros = '';
  const pendentes = new Map();
  let seq = 0;
  let saiu = false;
  const saida = new Promise((ok) =>
    proc.on('exit', (codigo) => {
      saiu = true;
      for (const [, p] of pendentes) p.falhar(new Error(`ajudante saiu (código ${codigo}) — stderr: ${erros}`));
      pendentes.clear();
      ok(codigo);
    }),
  );

  proc.stderr.on('data', (d) => {
    erros += d.toString();
  });
  proc.stdout.on('data', (d) => {
    buffer = Buffer.concat([buffer, d]);
    while (buffer.length >= 4) {
      const n = buffer.readUInt32LE(0);
      if (buffer.length < 4 + n) break;
      const texto = buffer.subarray(4, 4 + n).toString('utf8');
      buffer = buffer.subarray(4 + n);
      const msg = JSON.parse(texto);
      const p = pendentes.get(msg.id);
      if (p) {
        pendentes.delete(msg.id);
        p.ok(msg);
      }
    }
  });

  return {
    proc,
    get erros() {
      return erros;
    },
    get saiu() {
      return saiu;
    },
    saida,
    pedir(op, args = {}, limiteMs = 20000) {
      const id = ++seq;
      return new Promise((ok, falhar) => {
        const timer = setTimeout(() => {
          pendentes.delete(id);
          falhar(new Error(`sem resposta para '${op}' — stderr: ${erros}`));
        }, limiteMs);
        pendentes.set(id, {
          ok: (m) => {
            clearTimeout(timer);
            ok(m);
          },
          falhar: (e) => {
            clearTimeout(timer);
            falhar(e);
          },
        });
        this.escreverBruto(Buffer.from(JSON.stringify({ ...args, id, op }), 'utf8'));
      });
    },
    escreverBruto(corpo, tamanho = corpo.length) {
      const cabecalho = Buffer.alloc(4);
      cabecalho.writeUInt32LE(tamanho);
      proc.stdin.write(Buffer.concat([cabecalho, corpo]));
    },
    async fechar() {
      proc.stdin.end();
      return Promise.race([saida, new Promise((r) => setTimeout(r, 8000))]);
    },
    /** Mata o processo e todos os filhos (como uma queda de energia do ajudante). */
    matar() {
      try {
        execFileSync('taskkill', ['/T', '/F', '/PID', String(proc.pid)], { stdio: 'ignore' });
      } catch {
        /* já morreu */
      }
    },
  };
}
