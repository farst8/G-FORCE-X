import type { Recording } from './soundRom';

const FRAME = 9, SAMPLES = 16, HALF = 8;

/** Descomprime una grabación del cartucho: cada muestra se deduce de las dos anteriores, y solo va guardado lo que se desvía (VADPCM, de Nintendo 64). */
export function decode({ frames, book, length }: Recording): Float32Array {
  const out = new Float32Array(length), residue = new Int32Array(HALF), block = new Int32Array(HALF);
  const predictors = book.length / 16;
  let older = 0, old = 0;
  for (let at = 0, n = 0; n < length; at += FRAME) {
    const head = frames[at], scale = head >> 4, row = Math.min(head & 15, predictors - 1) * 16;
    for (let half = 0; half < SAMPLES / HALF; half++) {
      for (let i = 0; i < HALF; i++) {
        const byte = frames[at + 1 + half * 4 + (i >> 1)], nibble = i & 1 ? byte & 15 : byte >> 4;
        residue[i] = ((nibble << 28) >> 28) << scale;
      }
      for (let i = 0; i < HALF; i++) {
        let sum = book[row + i] * older + book[row + HALF + i] * old + residue[i] * 2048;
        for (let k = 0; k < i; k++) sum += book[row + HALF + i - 1 - k] * residue[k];
        block[i] = Math.max(-32768, Math.min(32767, Math.floor(sum / 2048)));
      }
      older = block[HALF - 2];
      old = block[HALF - 1];
      for (let i = 0; i < HALF && n < length; i++) out[n++] = block[i] / 32768;
    }
  }
  return out;
}
