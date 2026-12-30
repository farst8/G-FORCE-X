import { decode } from './adpcm';
import type { SoundRom } from './soundRom';

/**
 * Toca los sonidos del cartucho siguiendo su guion: qué grabación, a qué tono, cuánto dura y cómo se apaga. Es la parte del intérprete del original
 * (fzerox, audio/rom/lib/seqplayer.c y effects.c) que usan estos sonidos, y en vez de sonar al momento los deja calculados.
 */
export interface Rendered {
  readonly samples: Float32Array;
  readonly rate: number;
  /** Tramo que se repite, en muestras, si el sonido es continuo. */
  readonly loop: readonly [start: number, end: number] | null;
}

/** Las tres listas del guion: música, por su número (sfx.h, BGM_*); efectos sueltos y voces (NA_SE_*), y sonidos continuos (NA_LEVEL_SE_*). */
const LISTS = { tune: 0x5e, shot: 0x22c, held: 0x826 } as const;
export type Shelf = keyof typeof LISTS;

/** Frecuencia de salida del original, a la que se refiere la afinación de cada grabación. */
const NATIVE = 32_000;
/** A la que se dejan calculados los que llevan melodía o se apagan. */
const RATE = 44_100;
/** Pasos del guion por segundo: 120 pulsos por minuto de 48 pasos (audio_seq, «dd 78»). */
const TICKS = 96;
/** Los tramos de una envolvente se miden en cuartos de sesentavo de segundo (effects.c, Audio_AdsrUpdate). */
const ENVELOPE_UNIT = 1 / 240;
/** Tres actualizaciones por fotograma. */
const UPDATES = 180;
/** Do central, en semitonos (note_data.c, gPitchFrequencies). */
const MIDDLE_C = 0x27;
/** Una vuelta entera del deslizamiento de tono: 32512 / 127, por lo que dura la nota (seqplayer.c, PORTAMENTO_IS_SPECIAL). */
const SLIDE = 32_512 / 127;
/** Lo más largo que se calcula, y lo que se funde una vuelta con la otra en los que se repiten. */
const LONGEST = 12, BLEND = 0.006;
/** Notas así de largas no acaban: son la propia grabación, que se repite. */
const ENDLESS = 0x7d00;

const ratio = (semitone: number): number => 2 ** ((semitone < 0x75 ? semitone : semitone - 0x80) / 12 - MIDDLE_C / 12);

interface Note {
  readonly instrument: number;
  /** Cuándo empieza, cuándo se suelta y cuándo acaba su turno, en segundos. */
  readonly at: number;
  readonly release: number;
  readonly end: number;
  /** Tono al empezar y al acabar, y lo que tarda en ir de uno a otro. */
  readonly from: number;
  readonly to: number;
  readonly slide: number;
  readonly volume: number;
  readonly pan: number;
  /** Sigue sonando la misma grabación que en la anterior, sin volver a empezar. */
  readonly tied: boolean;
  /** Tramos de la envolvente: lo que duran, en segundos, y hasta dónde llegan. Vacía si suena siempre igual. */
  readonly envelope: ReadonlyArray<readonly [seconds: number, level: number]>;
  /** Lo que tarda en apagarse al soltarla, en segundos. */
  readonly fade: number;
}

interface Part { readonly notes: readonly Note[]; /** A dónde vuelve al acabar, en segundos, si no se calla. */ readonly back: number | null; readonly end: number }

class Reader {
  constructor(readonly bytes: Uint8Array, public at: number) {}
  u8(): number { return this.bytes[this.at++] ?? 0xff; }
  u16(): number { return (this.u8() << 8) | this.u8(); }
  /** Un número corto ocupa un byte, y uno largo, dos (AudioSeq_ScriptReadCompressedU16). */
  short(): number { const first = this.u8(); return first & 0x80 ? ((first & 0x7f) << 8) | this.u8() : first; }
}

/** Lo que tarda en apagarse una nota con cada índice (heap.c, AudioHeap_InitAdsrDecayTable). */
const fadeOf = (index: number): number => {
  const slow = index >= 251 ? [0.75, 0.66, 0.5, 0.33, 0.25][index - 251] : index >= 128 ? 251 - index : index >= 16 ? 60 + (128 - index) * 4 : 480 + (15 - index) * 60;
  return index === 0 ? 0 : (slow * 3) / UPDATES;
};

function readEnvelope(bytes: Uint8Array, at: number): Array<readonly [number, number]> {
  const reader = new Reader(bytes, at), points: Array<readonly [number, number]> = [];
  while (points.length < 16) {
    const time = reader.u16(), level = reader.u16();
    if (time === 0 || time >= 0x8000) break;
    points.push([time * ENVELOPE_UNIT, (level / 32_767) ** 2]);
  }
  return points;
}

