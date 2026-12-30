import { STEPS_PER_SECOND } from '../physics/constants';
import { COURSE_COUNT } from './cartridge';

/**
 * Los fantasmas de los desarrolladores (staff ghosts): una carrera de tres vueltas en cada una de las 24 pistas. Van en el cartucho uno detrás de
 * otro y en el orden de las pistas, justo antes de ellas (fzerox, staff_ghost_records.yaml).
 */
export interface StaffRun {
  /** Lo que tardó y cada vuelta, en pasos. */
  readonly steps: number;
  readonly laps: readonly number[];
  /** Con qué nave, por el orden de los pilotos (fzx_game.h, Character). */
  readonly pilot: number;
  /** Lo que se movió cada dos pasos desde la parrilla: x, y, z seguidos. La primera muestra es de antes de la salida. */
  readonly moves: Int16Array;
}

/** La ficha y lo que mide la grabación, y dónde va cada cosa (fzx_save.h, GhostRecord y GhostReplayInfo). */
const HEAD_BYTES = 0x60, AT = { kind: 0x2, checksum: 0x4, time: 0xc, pilot: 0x20, laps: 0x44, end: 0x50, size: 0x54 } as const;
const STAFF = 2, LAPS = 3, PILOTS = 30, MOST_BYTES = 16200, ALIGNED = 16;
/** Antes de un número que no cabe en un byte (fzx_save.h, REPLAY_DATA_LARGE_FLAG). */
const LARGE = -0x80;
/** La grabación empieza con la cuenta en 255 y se corre desde 39; se apunta un paso sí y otro no (racer.c, Racer_Update). */
export const LEAD = 255 - 39;
export const STRIDE = 2;
/** Lo que puede haber entre el final que dice la ficha y el de lo grabado, en pasos. */
const SLACK = 6;

const toSteps = (ms: number): number => (ms * STEPS_PER_SECOND) / 1000;

/** Una carrera que empieza en ese byte, y dónde empieza la siguiente; nada si no es como debe. */
export function readRun(bytes: Uint8Array, at: number): { readonly run: StaffRun; readonly next: number } | null {
  if (at + HEAD_BYTES > bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, bytes.length - at), size = view.getUint32(AT.size), end = view.getInt32(AT.end), pilot = view.getUint8(AT.pilot);
  if (view.getUint16(AT.kind) !== STAFF || pilot >= PILOTS || size === 0 || size > MOST_BYTES || end > size || HEAD_BYTES + size > view.byteLength) return null;
  const moves: number[] = [];
  let finish = 0;
  for (let o = HEAD_BYTES; o < HEAD_BYTES + size;) {
    const small = view.getInt8(o);
    if (small === LARGE && o + 3 > view.byteLength) return null;
    moves.push(small === LARGE ? view.getInt16(o + 1) : small);
    o += small === LARGE ? 3 : 1;
    if (o <= HEAD_BYTES + end) finish = moves.length;
  }
  const time = toSteps(view.getInt32(AT.time)), laps = Array.from({ length: LAPS }, (_, i) => toSteps(view.getInt32(AT.laps + i * 4)));
  // Que la grabación acabe cuando dice la ficha es lo que asegura que se ha leído bien.
  if (moves.length % 3 !== 0 || Math.abs((finish / 3) * STRIDE - LEAD - time) > SLACK || Math.abs(laps.reduce((sum, lap) => sum + lap, 0) - time) > 1) return null;
  return { run: { steps: time, laps, pilot, moves: Int16Array.from(moves) }, next: Math.ceil((at + HEAD_BYTES + size) / ALIGNED) * ALIGNED };
}

/** Los 24, en el orden del cartucho, o nada si alguno no es como debe. */
export function readGhosts(bytes: Uint8Array): StaffRun[] | null {
  const runs: StaffRun[] = [];
  for (let at = 0; runs.length < COURSE_COUNT;) {
    const read = readRun(bytes, at);
    if (!read) return null;
    runs.push(read.run);
    at = read.next;
  }
  return runs;
}
