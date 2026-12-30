import { clamp, lerp } from '../math/vec3';
import type { RomClip } from './romSound';
import type { ShipSound, SoundState } from './shipSound';

/**
 * La nave tal como suena en el original, con las grabaciones del cartucho de quien juega. Sus fórmulas de tono y volumen están en fzerox,
 * audio/rom/external.c: el motor es una sola grabación que sube con la velocidad, y por encima va una sola cosa a la vez, la que más importe.
 */

/** Sonidos continuos, por su número en el cartucho (sfx.h, NA_LEVEL_SE_*). `hold` es el de mantener L o R; `side`, el de ir derrapando. */
export const HELD = { rival: 1, engine: 2, wrongWay: 3, pit: 4, mud: 5, side: 6, flight: 8, brake: 9, hold: 10, ice: 11 } as const;
type HeldName = keyof typeof HELD;
/** De estos suena uno a la vez: el último que haya empezado, y al acabar, el de antes (external.c, Audio_LevelSEStart). Van en el orden en que el original los mira en cada paso. */
const LAYERS = ['flight', 'mud', 'brake', 'hold', 'side', 'ice', 'wrongWay'] as const;
type LayerName = (typeof LAYERS)[number];

export interface OriginalSet { readonly held: ReadonlyMap<number, RomClip>; readonly shots: ReadonlyMap<number, RomClip> }

/** Lo que lleva este juego respecto al volumen del cartucho, para quedar igual de alto que los efectos nuestros. */
const LEVEL = 1;
/** Los sueltos van al 83 % (Audio_PlayerTriggerSEStart). */
const SHOT = 0.83;
const KMH = 21.6;
/** Hasta dónde se oye el rival más cercano. */
const RIVAL_REACH = 820;
/** Lo que el tono del motor sigue subiendo mientras acelera, y bajando mientras pierde velocidad, por segundo. */
const STRAIN = 0.004 * 60, STRAIN_MOST = 0.35, STRAIN_LEAST = -0.5, STRAIN_FROM = 27;
const GLIDE = 0.03;
/** Lo que tarda en apagarse una capa al parar: lo justo para que no chasquee. */
const HUSH = 0.012;

/** Lo que hace falta saber además de lo de siempre. */
export interface OriginalState {
  readonly braking: boolean;
  readonly wrongWay: boolean;
  readonly airborne: boolean;
  /** Lleva pulsado L o R, uno solo, y no está atacando. */
  readonly holding: boolean;
  /** Velocidad de lado, en unidades por paso. */
  readonly lateral: number;
  /** El rival más cercano: a qué distancia va, a qué velocidad y por qué lado. */
  readonly rival: { readonly distance: number; readonly kmh: number; readonly pan: number } | null;
}
export const QUIET: OriginalState = { braking: false, wrongWay: false, airborne: false, holding: false, lateral: 0, rival: null };

/** Va derrapando: de lado, a más de 8 unidades por paso sobre la pista y sin hielo (racer.c, RACER_SE_FLAGS_200). */
const sliding = (s: SoundState, more: OriginalState): boolean => Math.abs(more.lateral) > 8 && !more.airborne && s.ground !== 'ice';

/** Tono y volumen de lo que suena por encima del motor (cuándo, en racer.c; cómo, en external.c, func_800B8DAC), o nada si no toca. @param speed unidades por paso */
export function layerOf(name: LayerName, s: SoundState, more: OriginalState, speed: number): { readonly volume: number; readonly rate: number } | null {
  const side = Math.abs(more.lateral), rolling = clamp(speed / 45 + 0.5, 0, 1) * (speed < 0.1 ? 0 : 1);
  switch (name) {
    case 'wrongWay': return more.wrongWay ? { volume: 1, rate: 1 } : null;
    case 'flight': return more.airborne ? { volume: 0.8, rate: clamp(speed / 30 - 0.8, 0.3, 2.5) } : null;
    case 'mud': return s.ground === 'mud' ? { volume: rolling, rate: 1 } : null;
    case 'ice': return s.ground === 'ice' ? { volume: rolling, rate: 1 } : null;
    case 'brake': return more.braking ? { volume: 0.85, rate: clamp(speed / 20, 0.1, 8) } : null;
    case 'hold': return more.holding ? { volume: 1, rate: 1 } : null;
    case 'side': return sliding(s, more) ? { volume: Math.min(1, side / 15), rate: clamp(side / 80 + 1, 0.3, 1.3) } : null;
  }
}

/** Pasos que sigue sonando la recarga al salir de la zona: lo que tarda en irse la envoltura (racer.c, pitForceFieldSize). */
const PIT_LINGER = 10 / 60;

interface Voice { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly pan: StereoPannerNode }

export class OriginalShip {
  /** Los dos motores, que no callan: solo bajan el volumen. */
  private readonly voices = new Map<'engine' | 'rival', Voice>();
  /** Lo que está pasando, por orden de llegada: suena lo último. */
  private readonly going: LayerName[] = [];
  private top: { readonly name: LayerName; readonly voice: Voice | null } | null = null;
  private pit: Voice | null = null;
  private pitLeft = 0;
  /** El último de cada uno: si vuelve a pasar, no se amontonan. */
  private readonly last = new Map<number, GainNode>();
  private strain = 0;
  private lastSpeed = 0;
  private closing = 0;
  private lastDistance = NaN;

