import { clamp } from '../math/vec3';
import type { LoopTheme } from './loopPlayer';
import { LoopPlayer } from './loopPlayer';

/**
 * Un tema cuyo bucle no se nota. Dos reproductores del navegador, que es lo que usa LoopPlayer, no llegan a coincidir al milisegundo y en el
 * relevo se oye un salto. Aquí el tema se pone entero en memoria y lo repite la propia tarjeta de sonido, muestra a muestra.
 * Mientras no está preparado, o si no se puede leer, suena el de siempre.
 */
export interface Seam {
  /** Por dónde se vuelve atrás, en segundos: donde las dos vueltas más se parecen. */
  readonly end: number;
  /** Lo que se funde una vuelta con la otra justo antes. */
  readonly blend: number;
}

/** Lo que tarda en subir o callarse, para que no chasquee. */
const FADE = 0.012;

/** Dónde se está al cabo de un rato, contando las vueltas. Todo en segundos. */
export const placeAfter = (from: number, passed: number, end: number, period: number): number => {
  const at = from + passed;
  return at < end ? at : end - period + ((at - end) % period);
};

/**
 * Prepara un canal para repetirse: recorta lo que sobra y, justo antes del final, lo funde con lo que suena antes del punto de vuelta. Así la
 * última muestra lleva a la primera como si nunca se hubiera cortado.
 * @param end muestra en la que se vuelve atrás; @param period cuántas se vuelve; @param blend cuántas dura el fundido
 */
export function sewn(samples: Float32Array, end: number, period: number, blend: number): Float32Array {
  const out = samples.slice(0, end);
  for (let i = 0; i < blend; i++) {
    const at = end - blend + i, k = (i + 1) / blend;
    out[at] = samples[at] * (1 - k) + samples[at - period] * k;
  }
  return out;
}

/** La velocidad de la tarjeta de sonido. Leer el tema a la misma evita convertirlo mientras suena. */
async function nativeRate(): Promise<number> {
  const probe = new AudioContext(), { sampleRate } = probe;
  await probe.close();
  return sampleRate;
}

export class SeamlessLoop {
  private readonly plain: LoopPlayer;
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private playing: { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly since: number } | null = null;
  /** Por dónde va, cuando no está sonando. */
  private place: number;

  /** @param read de dónde sale el archivo entero, si se puede leer */
  constructor(private readonly theme: LoopTheme, private readonly seam: Seam, url: string | null, read: () => Promise<ArrayBuffer | null>) {
    this.plain = new LoopPlayer(theme, url);
    this.place = theme.from;
    this.prepare(read).catch((error: unknown) => console.warn('This tune will repeat the plain way:', error));
  }

  /** La salida de sonido, en cuanto el navegador la permite. */
  connect(context: AudioContext): void { this.context = context; }

  get missing(): boolean { return this.plain.missing; }
  get heard(): number { return this.playing ? this.now - this.theme.from : this.plain.heard; }

  private get now(): number {
    const { playing, context } = this;
    return playing && context ? placeAfter(this.place, context.currentTime - playing.since, this.seam.end, this.theme.period) : this.place;
  }

  private async prepare(read: () => Promise<ArrayBuffer | null>): Promise<void> {
    const bytes = await read();
    if (!bytes) return;
    // Este contexto no suena: solo lee, y el navegador no pide permiso para eso.
    const rate = await nativeRate(), whole = await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes), { end, blend } = this.seam;
    const last = Math.round(end * rate);
    if (whole.length < last) return;
    const kept = new AudioBuffer({ numberOfChannels: whole.numberOfChannels, length: last, sampleRate: rate });
    for (let c = 0; c < whole.numberOfChannels; c++) kept.copyToChannel(sewn(whole.getChannelData(c), last, Math.round(this.theme.period * rate), Math.round(blend * rate)) as Float32Array<ArrayBuffer>, c);
    this.buffer = kept;
  }

  rewind(): void {
    this.pause();
    this.place = this.theme.from;
    this.plain.rewind();
  }

  pause(): void {
    if (this.plain.heard > 0) this.place = placeAfter(this.theme.from, this.plain.heard, this.seam.end, this.theme.period);
    this.plain.pause();
    const { playing, context } = this;
    if (!playing || !context) return;
    this.place = this.now;
    this.playing = null;
    playing.gain.gain.setTargetAtTime(0, context.currentTime, FADE / 3);
    playing.source.stop(context.currentTime + FADE * 2);
  }

  /** Una llamada por fotograma. */
  update(volume: number): void {
    const { context, buffer } = this;
    if (!buffer || context?.state !== 'running') {
      if (!this.playing) this.plain.update(volume);
      return;
    }
    if (!this.playing) {
      // Si ya se oía el otro, al pararlo queda apuntado por dónde iba.
      this.pause();
      this.start(context, buffer);
    }
    this.playing?.gain.gain.setTargetAtTime(clamp(volume, 0, 1), context.currentTime, FADE);
  }

  private start(context: AudioContext, buffer: AudioBuffer): void {
    const source = context.createBufferSource(), gain = context.createGain(), { end } = this.seam;
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = Math.round((end - this.theme.period) * buffer.sampleRate) / buffer.sampleRate;
    source.loopEnd = buffer.duration;
    gain.gain.value = 0;
    source.connect(gain).connect(context.destination);
    source.onended = () => gain.disconnect();
    source.start(0, this.place);
    this.playing = { source, gain, since: context.currentTime };
  }
}
