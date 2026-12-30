import { clamp } from '../math/vec3';
import { pack, runScript } from '../pack/pack';
import type { LoopTheme } from './loopPlayer';
import { LoopPlayer, Persistence, begin, load, seek, setLoudness } from './loopPlayer';
import type { RomSound } from './romSound';
import { romSound } from './romSound';
import { RomTune } from './romTune';
import type { Seam } from './seamlessLoop';
import { SeamlessLoop } from './seamlessLoop';

/**
 * Música y voces que el jugador tiene en su equipo, en la carpeta `Audio` de su pack (pack/pack).
 * Se leen como archivos sueltos: no se incluyen en el juego. Lo que falte se toma del cartucho, si está cargado (romSound); y si tampoco, se juega sin ello.
 * Van fuera del grafo de WebAudio porque el navegador silencia ahí los archivos abiertos desde el disco.
 */
const fileUrl = (folder: string, name: string): string | null => pack.url(`Audio/${folder}/${name}.mp3`);

const VOICES = {
  three: '03. Three',
  two: '04. Two',
  one: '05. One',
  go: '06. GO',
  finalLap: '07. Final lap',
  newRecord: '08. Way to go! New record!',
  boost: '09. You got boost power!',
  lost: '11. Too bad! You lost your machine',
  record: '12. Record lap',
  watchBack: '13. Watch your back',
  lead: "14. Right on! You're right out in front",
  wrongWay: "15. You're going the wrong way!",
  finish: '16. Finish!',
  again: '10. See you again',
  /** No viene con el juego original: es el sitio para un grito propio, y suena en vez del sintetizado. */
  fall: 'Caida',
  first: '17. Alright! First place!',
  firstAgain: '18. Yeah! First place!',
} as const;
export type VoiceName = keyof typeof VOICES;
/** Los nombres de sus archivos, sin el final. */
export const VOICE_FILES: readonly string[] = Object.values(VOICES);

/** Las mismas en el cartucho: su número en la lista de sonidos (fzerox, sfx.h, NA_SE_*) y lo que se suben o bajan para oírse como las grabaciones. */
const ROM_VOICES: Readonly<Partial<Record<VoiceName, readonly [number: number, level: number]>>> = {
  three: [47, 1.46], two: [9, 1.46], one: [10, 1.46], go: [11, 0.9], finalLap: [18, 0.73], newRecord: [42, 0.73], boost: [17, 0.73], again: [43, 0.8], lost: [44, 0.7],
  record: [56, 0.73], watchBack: [58, 0.7], lead: [59, 0.73], wrongWay: [60, 0.73], finish: [61, 0.75], first: [51, 0.73], firstAgain: [67, 0.75],
};

/** Temas de carrera. */
const RACES = {
  muteCity: { file: '08. Mute City', from: 0.3, loopEnd: 140, period: 92.5015 },
  deathRace: { file: '06. Death Race', from: 0.3, loopEnd: 97, period: 61.0565 },
  bigBlue: { file: '05. Big Blue', from: 0.35, loopEnd: 190, period: 121.0661 },
  redCanyon: { file: '10. Red Canyon and Space Plant', from: 0.317, loopEnd: 138, period: 87.5239 },
  portTown: { file: '09. Port Town', from: 0.33, loopEnd: 96, period: 51.8646 },
  silence: { file: '13. Silence', from: 0.38, loopEnd: 198, period: 132.4042 },
  devilsForest: { file: "07. Devil's Forest", from: 0.33, loopEnd: 120, period: 80.8401 },
  sandOcean: { file: '11. Sand Ocean and Fire Field', from: 0.32, loopEnd: 124, period: 83.0529 },
  sector: { file: '12. Sector α, Sector β, and Rainbow Road', from: 0.32, loopEnd: 138, period: 87.4541 },
  whiteLand: { file: '14. White Land and Big Hand', from: 0.35, loopEnd: 148, period: 97.2119 },
} as const satisfies Record<string, LoopTheme>;
export type RaceTheme = keyof typeof RACES;
export const RACE_THEMES = Object.keys(RACES) as readonly RaceTheme[];

/** Los temas en el cartucho: su número en la lista de música y lo que se suben para oírse como las grabaciones, medido tema por tema. */
type RomTheme = readonly [number: number, level: number];
const ROM_RACES: Readonly<Record<RaceTheme, RomTheme>> = {
  muteCity: [0, 1.17], silence: [1, 1.25], sandOcean: [2, 1.54], portTown: [3, 1.47], bigBlue: [4, 1.67], devilsForest: [5, 1.58], redCanyon: [6, 1.54], sector: [7, 1.43],
  whiteLand: [8, 1.61], deathRace: [24, 1.3],
};

