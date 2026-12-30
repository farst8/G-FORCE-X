import { clamp } from '../math/vec3';
import type { RomClip, RomSound } from './romSound';

/** Lo que tarda en subir o callarse, para que no chasquee. */
const FADE = 0.012;

/** Un tema del cartucho. Lo repite la propia tarjeta de sonido por donde dice el original, muestra a muestra. */
export class RomTune {
  private context: AudioContext | null = null;
  private playing: { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly since: number } | null = null;
  private clip: RomClip | null = null;
  /** Lo que lleva sonando, cuando está parado. */
  private place = 0;

  /**
   * @param number el suyo en la lista del cartucho; @param level lo que se sube: en el cartucho los temas están grabados más bajo, y cada uno a su aire
   * @param limit segundos tras los que se da por acabado aunque se repita
   */
  constructor(private readonly rom: RomSound, private readonly number: number, private readonly level: number, private readonly limit = Infinity) {}

  connect(context: AudioContext): void { this.context = context; }

  get missing(): boolean { return this.rom.lacks('tune', this.number); }
  get heard(): number { return this.playing && this.context ? this.place + this.context.currentTime - this.playing.since : this.place; }
  get done(): boolean { return this.heard >= Math.min(this.limit, this.clip && !this.clip.loop ? this.clip.buffer.duration : Infinity); }

  /** Lo va sacando, para que esté cuando haga falta. */
  prepare(): void { if (!this.clip) this.rom.get('tune', this.number); }

  rewind(): void {
    this.pause();
    this.place = 0;
  }

  pause(): void {
    const { playing, context } = this;
    // Sin sonar no se queda con él: ocupa mucho.
    if (!playing || !context) return;
    this.place = this.heard;
    this.playing = this.clip = null;
    playing.gain.gain.setTargetAtTime(0, context.currentTime, FADE / 3);
    playing.source.stop(context.currentTime + FADE * 2);
  }

  /** Una llamada por fotograma. */
  update(volume: number): void {
    const { context } = this, clip = this.clip ?? this.rom.get('tune', this.number);
    if (!clip || context?.state !== 'running') return;
    this.clip = clip;
    if (this.done) return;
    this.playing ??= this.start(context, clip);
    this.playing.gain.gain.setTargetAtTime(clamp(volume, 0, 1) * this.level, context.currentTime, FADE);
  }

  private start(context: AudioContext, { buffer, loop }: RomClip): NonNullable<RomTune['playing']> {
    const source = context.createBufferSource(), gain = context.createGain(), { place } = this;
    source.buffer = buffer;
    if (loop) [source.loop, source.loopStart, source.loopEnd] = [true, ...loop];
    gain.gain.value = 0;
    source.connect(gain).connect(context.destination);
    source.onended = () => gain.disconnect();
    source.start(0, loop && place > loop[1] ? loop[0] + ((place - loop[0]) % (loop[1] - loop[0])) : place);
    return { source, gain, since: context.currentTime };
  }
}
