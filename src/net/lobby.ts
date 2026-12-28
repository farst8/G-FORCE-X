import type { Dice } from '../math/random';
import { clamp } from '../math/vec3';
import { DIFFICULTIES } from '../race/difficulty';
import type { Race } from '../race/race';
import { FLEET } from '../race/roster';
import { admitShip } from '../shipyard/fleet';
import type { Track } from '../track/track';
import type { Message } from './link';
import type { SharedRace } from './sharedRace';

/** Lo que tienen en común una sala de dos (room.ts) y una de muchos (party.ts): lo que se cuentan, cómo se mira lo que llega y qué se ve de ellas desde fuera. */

/** Quién se sienta en cada equipo y con qué corre. Una nave del astillero viaja entera: su número solo vale en su equipo. */
export interface NetPilot { readonly name: string; readonly ship: number; readonly livery: number; readonly engine: number; readonly design?: { readonly code: string; readonly name: string } }
/** Lo que decide quien ha creado la sala. */
export interface Terms {
  readonly course: string;
  readonly difficulty: number;
  readonly physics: number;
  /** Sin rivales de la máquina, corren solo los que están en la sala. */
  readonly rivals: boolean;
  /** Con qué aspecto se ven las pistas del cartucho (SCENERIES): el decorado contra el que se choca no es el mismo. */
  readonly scenery: number;
}
/** Una carrera acordada: con esto sale la misma en los dos equipos. */
export interface Match extends Terms {
  /** Las carreras de una sala se numeran, para no confundir los mensajes de una con los de la siguiente. */
  readonly round: number;
  readonly seed: number;
  /** El primero es quien ha creado la sala; `me` dice cuál es el de este equipo. */
  readonly pilots: readonly NetPilot[];
  readonly me: number;
}
/** room: en la sala · ship: cambiando de nave o de pista · race: cargando, o en la carrera. */
export type Whereabouts = 'room' | 'ship' | 'race';

export interface RoomRules {
  /** Los dos tienen que tener la misma versión del juego: si no, no saldría la misma carrera. */
  readonly version: string;
  readonly liveries: number;
  readonly physics: number;
  readonly sceneries: number;
  readonly courses: CourseShelf;
}

/** Lo que la sala necesita saber de las pistas de este equipo. */
export interface CourseShelf {
  /** ¿Se puede correr en ella desde los dos equipos? @param originals los dos tienen las mismas pistas del cartucho */
  readonly allows: (course: string, originals: boolean) => boolean;
  /** Huella de las pistas del cartucho, o nada si no las hay. Es lo único que se cuenta de ellas: cada equipo corre con las suyas. */
  readonly originals: () => string;
  /** El texto de una pista hecha a mano, para que el otro la tenga; nada si no le hace falta. */
  readonly write: (course: string) => string | null;
  /** Deja lista una que ha mandado el otro. */
  readonly read: (course: string, text: string) => boolean;
}

/** Una pista hecha a mano va en trozos, porque el puente no deja pasar mensajes de más de 16 KB (bridge.ts), y con un tope. */
const PART_LENGTH = 7000, MOST_PARTS = 60;
/** Lo que mide como mucho la huella de unas pistas. */
const PRINT_LENGTH = 16;

export const NAME_LENGTH = 12;
/** Deja de un nombre solo lo que se puede escribir en el marcador. */
export const cleanName = (text: string): string => text.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').slice(0, NAME_LENGTH);


/** Alguien que está en la sala, visto desde este equipo. */
export interface Member {
  /** Su asiento, que no cambia mientras esté. */
  readonly seat: number;
  readonly name: string;
  readonly pilot: NetPilot | null;
  readonly ready: boolean;
  readonly where: Whereabouts;
  /** Quien manda: elige la pista y contra quién se corre. */
  readonly host: boolean;
  readonly me: boolean;
}

/** Quien lleva y trae las órdenes de una carrera. */
export interface RaceWire {
  /** A qué ritmo hay que correr: 1, algo más o algo menos. */
  readonly tempo: number;
  /** Lo que hay que decir si se está esperando a alguien, o nada. */
  readonly waiting: string;
  begin(): void;
  /** Después de cada paso, se haya podido dar o no. */
  flush(): void;
  /** Se deja de contar con los demás: sus naves las lleva el piloto automático. */
  partAll(): void;
  hangUp(): void;
}

/** La carrera en este equipo y su enlace con las de los demás. */
export interface Tie { readonly net: SharedRace; readonly wire: RaceWire }
export interface TieNews {
  /** Algo que contar en la pantalla. */
  readonly announce: (text: string) => void;
  /** Ha llegado algo de los demás. */
  readonly heard: () => void;
}