/** Temas de los menús. */
const SCENES = {
  title: { file: '01. Title', from: 0.3, loopEnd: 150, period: 74.6558 },
  menu: { file: '02. Menu', from: 0.33, loopEnd: 43, period: 31.9924 },
  select: { file: '03. Machine Select', from: 0.34, loopEnd: 60, period: 39.6864 },
  results: { file: '16. Finish', from: 0.35, loopEnd: 58, period: 43.6694 },
} as const satisfies Record<string, LoopTheme>;
export type SceneTheme = keyof typeof SCENES;

const ROM_SCENES: Readonly<Record<SceneTheme, RomTheme>> = { title: [13, 1.31], menu: [15, 2.1], select: [14, 2.2], results: [16, 1.9] };

/** El del menú es el que más vueltas da. Su costura está medida sobre la grabación: ahí las dos vueltas son casi la misma onda. */
const MENU_SEAM: Seam = { end: 34.6713, blend: 0.05 };
/** El tema del menú en un guion, dentro de la carpeta del pack: abierto desde el disco, el juego puede oír un mp3 pero no leerlo. */
const MENU_SCRIPT = 'Audio/Music/02. Menu.js', MENU_BOX = 'temaDelMenu';

/** Lee entero el tema del menú, de la copia del navegador o de la carpeta. */
async function readMenu(): Promise<ArrayBuffer | null> {
  const kept = pack.kept(`Audio/Music/${SCENES.menu.file}.mp3`);
  if (kept) return kept.arrayBuffer();
  const url = pack.url(MENU_SCRIPT);
  if (!url) return null;
  const text = await runScript(url, MENU_BOX);
  return typeof text === 'string' ? Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer : null;
}

interface Cue { readonly file: string; readonly from: number; readonly to: number; /** Lo que suena después, si no es silencio. */ readonly then?: SceneTheme }
/** Temas cortos: tramo útil de cada archivo, medido por sus silencios. */
const CUES = {
  start: { file: '04. Start', from: 0.33, to: 6.6 },
  fanfare: { file: '15. Fanfare', from: 0.34, to: 6.2, then: 'results' },
  retire: { file: '19. Retire', from: 0.3, to: 9.2 },
  gameOver: { file: '20. Game Over', from: 0.43, to: 14.5 },
  ending: { file: '17. Ending', from: 0.34, to: 81.1, then: 'results' },
} as const satisfies Record<string, Cue>;
export type CueName = keyof typeof CUES;
const cue = (name: CueName): Cue => CUES[name];
const ROM_CUES: Readonly<Record<CueName, RomTheme>> = { start: [23, 1.75], fanfare: [17, 1.48], retire: [18, 1.74], gameOver: [20, 1.22], ending: [21, 1.23] };

/** Algo que suena de seguido, venga de donde venga. */
interface Tune {
  /** Se sabe que no se va a poder oír. */
  readonly missing: boolean;
  /** Segundos que lleva sonando. */
  readonly heard: number;
  /** Ha llegado a su final. Los que se repiten, nunca. */
  readonly done?: boolean;
  rewind(): void;
  pause(): void;
  /** Una llamada por fotograma. */
  update(volume: number): void;
}

/** Un tema corto de una grabación. */
class Clip implements Tune {
  private readonly element: HTMLAudioElement;
  private readonly persistence = new Persistence();

  constructor(private readonly cue: Cue) { this.element = load(fileUrl('Music', cue.file)); }

  get missing(): boolean { return this.element.error !== null; }
  get heard(): number { return this.element.paused ? 0 : Math.max(0, this.element.currentTime - this.cue.from); }
  get done(): boolean { return !this.missing && (this.element.currentTime >= this.cue.to || this.element.ended); }

  rewind(): void {
    this.element.pause();
    seek(this.element, this.cue.from);
    this.persistence.reset();
  }

  pause(): void { this.element.pause(); }

  update(volume: number): void {
    setLoudness(this.element, volume);
    if (this.element.paused) this.persistence.try(this.element);
  }
}

/** Un tema con su grabación y, para cuando no la haya, el mismo del cartucho. */
class Either implements Tune {
  constructor(private readonly own: Tune, private readonly rom: RomTune) {}

