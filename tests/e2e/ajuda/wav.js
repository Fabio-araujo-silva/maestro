// Gera arquivos WAV (PCM 16 bits, mono) com um tom senoidal, para as páginas de teste.

export function gerarWav({ segundos = 30, frequencia = 440, amplitude = 0.2, taxa = 22050 } = {}) {
  const amostras = Math.round(segundos * taxa);
  const buf = Buffer.alloc(44 + amostras * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + amostras * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(taxa, 24);
  buf.writeUInt32LE(taxa * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(amostras * 2, 40);
  for (let i = 0; i < amostras; i++) {
    const v = Math.sin((2 * Math.PI * frequencia * i) / taxa) * amplitude;
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}