/** Una sala, sea de dos o de muchos. */
export interface Lobby {
  /** Aquí se manda. */
  readonly host: boolean;
  /** Cabe más gente que otra persona. */
  readonly crowded: boolean;
  readonly me: NetPilot;
  readonly terms: Terms;
  readonly ready: boolean;
  /** Este equipo primero, y los demás por orden de asiento. */
  readonly members: readonly Member[];
  /** Cómo se llama quien manda. */
  readonly hostName: string;
  /** A quién se espera mientras carga la pista. */
  readonly awaited: string;
  /** Lo que tarda un mensaje en llegar, en ms, y si pasa por el puente. */
  readonly delay: number;
  readonly bridged: boolean;
  /** Algo que conviene saber de la sala, o nada. */
  readonly notice: string;
  /** Por qué no se puede correr en las pistas del cartucho, o nada si se puede. Aquí ya están. */
  readonly originalsTrouble: string;
  setPilot(pilot: NetPilot): void;
  setTerms(terms: Terms): void;
  setReady(ready: boolean): void;
  goTo(here: Whereabouts): void;
  /** La pista de la carrera acordada ya está cargada aquí. */
  loaded(): void;
  /** Se deja la carrera, y se vuelve a la sala. */
  quit(): void;
  leave(): void;
  /** Enlaza con los demás una carrera recién creada. */
  join(match: Match, race: Race, track: Track, dice: Dice, news: TieNews): Tie;
}

/** Cómo se llama en la carrera cada jugador, por su número. */
export const namesOf = ({ pilots }: Match): string[] => pilots.map(({ name }, i) => name || `Player ${i + 1}`);

export const whole = (value: unknown, count: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < count;
const HERE: readonly unknown[] = ['room', 'ship', 'race'] satisfies readonly Whereabouts[];
export const isPlace = (where: unknown): where is Whereabouts => HERE.includes(where);
export const printFrom = (originals: unknown): string => (typeof originals === 'string' ? originals.slice(0, PRINT_LENGTH) : '');

/** Una pista hecha a mano, partida en mensajes; nada si no hace falta mandarla. */
export function planOf(course: string, shelf: CourseShelf): readonly Message[] {
  const text = shelf.write(course);
  if (text === null) return [];
  const of = Math.ceil(text.length / PART_LENGTH);
  return Array.from({ length: of }, (_, part) => ({ type: 'plan', course, part, of, text: text.slice(part * PART_LENGTH, (part + 1) * PART_LENGTH) }));
}

/** Recibe una pista que llega a trozos. */
export class PlanReader {
  private coming: { readonly course: string; text: string; parts: number } | null = null;

  constructor(private readonly shelf: CourseShelf) {}

  /** Los trozos llegan todos y en orden: uno que no sigue al anterior es de otra cosa. */
  take({ course, part, of, text }: Message): void {
    if (typeof course !== 'string' || typeof text !== 'string' || text.length > PART_LENGTH || !whole(of, MOST_PARTS + 1) || !whole(part, of)) return;
    if (part === 0) this.coming = { course, text: '', parts: 0 };
    const { coming } = this;
    if (!coming || coming.course !== course || coming.parts !== part) return;
    coming.text += text;
    coming.parts++;
    if (coming.parts < of) return;
    this.coming = null;
    if (!this.shelf.read(course, coming.text)) console.error('The course sent by the other player could not be read');
  }
}

/** Lee a un jugador. No se da por bueno nada de lo que llega sin mirarlo. */
export function pilotFrom(value: unknown, liveries: number): NetPilot | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, ship, livery, engine, design } = value as Record<string, unknown>;
  if (typeof name !== 'string' || !whole(livery, liveries) || typeof engine !== 'number' || !Number.isFinite(engine)) return null;
  const pilot = { name: cleanName(name), livery, engine: clamp(engine, 0, 1) };
  if (design === undefined) return typeof ship === 'number' && FLEET.includes(ship) ? { ...pilot, ship } : null;
  // Sus características salen del código, que no admite una nave que se salte el reparto de puntos.
  const own = designFrom(design), here = own && admitShip(own.code, own.name);
  return own && here !== null ? { ...pilot, ship: here, design: own } : null;
}

function designFrom(value: unknown): NonNullable<NetPilot['design']> | null {
  if (typeof value !== 'object' || value === null) return null;
  const { code, name } = value as Record<string, unknown>;
  return typeof code === 'string' && typeof name === 'string' ? { code, name } : null;
}

/** Lee lo que propone quien manda. @param allows ¿se puede correr aquí en esa pista? */
export function termsFrom({ course, difficulty, physics, rivals, scenery }: Message, rules: RoomRules, allows: (course: string) => boolean): Terms | null {
  if (typeof course !== 'string' || !allows(course) || !whole(difficulty, DIFFICULTIES.length) || !whole(physics, rules.physics) || typeof rivals !== 'boolean' || !whole(scenery, rules.sceneries)) return null;
  return { course, difficulty, physics, rivals, scenery };
}