  private get one(): Tune { return this.own.missing && !this.rom.missing ? this.rom : this.own; }
  get missing(): boolean { return this.own.missing && this.rom.missing; }
  get heard(): number { return this.one.heard; }
  get done(): boolean { return this.one.done ?? false; }

  /** Si va a sonar el del cartucho, lo va sacando. */
  prepare(): void { if (this.own.missing) this.rom.prepare(); }

  rewind(): void {
    this.own.rewind();
    this.rom.rewind();
  }

  pause(): void {
    this.own.pause();
    this.rom.pause();
  }

  update(volume: number): void { this.one.update(volume); }
}

/** Una voz mientras se oye. */
interface Speech { readonly over: boolean; stop(): void; setVolume(volume: number): void }

const MUSIC_VOLUME = 0.5;
const VOICE_VOLUME = 0.9;
/** Volumen relativo de la música mientras habla el locutor. */
const DUCKED = 0.45;
/** Y mientras se recarga energía, para que se oiga. */
const BACKGROUND = 0.65;
const STORAGE_KEY = 'musica';

const readPreference = (): boolean => {
  try { return localStorage.getItem(STORAGE_KEY) !== 'no'; } catch { return true; }
};

export class LocalAudio {
  /** Los temas de carrera se cargan según se va a cada pista. */
  private readonly races = new Map<RaceTheme, Either>();
  private race: Either | null = null;
  private readonly scenes = new Map<SceneTheme, Either>();
  private readonly menu = new SeamlessLoop(SCENES.menu, MENU_SEAM, fileUrl('Music', SCENES.menu.file), readMenu);
  private readonly cues = new Map<CueName, Either>();
  private readonly voices = new Map<VoiceName, HTMLAudioElement>();
  /** Lo del cartucho sale por aquí. */
  private context: AudioContext | null = null;
  private readonly tunes: RomTune[] = [];
  /** Lo que suena ahora: un tema que se repite, uno corto o nada. */
  private loop: Either | null = null;
  private cue: CueName | null = null;
  private enabled = readPreference();
  private muted = false;
  /** Ganancias elegidas en el menú, respecto a la mezcla de fábrica. */
  private musicGain = 1;
  private voiceGain = 1;
  private duck = 1;
  private background = false;
  private speaking: Speech | null = null;

  constructor(private readonly rom: RomSound = romSound) {
    for (const name of Object.keys(SCENES) as SceneTheme[]) this.scenes.set(name, new Either(name === 'menu' ? this.menu : this.loopOf(SCENES[name]), this.fromRom(ROM_SCENES[name])));
    for (const name of Object.keys(CUES) as CueName[]) this.cues.set(name, new Either(new Clip(cue(name)), this.fromRom(ROM_CUES[name], CUES[name].to - CUES[name].from)));
    for (const name of Object.keys(VOICES) as VoiceName[]) this.voices.set(name, load(fileUrl('Voice', VOICES[name])));
  }

  /** Ya hay permiso para sonar: por aquí sale lo que no va en un reproductor del navegador. */
  connect(context: AudioContext): void {
    this.context = context;
    this.menu.connect(context);
    for (const tune of this.tunes) tune.connect(context);
  }

  private loopOf(spec: LoopTheme): LoopPlayer { return new LoopPlayer(spec, fileUrl('Music', spec.file)); }

  private fromRom([number, level]: RomTheme, limit?: number): RomTune {
    const tune = new RomTune(this.rom, number, level, limit);
    if (this.context) tune.connect(this.context);
    this.tunes.push(tune);
    return tune;
  }

  /** El tema de la pista a la que se va. */
  setRace(theme: RaceTheme): void {
    const player = this.races.get(theme) ?? new Either(this.loopOf(RACES[theme]), this.fromRom(ROM_RACES[theme]));
    this.races.set(theme, player);
    this.race = player;
  }

  /** Falso si no se ha encontrado la carpeta con la música ni hay cartucho. */
  get available(): boolean { return !this.scenes.get('menu')?.missing; }
  get musicOn(): boolean { return this.enabled; }

  /** Segundos que lleva oyéndose el tema de esta pantalla; nulo si no va a sonar, porque falta o está quitado. */
  get heard(): number | null { return this.loop && !this.loop.missing && this.enabled ? this.loop.heard : null; }

  toggleMusic(): boolean {
    this.enabled = !this.enabled;
    try { localStorage.setItem(STORAGE_KEY, this.enabled ? 'si' : 'no'); } catch { /* sin almacenamiento, dura la sesión */ }
    return this.enabled;
  }

  setMuted(muted: boolean): void { this.muted = muted; }