/** Lee lo que toca una voz del guion (AudioSeq_SeqLayerProcessScriptStep2 a 4). */
function readPart(bytes: Uint8Array, start: number, channelInstrument: number): Part | null {
  const reader = new Reader(bytes, start), notes: Note[] = [], seen = new Map<number, number>();
  let instrument = channelInstrument, pan = 0x40, tied = false, slide: { mode: number; target: number; time: number } | null = null;
  let envelope: Note['envelope'] = [], fade = fadeOf(250), time = 0, last = 0, before = -1;
  for (let guard = 0; guard < 400; guard++) {
    seen.set(reader.at, time);
    const code = reader.u8();
    if (code === 0xff) return { notes, back: null, end: time };
    if (code === 0xfb) {
      const back = seen.get(reader.u16());
      return back === undefined ? null : { notes, back, end: time };
    }
    if (code === 0xc0) { time += reader.short() / TICKS; before = -1; continue; }
    if (code >= 0xc0) {
      if (code === 0xc4 || code === 0xc5) { tied = code === 0xc4; before = -1; }
      else if (code === 0xc6) instrument = reader.u8();
      else if (code === 0xc7) {
        const mode = reader.u8(), target = reader.u8();
        slide = { mode, target, time: mode & 0x80 ? reader.u8() : reader.short() };
      }
      else if (code === 0xc8) slide = null;
      else if (code === 0xca) pan = reader.u8();
      else if (code === 0xcb) { envelope = readEnvelope(bytes, reader.u16()); fade = fadeOf(reader.u8()); }
      else if (code === 0xcf) fade = fadeOf(reader.u8());
      else return null;
      continue;
    }
    const delay = (code & 0xc0) === 0x80 ? last : reader.short(), velocity = reader.u8(), gate = (code & 0xc0) === 0x40 ? 0 : reader.u8();
    last = delay;
    // Tras la fanfarria y la derrota va, en el mismo guion, el tema de los resultados: aquí se toca aparte.
    if (delay >= ENDLESS && notes.length > 0) return { notes, back: null, end: time };
    const semitone = code & 0x3f, own = ratio(semitone), other = slide ? ratio(slide.target) : own, length = delay / TICKS;
    // Modos impares: del tono apuntado al de la nota. Pares, al revés. El 1 y el 2 valen para una sola nota.
    const mode = slide ? slide.mode & 0x7f : 0, inward = mode % 2 === 1;
    notes.push({
      instrument, at: time, end: time + length, release: time + (delay - ((gate * delay) >> 8)) / TICKS, from: inward ? other : own, to: inward ? own : other,
      slide: slide ? (slide.mode & 0x80 ? (length * slide.time) / SLIDE : slide.time / UPDATES) : 0,
      volume: (velocity / 127) ** 2, pan: (pan - 64) / 64, tied: tied && before === instrument, envelope, fade,
    });
    if (mode === 1 || mode === 2) slide = null;
    before = tied ? instrument : -1;
    time += length;
    if (delay >= ENDLESS) return { notes, back: 0, end: time };
  }
  return null;
}

/** Las voces de un sonido, que empiezan a la vez (AudioSeq_SequenceChannelProcessScript). */
function readSound(bytes: Uint8Array, shelf: Shelf, id: number): readonly Part[] | null {
  const table = new Reader(bytes, LISTS[shelf] + id * 2), channel = new Reader(bytes, table.u16()), parts: Part[] = [];
  let instrument = -1;
  for (;;) {
    const code = channel.u8();
    if (code === 0xff) return parts;
    if (code === 0xc1) instrument = channel.u8();
    // Prioridad y lado por el que suena: lo decide quien lo toca.
    else if (code === 0xe9 || code === 0xdd) channel.u8();
    else if (code === 0xf4) {
      const jump = (channel.u8() << 24) >> 24;
      channel.at += jump;
    }
    else if (code >= 0x88 && code < 0x90) {
      const part = readPart(bytes, channel.u16(), instrument);
      if (!part) return null;
      // Algunas solo están para callar lo que sonara antes.
      if (part.notes.length > 0) parts.push(part);
    } else if (code < 0x90 || code >= 0x98) return null;
  }
}

/** Curva que pasa por las cuatro muestras de alrededor: tocar una grabación a otro tono así ensucia menos que en línea recta. */
function between(a: number, b: number, c: number, d: number, x: number): number {
  return b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
}

export class Jukebox {
  private readonly decoded = new Map<number, Float32Array>();

  constructor(private readonly rom: SoundRom) {}

