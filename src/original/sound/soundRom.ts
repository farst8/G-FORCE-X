import type { Order, Source } from '../cartridge';
import { HEADER_BYTES, editionOf, identify, straighten } from '../cartridge';

/**
 * El sonido del cartucho de quien juega: su música, sus voces y sus efectos. El juego no trae nada de esto; sale siempre de su archivo.
 *
 * En el cartucho van seguidos el índice de los sonidos (fzerox, audio_bank), el guion que dice cómo se toca cada uno (audio_seq) y tres bancos de
 * grabaciones (src/audio/rom/audio_tables.c). La música son grabaciones largas, no notas. Se leen en dos trozos, porque casi todo lo que ocupan es
 * música, y quien ya la tiene en su pack no la necesita:
 * - `sounds`: índice, guion, efectos y voces, con el tema de las opciones, que va entre medias. 1,2 MB.
 * - `music`: los demás temas. 9,5 MB.
 */
export type Chunk = 'sounds' | 'music';
export const CHUNKS: readonly Chunk[] = ['sounds', 'music'];

/** Dónde empieza el índice en cada edición, por la letra de su código (fzerox, yamls/…/assets.yaml, audio_bank). Lo demás va detrás y mide igual en todas. */
const EDITIONS: Readonly<Record<string, number>> = { E: 0x524d60, P: 0x537990, J: 0x51f890 };

/** Lo que mide cada parte, y dónde cae contando desde el índice. */
const SCORE_AT = 0x2d90, SAMPLES_AT = 0x39d0, EFFECTS_BYTES = 0x2aa90, TUNES_AT = SAMPLES_AT + EFFECTS_BYTES, TUNES_BYTES = 0xa048d0;
/** Hasta aquí, el banco de la música es solo música; detrás van las voces y los efectos que no cupieron en el suyo. */
const TUNES_ONLY = 0x90bc60;
interface Range { readonly at: number; readonly length: number }
const RANGES: Readonly<Record<Chunk, readonly Range[]>> = {
  sounds: [{ at: 0, length: TUNES_AT }, { at: TUNES_AT + TUNES_ONLY, length: TUNES_BYTES - TUNES_ONLY }],
  music: [{ at: TUNES_AT, length: TUNES_ONLY }],
};
export const chunkBytes = (chunk: Chunk): number => HEADER_BYTES + RANGES[chunk].reduce((sum, { length }) => sum + length, 0);

/** Saca un trozo del cartucho, con la cabecera delante y los bytes tal como estén: así es también lo que prepara `jugar-con-nvidia.sh`. */
export async function cutChunk(file: Source, chunk: Chunk): Promise<Blob | null> {
  const header = await file.slice(0, HEADER_BYTES).arrayBuffer(), found = identify(new Uint8Array(header));
  if ('problem' in found) return null;
  const start = EDITIONS[editionOf(header, found.order)];
  const cut = new Blob([header, ...await Promise.all(RANGES[chunk].map(({ at, length }) => file.slice(start + at, start + at + length).arrayBuffer()))]);
  return cut.size === chunkBytes(chunk) ? cut : null;
}

/** Una grabación del cartucho, sin descomprimir. */
export interface Recording {
  /** Bloques de 9 bytes, 16 muestras cada uno. */
  readonly frames: Uint8Array;
  /** Coeficientes con los que cada bloque se deduce del anterior: por predictor, dos filas de ocho. */
  readonly book: Int16Array;
  readonly length: number;
  /** Muestra en la que vuelve a empezar al llegar al final, o nada si suena una sola vez. */
  readonly loopStart: number | null;
  /** Velocidad a la que se toca en el do central, respecto a los 32 000 Hz del original. */
  readonly tuning: number;
}

/** Lo leído de los trozos que haya. */
export class SoundRom {
  private readonly held: Array<Range & { readonly bytes: Uint8Array }> = [];

  /** @returns falso si el trozo no es del cartucho, o está estropeado */
  add(chunk: Chunk, raw: Uint8Array): boolean {
    const found = identify(raw.subarray(0, HEADER_BYTES));
    if ('problem' in found || raw.length !== chunkBytes(chunk)) return false;
    const order: Order = found.order, before = this.held.length;
    let from = HEADER_BYTES;
    for (const { at, length } of RANGES[chunk]) {
      this.held.push({ at, length, bytes: straighten(raw.subarray(from, from + length), order) });
      from += length;
    }
    if (chunk === 'sounds' && !this.sane) {
      this.held.length = before;
      return false;
    }
    return true;
  }

  /** El índice empieza donde debe y el guion también. */
  private get sane(): boolean { return this.word(4) === FIRST && this.score[0] === 0xdb; }

  /** El guion de los sonidos. */
  get score(): Uint8Array { return this.take(SCORE_AT, SAMPLES_AT - SCORE_AT) ?? new Uint8Array(1); }

  /** @returns la grabación de un instrumento, o nada si no lo hay o su trozo no está cargado */
  recording(instrument: number): Recording | null {
    // audio.h, Instrument, TunedSample y Sample; el banco lo dice el campo «medium».
    if (instrument < 0 || instrument >= INSTRUMENTS) return null;
    const entry = this.word(4 + 4 * instrument), about = this.word(entry + 16);
    if (!entry || !about) return null;
    const kind = this.word(about), address = this.word(about + 4), loop = this.word(about + 8), book = this.word(about + 12);
    const length = this.word(loop + 4), rows = this.word(book) * this.word(book + 4) * 8;
    const frames = this.take(((kind >>> 26) & 3 ? TUNES_AT : SAMPLES_AT) + address, Math.ceil(length / 16) * 9), view = this.view(book + 8, rows * 2), tuning = this.view(entry + 20, 4);
    if (!frames || !view || !tuning) return null;
    return { frames, book: Int16Array.from({ length: rows }, (_, i) => view.getInt16(i * 2)), length, loopStart: this.word(loop + 8) ? this.word(loop) : null, tuning: tuning.getFloat32(0) };
  }

  private word(at: number): number { return this.view(at, 4)?.getUint32(0) ?? 0; }

  private view(at: number, length: number): DataView | null {
    const bytes = this.take(at, length);
    return bytes && new DataView(bytes.buffer, bytes.byteOffset, length);
  }

  private take(at: number, length: number): Uint8Array | null {
    const range = this.held.find((one) => at >= one.at && at + length <= one.at + one.length);
    return range ? range.bytes.subarray(at - range.at, at - range.at + length) : null;
  }
}
/** Instrumentos del índice, y dónde está el primero. */
const INSTRUMENTS = 71, FIRST = 0x2400;