  setVolumes(music: number, voices: number): void {
    this.musicGain = music;
    this.voiceGain = voices;
  }

  /** Verdadero mientras se oye una voz. */
  get talking(): boolean { return this.speaking !== null; }

  /** Corta la música y las voces. */
  silence(): void {
    this.stopMusic();
    this.speaking?.stop();
    this.speaking = null;
  }

  /** Calla lo que suene hasta la próxima llamada a `update`, sin perder por dónde iba. */
  hush(): void {
    this.loop?.pause();
    if (this.cue) this.cues.get(this.cue)?.pause();
    this.speaking?.stop();
  }

  /** Tema de carrera desde el principio. */
  playRace(): void { if (this.race) this.repeat(this.race); }

  /** Tema de una pantalla, desde el principio. */
  playScene(name: SceneTheme): void { this.repeat(this.scenes.get(name) as Either); }

  /** Es el que está puesto, suene o esté quitada la música. */
  isOn(name: SceneTheme): boolean { return this.loop !== null && this.loop === this.scenes.get(name); }

  play(name: CueName): void {
    this.stopMusic();
    this.cue = name;
    this.cues.get(name)?.rewind();
  }

  /** @returns false si esa voz no está disponible y conviene usar el aviso propio */
  say(name: VoiceName): boolean {
    const speech = this.recorded(name) ?? this.fromCartridge(name);
    if (!speech) return false;
    this.speaking?.stop();
    this.speaking = speech;
    return true;
  }

  private recorded(name: VoiceName): Speech | null {
    const voice = this.voices.get(name);
    if (!voice || voice.error || voice.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
    seek(voice, 0);
    begin(voice);
    return { get over() { return voice.paused || voice.ended; }, stop: () => voice.pause(), setVolume: (volume) => setLoudness(voice, volume) };
  }

  private fromCartridge(name: VoiceName): Speech | null {
    const [number, level] = ROM_VOICES[name] ?? [], { context } = this, clip = number === undefined ? null : this.rom.get('shot', number);
    if (!clip || !level || context?.state !== 'running') return null;
    const source = context.createBufferSource(), gain = context.createGain(), speech = { over: false, stop: () => source.stop(), setVolume: (volume: number) => { gain.gain.value = volume * level; } };
    source.buffer = clip.buffer;
    source.connect(gain).connect(context.destination);
    source.onended = () => { speech.over = true; };
    speech.setVolume(this.voiceVolume);
    source.start();
    return speech;
  }

  private get voiceVolume(): number { return this.muted ? 0 : clamp(VOICE_VOLUME * this.voiceGain, 0, 1); }

  /** La música cede un poco mientras se recarga energía. */
  setBackground(on: boolean): void { this.background = on; }

  /** Una llamada por fotograma. */
  update(paused: boolean, dt: number): void {
    if (this.speaking?.over) this.speaking = null;
    this.speaking?.setVolume(this.voiceVolume);
    this.prepare();
    this.duck += ((this.speaking ? DUCKED : this.background ? BACKGROUND : 1) - this.duck) * Math.min(1, dt * 8);
    if (paused || !this.enabled) {
      this.loop?.pause();
      if (this.cue) this.cues.get(this.cue)?.pause();
      return;
    }
    const volume = this.muted ? 0 : clamp(MUSIC_VOLUME * this.musicGain * this.duck, 0, 1);
    if (this.cue) this.updateCue(this.cue, volume);
    else if (this.loop && !this.loop.missing) this.loop.update(volume);
  }

  /** Lo del cartucho se saca antes de que haga falta: las voces que no estén grabadas, en cuanto se puede, y el tema de la pista, al ir a ella. */
  private prepare(): void {
    if (!this.rom.ready) return;
    if (this.enabled) this.race?.prepare();
    for (const [name, voice] of this.voices) {
      const [number] = ROM_VOICES[name] ?? [];
      if (number !== undefined && voice.error) this.rom.get('shot', number);
    }
  }

  private updateCue(name: CueName, volume: number): void {
    const tune = this.cues.get(name) as Either, { then } = cue(name);
    if (tune.done) {
      this.stopMusic();
      if (then) this.playScene(then);
    } else if (!tune.missing) tune.update(volume);
  }

  private repeat(loop: Either): void {
    this.stopMusic();
    this.loop = loop;
    loop.rewind();
  }

  private stopMusic(): void {
    this.loop?.pause();
    if (this.cue) this.cues.get(this.cue)?.pause();
    this.loop = this.cue = null;
  }
}