  /** @param ship la mezcla de la nave: de ella salen los mandos de volumen y el eco de los túneles */
  constructor(private readonly context: BaseAudioContext, private readonly ship: Pick<ShipSound, 'engineBus' | 'effectsBus'>, private readonly set: OriginalSet) {
    for (const name of ['engine', 'rival'] as const) {
      const voice = this.voice(name, ship.engineBus);
      if (voice) this.voices.set(name, voice);
    }
  }

  /** Empieza desde el principio: varios traen una entrada distinta de lo que luego se repite, como la recarga. */
  private voice(name: HeldName, bus: AudioNode): Voice | null {
    const clip = this.set.held.get(HELD[name]);
    if (!clip) return null;
    const { buffer, loop } = clip, source = this.context.createBufferSource(), gain = this.context.createGain(), pan = this.context.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    if (loop) [source.loopStart, source.loopEnd] = loop;
    gain.gain.value = 0;
    source.connect(gain).connect(pan).connect(bus);
    source.start();
    return { source, gain, pan };
  }

  private hush(voice: Voice | null, at: number): void {
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(0, at, HUSH);
    voice.source.stop(at + HUSH * 8);
  }

  /** @param at instante del contexto; @param dt segundos desde la vez anterior */
  update(s: SoundState, more: OriginalState, at: number, dt: number): void {
    const speed = s.kmh / KMH, on = s.silent ? 0 : 1;
    this.strain = s.throttle && speed > STRAIN_FROM && !sliding(s, more) ? clamp(this.strain + (speed < this.lastSpeed ? -STRAIN : STRAIN) * dt, STRAIN_LEAST, STRAIN_MOST) : 0;
    this.lastSpeed = speed;
    // external.c, func_800B899C.
    this.tune(this.voices.get('engine'), at, on * Math.min(1, 1.4 * s.lit) * (s.throttle || more.holding ? 1 : 0.75), Math.max(0.1, (speed + 0.01) / 21 + 0.25 + this.strain), 0);
    this.layer(s, more, speed, at);
    // La recarga va aparte, para que nada la tape: suena siempre que se pasa por la zona, también con la barra llena (racer.c, RACER_SE_FLAGS_PIT).
    this.pitLeft = !on ? 0 : s.onPit ? PIT_LINGER : this.pitLeft - dt;
    if (this.pitLeft > 0) {
      this.pit ??= this.voice('pit', this.ship.effectsBus);
      this.tune(this.pit, at, 1, null, 0);
    } else if (this.pit) {
      this.hush(this.pit, at);
      this.pit = null;
    }
    this.follow(on ? more.rival : null, at, dt);
  }

  /** Lo que va por encima del motor. */
  private layer(s: SoundState, more: OriginalState, speed: number, at: number): void {
    const { going } = this;
    for (const name of LAYERS) {
      const place = going.indexOf(name), on = !s.silent && layerOf(name, s, more, speed) !== null;
      if (on && place < 0) going.push(name);
      else if (!on && place >= 0) going.splice(place, 1);
    }
    const name = going[going.length - 1];
    if (name !== this.top?.name) {
      this.hush(this.top?.voice ?? null, at);
      this.top = name ? { name, voice: this.voice(name, this.ship.effectsBus) } : null;
    }
    const now = name && layerOf(name, s, more, speed);
    if (now) this.tune(this.top?.voice, at, now.volume, now.rate, 0);
  }

  /** El motor del rival más cercano: sube de tono si se acerca y baja si se aleja (Audio_UpdateEnemyEngine). */
  private follow(rival: OriginalState['rival'], at: number, dt: number): void {
    if (!rival || rival.distance > RIVAL_REACH) {
      this.lastDistance = NaN;
      this.tune(this.voices.get('rival'), at, 0, null, 0);
      return;
    }
    const step = this.lastDistance - rival.distance;
    // Si el más cercano ha pasado a ser otro, la distancia da un salto.
    const closing = Math.abs(step) < 60 ? clamp(step / (dt * 60) / 30, -0.4, 0.4) : 0;
    this.closing = lerp(this.closing, closing, Math.min(1, dt * 10));
    this.lastDistance = rival.distance;
    this.tune(this.voices.get('rival'), at, clamp(1 - rival.distance / 1000, 0.001, 0.9), Math.max(0.1, (rival.kmh / KMH + 0.01) / 21 + 0.5 + this.closing), rival.pan);
  }

  private tune(voice: Voice | null | undefined, at: number, volume: number, rate: number | null, pan: number): void {
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(volume * LEVEL, at, GLIDE);
    if (rate === null) return;
    voice.source.playbackRate.setTargetAtTime(rate, at, GLIDE);
    voice.pan.pan.setTargetAtTime(pan, at, GLIDE);
  }

  /** @param presence de 0 a 1: lo fuerte que es o lo cerca que pasa */
  play(number: number, at: number, presence: number, pan: number): void {
    const clip = this.set.shots.get(number);
    if (!clip) return;
    this.last.get(number)?.gain.setTargetAtTime(0, at, 0.01);
    const source = this.context.createBufferSource(), gain = this.context.createGain(), panner = this.context.createStereoPanner();
    source.buffer = clip.buffer;
    gain.gain.value = clamp(presence, 0, 1) * SHOT * LEVEL;
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(this.ship.effectsBus);
    source.start(at);
    this.last.set(number, gain);
  }

  /** Deja de sonar para siempre. */
  close(): void {
    for (const voice of [...this.voices.values(), this.top?.voice, this.pit]) {
      voice?.source.stop();
      voice?.pan.disconnect();
    }
    this.voices.clear();
    this.going.length = 0;
    this.top = this.pit = null;
  }
}