  /** @returns el sonido con ese número, o nada si no está en lo que se ha cargado */
  render(shelf: Shelf, id: number): Rendered | null {
    const parts = readSound(this.rom.score, shelf, id);
    if (!parts || parts.length === 0) return null;
    const [part] = parts, [note] = part.notes;
    // Una sola nota sin adornos es la grabación tal cual: así no se toca ni una muestra y se repite donde ella dice.
    if (parts.length === 1 && part.notes.length === 1 && note.from === note.to) {
      const recording = this.rom.recording(note.instrument), whole = this.samples(note.instrument);
      if (!recording || !whole) return null;
      const rate = NATIVE * recording.tuning * note.from, stays = note.envelope.length === 0 || part.back !== null;
      if (stays && (part.back !== null || note.end * rate >= recording.length)) {
        const samples = note.volume === 1 ? whole : whole.map((v) => v * note.volume);
        return { samples, rate, loop: recording.loopStart === null || part.back === null ? null : [recording.loopStart, recording.length] };
      }
    }
    return this.mix(parts);
  }

  /** Suelta lo descomprimido, que ocupa mucho y no se vuelve a pedir enseguida. */
  rest(): void { this.decoded.clear(); }

  private samples(instrument: number): Float32Array | null {
    const known = this.decoded.get(instrument);
    if (known) return known;
    const recording = this.rom.recording(instrument);
    if (!recording) return null;
    const samples = decode(recording);
    this.decoded.set(instrument, samples);
    return samples;
  }

  private mix(parts: readonly Part[]): Rendered | null {
    const [lead] = parts, turn = lead.back === null ? null : lead.end - lead.back;
    const seconds = Math.min(LONGEST, Math.max(...parts.map((part) => part.end + Math.max(0, ...part.notes.map(({ fade }) => fade)))) + (turn ?? 0) * 2);
    const out = new Float32Array(Math.ceil(seconds * RATE));
    for (const part of parts) {
      // Los que se repiten se tocan dos vueltas de más: la segunda ya no tiene nada del arranque.
      const span = part.back === null ? 0 : part.end - part.back, again = part.notes.filter(({ at }) => at >= (part.back ?? 0));
      const shifted = (by: number): Note[] => again.map((one) => ({ ...one, at: one.at + by, end: one.end + by, release: one.release + by }));
      const notes = part.back === null ? part.notes : [...part.notes, ...shifted(span), ...shifted(span * 2)];
      if (!this.play(notes, out)) return null;
    }
    if (turn === null) return { samples: trimmed(out), rate: RATE, loop: null };
    // Se cose el final de una vuelta con lo que suena justo antes de su principio.
    const end = Math.round((lead.end + turn) * RATE), start = end - Math.round(turn * RATE), blend = Math.min(start, Math.round(BLEND * RATE)), samples = out.slice(0, end);
    for (let i = 0; i < blend; i++) {
      const k = (i + 1) / blend, at = end - blend + i;
      samples[at] = out[at] * (1 - k) + out[start - blend + i] * k;
    }
    return { samples, rate: RATE, loop: [start, end] };
  }

  /** Suma unas notas a lo que ya hay. */
  private play(notes: readonly Note[], out: Float32Array): boolean {
    let place = 0;
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i], next = notes[i + 1], recording = this.rom.recording(note.instrument), source = this.samples(note.instrument);
      if (!recording || !source) return false;
      const { envelope, fade, slide, from, to, volume, release } = note;
      if (!note.tied) place = 0;
      const first = Math.round(note.at * RATE), held = next?.tied, last = Math.min(out.length, held ? Math.round(next.at * RATE) : Math.ceil((release + fade) * RATE));
      const base = (NATIVE * recording.tuning) / RATE, turn = recording.loopStart === null ? 0 : recording.length - recording.loopStart, at = (k: number): number => source[turn > 0 && k >= source.length ? k - turn : k] ?? 0;
      let step = 0, passed = 0, before = 0;
      for (let n = first; n < last; n++) {
        const t = n / RATE - note.at, tone = slide > 0 ? Math.min(1, t / slide) : 1;
        // El tono se desliza en octavas, repartido según lo que separa los dos (effects.c, Audio_GetPortamentoFreqScale).
        const pitch = from === to ? to : from * (1 + (to / from - 1) * (2 ** tone - 1));
        while (step < envelope.length && t > passed + envelope[step][0]) { passed += envelope[step][0]; before = envelope[step++][1]; }
        const level = envelope.length === 0 ? 1 : step < envelope.length ? before + (envelope[step][1] - before) * ((t - passed) / envelope[step][0]) : before;
        const dying = held || t < release - note.at ? 1 : fade > 0 ? Math.max(0, 1 - (t - (release - note.at)) / fade) : 0;
        if (turn > 0) while (place >= source.length) place -= turn;
        else if (place >= source.length) break;
        const k = Math.floor(place);
        out[n] += between(k > 0 ? at(k - 1) : 0, at(k), at(k + 1), at(k + 2), place - k) * volume * level * dying;
        place += base * pitch;
      }
    }
    return true;
  }
}

/** Sin el silencio del final. */
function trimmed(samples: Float32Array): Float32Array {
  let end = samples.length;
  while (end > 1 && Math.abs(samples[end - 1]) < 1e-4) end--;
  return samples.subarray(0, end);
}
