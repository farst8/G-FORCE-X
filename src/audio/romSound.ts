import type { Answer, Ask } from '../original/sound/soundBox';
import { SoundBox } from '../original/sound/soundBox';
import SoundWorker from '../original/sound/soundWorker?worker&inline';
import type { Rendered, Shelf } from '../original/sound/score';
import type { Chunk } from '../original/sound/soundRom';
import { SOUND_FILES, pack, runScript } from '../pack/pack';

/**
 * La música, las voces y los efectos del cartucho de quien juega, listos para sonar. El juego no trae nada de esto: sin su cartucho, aquí no hay nada.
 * Se abre en otro hilo y cada sonido se saca la primera vez que hace falta.
 */
export interface RomClip {
  readonly buffer: AudioBuffer;
  /** Tramo que se repite, en segundos, o nada si suena una vez. */
  readonly loop: readonly [start: number, end: number] | null;
}

/** El tema de las opciones es el único que va en el trozo de los efectos (original/sound/soundRom.ts). */
const OPTIONS_TUNE = 15;
const chunksOf = (shelf: Shelf, number: number): readonly Chunk[] => (shelf === 'tune' && number !== OPTIONS_TUNE ? ['sounds', 'music'] : ['sounds']);
/** Un tema ocupa unos diez megas ya descomprimido: se guardan los últimos. */
const TUNES_KEPT = 3;
/** Lo que se espera a que arranque el otro hilo. */
const PATIENCE_MS = 4000;

/** Quien abre el cartucho: otro hilo, o este mismo si el navegador no deja. */
export interface Opener {
  add(chunk: Chunk, data: ArrayBuffer | string): Promise<boolean>;
  render(shelf: Shelf, number: number): Promise<Rendered | null>;
}

function hire(): Promise<Opener> {
  const here = (): Opener => {
    const box = new SoundBox();
    return { add: (chunk, data) => Promise.resolve(box.add(chunk, data)), render: (shelf, number) => Promise.resolve(box.render(shelf, number)) };
  };
  return new Promise((done) => {
    let worker: Worker;
    try { worker = new SoundWorker(); } catch { done(here()); return; }
    const waiting = new Map<number, (answer: Answer) => void>();
    let last = 0;
    const ask = (question: (id: number) => Ask): Promise<Answer> => new Promise((answered) => {
      waiting.set(++last, answered);
      worker.postMessage(question(last));
    });
    const giveUp = (): void => { worker.terminate(); done(here()); }, timer = setTimeout(giveUp, PATIENCE_MS);
    worker.onerror = () => { clearTimeout(timer); giveUp(); };
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.id === 0) {
        clearTimeout(timer);
        done({
          add: async (chunk, data) => { const answer = await ask((id) => ({ id, chunk, data })); return 'added' in answer && answer.added; },
          render: async (shelf, number) => { const answer = await ask((id) => ({ id, shelf, number })); return 'sound' in answer ? answer.sound : null; },
        });
        return;
      }
      waiting.get(data.id)?.(data);
      waiting.delete(data.id);
    };
  });
}

/** Lo guardado en el navegador o, en el disco, lo que dejó `jugar-con-nvidia.sh` en la carpeta del pack. */
async function fetchChunk(chunk: Chunk): Promise<ArrayBuffer | string | null> {
  const { place, file, box } = SOUND_FILES[chunk], kept = pack.kept(place);
  if (kept) return kept.arrayBuffer();
  if (!pack.folder) return null;
  const text = await runScript(pack.url(file) as string, box);
  return typeof text === 'string' ? text : null;
}

export class RomSound {
  private active = false;
  private opener: Promise<Opener> | null = null;
  private readonly chunks = new Map<Chunk, Promise<boolean>>();
  private readonly known = new Map<Chunk, boolean>();
  /** Lo sacado: nulo si no está en el cartucho, y sin definir mientras se saca. */
  private readonly clips = new Map<string, RomClip | null | undefined>();

  constructor(private readonly fetch: (chunk: Chunk) => Promise<ArrayBuffer | string | null> = fetchChunk, private readonly start: () => Promise<Opener> = hire) {}

  /** Empieza a leerlo. Si no hay nada que leer, no pasa nada. Se puede llamar otra vez al cambiar de cartucho. */
  open(): void {
    this.close();
    this.active = true;
    void this.load('sounds');
  }

  close(): void {
    this.active = false;
    this.opener = null;
    for (const map of [this.chunks, this.known, this.clips]) map.clear();
  }

  /** Están los efectos y las voces. */
  get ready(): boolean { return this.known.get('sounds') === true; }

  /** Se sabe que ese sonido no se va a poder sacar. */
  lacks(shelf: Shelf, number: number): boolean {
    return !this.active || chunksOf(shelf, number).some((chunk) => this.known.get(chunk) === false) || this.clips.get(`${shelf} ${number}`) === null;
  }

  /** @returns el sonido, si ya está listo; si no, lo va sacando: hay que volver a preguntar */
  get(shelf: Shelf, number: number): RomClip | null {
    const key = `${shelf} ${number}`, clip = this.clips.get(key);
    if (clip || !this.active) return clip ?? null;
    if (!this.clips.has(key)) {
      this.clips.set(key, undefined);
      void this.extract(shelf, number, key);
    }
    return null;
  }

  private async extract(shelf: Shelf, number: number, key: string): Promise<void> {
    const { clips } = this, opener = this.opener, there = await Promise.all(chunksOf(shelf, number).map((chunk) => this.load(chunk)));
    let clip: RomClip | null = null;
    try {
      const sound = there.every(Boolean) ? await (await opener)?.render(shelf, number) : null;
      if (sound) {
        const { samples, rate, loop } = sound, buffer = new AudioBuffer({ numberOfChannels: 1, length: samples.length, sampleRate: rate });
        buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        clip = { buffer, loop: loop && [loop[0] / rate, loop[1] / rate] };
      }
    } catch (error) { console.warn(`The cartridge sound ${key} could not be read:`, error); }
    // Mientras tanto puede haber cambiado de cartucho.
    if (this.opener !== opener || !clips.has(key)) return;
    clips.set(key, clip);
    if (shelf !== 'tune') return;
    const tunes = [...clips].filter(([name, one]) => name.startsWith('tune') && one);
    for (const [name] of tunes.slice(0, Math.max(0, tunes.length - TUNES_KEPT))) clips.delete(name);
  }

  private load(chunk: Chunk): Promise<boolean> {
    const known = this.chunks.get(chunk);
    if (known) return known;
    const opener = this.opener ??= this.start(), loading = (async (): Promise<boolean> => {
      let there = false;
      try {
        const data = await this.fetch(chunk);
        there = data !== null && await (await opener).add(chunk, data);
        if (data !== null && !there) console.warn(`The cartridge ${chunk} could not be used`);
      } catch (error) { console.warn(`The cartridge ${chunk} could not be read:`, error); }
      if (this.opener === opener) this.known.set(chunk, there);
      return there;
    })();
    this.chunks.set(chunk, loading);
    return loading;
  }
}

/** El de este juego. */
export const romSound = new RomSound();
