import type { RaceTheme } from '../audio/localAudio';
import { compile } from '../editor/compile';
import { sketchOf } from '../editor/convert';
import type { Sketch } from '../editor/sketch';
import { isRound } from '../editor/sketch';
import { readSketch, writeSketch } from '../editor/sketchFile';
import { SYMBOLS } from '../generator/courseCode';
import { testDrive } from '../generator/inspector';
import type { Track } from '../track/track';
import { buildCircuit } from '../track/circuitBuilder';
import { LAPS } from '../race/race';
import type { CourseSpec } from './courses';
import { NEONS, SETTINGS, lapsFor, listOf, paceOf, thingsOf } from './generatedCourses';
import { print } from './print';

/** Las pistas propias se piden por su número, y llevan detrás una huella de cómo son: al cambiarlas, sus marcas dejan de valer. */
const PREFIX = 'p-', KEY = 'pista-propia.';
const MARKS = ['mejor-vuelta.', 'mejor-carrera.'] as const;
export const ID_LENGTH = 6;
/** Pistas que se guardan, como mucho. */
export const MOST_OWN = 60;

/** De qué pista es la música de cada tema, nuestra o del original: así se la nombra en el editor. */
export const MUSIC_NAMES: Readonly<Record<RaceTheme, string>> = {
  muteCity: 'Midnight Metro', bigBlue: 'Blue Tide', silence: 'Silent Ribbon', redCanyon: 'Scarlet Canyon', whiteLand: 'White Land', portTown: 'Catapult Bay', deathRace: 'Kill Box',
  devilsForest: "Devil's Forest", sandOcean: 'Sand Ocean', sector: 'Sector Alpha',
};

/** Una pista hecha en el editor. */
export interface OwnCourse {
  readonly id: string;
  readonly sketch: Sketch;
  /** Cuándo se tocó por última vez, en ms. */
  readonly edited: number;
  /** Media de una vuelta de los pilotos de pruebas, en km/h; nulo si no llegan a terminarla o no se ha probado. */
  readonly kmh: number | null;
}

const courses = new Map<string, OwnCourse>();
let loaded = false;

/** Lee lo que haya guardado la primera vez que hace falta. */
function all(): Map<string, OwnCourse> {
  if (loaded) return courses;
  loaded = true;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(KEY)) continue;
      const own = readOwn(key.slice(KEY.length), localStorage.getItem(key) ?? '');
      if (own) courses.set(own.id, own);
    }
  } catch { /* Sin almacenamiento, las pistas duran lo que la sesión. */ }
  return courses;
}

/** Una pista tal como se guarda. @returns nada si no se entiende */
export function readOwn(id: string, text: string): OwnCourse | null {
  let saved: { edited?: unknown; kmh?: unknown; course?: unknown };
  try { saved = JSON.parse(text) as typeof saved; } catch { return null; }
  const sketch = typeof saved?.course === 'string' ? readSketch(saved.course) : null, number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  return sketch && { id, sketch, edited: number(saved.edited) ? saved.edited : 0, kmh: number(saved.kmh) ? saved.kmh : null };
}

/** Lo que se guarda de una pista. */
export const ownText = ({ sketch, edited, kmh }: OwnCourse): string => JSON.stringify({ edited, kmh, course: writeSketch(sketch) });

/** Todas, la última que se tocó delante. */
export const ownCourses = (): readonly OwnCourse[] => [...all().values()].sort((a, b) => b.edited - a.edited);

export const findOwn = (id: string): OwnCourse | null => all().get(id) ?? null;

/** Guarda una pista, nueva o cambiada. @returns falso si el navegador no la ha podido guardar: queda para lo que dure la sesión */
export function keepOwn(id: string, sketch: Sketch, kmh: number | null, now = Date.now()): boolean {
  const own: OwnCourse = { id, sketch: structuredClone(sketch), kmh, edited: now };
  all().set(id, own);
  try {
    localStorage.setItem(KEY + id, ownText(own));
    return true;
  } catch { return false; }
}

/** @returns el número de la pista nueva, o nada si ya no caben más */
export function addOwn(sketch: Sketch, kmh: number | null, random: () => number = Math.random): string | null {
  if (all().size >= MOST_OWN) return null;
  let id = '';
  do id = Array.from({ length: ID_LENGTH }, () => SYMBOLS[Math.floor(random() * SYMBOLS.length)]).join('').toLowerCase(); while (all().has(id));
  keepOwn(id, sketch, kmh);
  return id;
}

/** Borra una pista, con sus marcas. */
export function dropOwn(id: string): void {
  all().delete(id);
  try { localStorage.removeItem(KEY + id); } catch { /* Tampoco se había guardado. */ }
  sweepMarks(id, null);
}

/** Olvida las marcas que se hicieron cuando la pista era de otra manera. @param current las que sí valen */
export function sweepMarks(id: string, current: CourseSpec | null): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!MARKS.some((mark) => key.startsWith(`${mark}${PREFIX}${id}-`))) continue;
      if (!current || !(key.startsWith(current.lapKey) || key.startsWith(current.raceKey))) localStorage.removeItem(key);
    }
  } catch { /* Sin almacenamiento no hay marcas. */ }
}

/** Una pista que no existe todavía, para guardarla aparte: con otro nombre si hace falta. */
export function duplicateOwn({ sketch, kmh }: OwnCourse): string | null {
  return addOwn({ ...sketch, name: numbered(sketch.name, new Set(ownCourses().map((own) => own.sketch.name))) }, kmh);
}

/** Ese nombre con el primer número que quede libre detrás. */
function numbered(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/ \d{1,2}$/, '').slice(0, 21);
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
/** Ese nombre, o con un número detrás si ya hay una que se llama así. */
export const freeName = (name: string, taken: ReadonlySet<string>): string => (taken.has(name) ? numbered(name, taken) : name);

/** Cómo es cada una, sin su nombre: para saber si ya se tiene. */
const shapes = new WeakMap<OwnCourse, string>();
export function shapeOf(own: OwnCourse): string {
  const shape = shapes.get(own) ?? writeSketch({ ...own.sketch, name: '' });
  shapes.set(own, shape);
  return shape;
}

/** ¿Está ya entre las propias, aunque se llame de otra manera? */
export const hasOwn = (own: OwnCourse): boolean => [...all().values()].some((one) => shapeOf(one) === shapeOf(own));

/**
 * Guarda con las propias una pista hecha por otro jugador. Si puede ser, con el mismo número que tiene en su equipo: así las marcas que ya se hayan
 * hecho en ella siguen valiendo. @returns si el navegador la ha podido guardar, o nada si ya no caben más
 */
export function takeOwn(own: OwnCourse): { readonly kept: boolean } | null {
  const id = all().has(own.id) ? duplicateOwn(own) : all().size < MOST_OWN ? own.id : null;
  if (id === null) return null;
  if (id === own.id) return { kept: keepOwn(id, own.sketch, own.kmh) };
  try { return { kept: localStorage.getItem(KEY + id) !== null }; } catch { return { kept: false }; }
}

/** Prepara una pista generada para el editor. */
export function sketchFrom({ circuit, name, music, neon, theme }: CourseSpec): Sketch {
  const place = (Object.keys(SETTINGS) as Array<keyof typeof SETTINGS>).find((one) => SETTINGS[one].theme === theme);
  if (!place || 'knots' in circuit) throw new Error(`${name} cannot be edited`);
  return sketchOf(circuit, { name, place, music, neon });
}

/** Una pista sencilla para empezar de cero: un óvalo llano. */
export function plainOval(name: string): Sketch {
  const corner = (x: number, z: number): Sketch['corners'][number] => ({ x, z, radius: 4000, bank: null });
  return {
    name, place: 'city', music: 'muteCity', neon: NEONS[0], bank: 0.35, start: { corner: 3, along: 0.5 },
    corners: [corner(9000, -4500), corner(9000, 4500), corner(-9000, 4500), corner(-9000, -4500)],
    heights: [], widths: [{ corner: 3, along: 0.5, half: 380 }], pieces: [],
    items: [{ kind: 'energy', corner: 3, along: 0.62, length: 3000, lateral: 300, half: 110 }, { kind: 'boost', corner: 1, along: 0.5, length: 170, lateral: 0, half: 60 }],
  };
}

/** Las últimas que se han construido, con el texto del que salieron. */
const built = new Map<string, { readonly text: string; readonly spec: CourseSpec }>();
const KEPT = 10;

/** Ritmo de los rivales donde los pilotos de pruebas no han terminado. */
const UNPROVEN_PACE = 0.92;

/** Lo que se corre en una pista hecha a mano, con un número suyo o de otro jugador. */
export function specOf({ id, sketch, kmh }: Pick<OwnCourse, 'id' | 'sketch' | 'kmh'>, text = textOf({ sketch, kmh })): CourseSpec {
  const { circuit } = compile(sketch), track = buildCircuit(circuit), { name, neon, place, music, ...shape } = sketch;
  // Las marcas son del trazado: cambiarle el nombre, el color o la música no las borra. El sitio sí cuenta, porque hay edificios contra los que chocar.
  const marks = `${PREFIX}${id}-${print(writeSketch({ ...shape, place, name: '', neon: 0, music: 'muteCity' }))}`;
  const laps = lapsFor(track.length);
  return {
    id: `${PREFIX}${id}-${print(text)}`, name, neon, circuit, track, theme: SETTINGS[place].theme, music, seed: id, about: describe(sketch), pace: kmh === null ? UNPROVEN_PACE : paceOf(kmh), laps,
    lapKey: MARKS[0] + marks, raceKey: MARKS[1] + marks + (laps === LAPS ? '' : `-${laps}`),
  };
}

const textOf = ({ sketch, kmh }: Pick<OwnCourse, 'sketch' | 'kmh'>): string => `${writeSketch(sketch)}/${kmh ?? ''}`;

/** Una pista propia lista para correrla o para enseñarla. */
export function ownSpec(own: OwnCourse): CourseSpec {
  const { id } = own, text = textOf(own), known = built.get(id);
  if (known?.text === text) return known.spec;
  const spec = specOf(own, text);
  built.delete(id);
  built.set(id, { text, spec });
  for (const old of built.keys()) {
    if (built.size <= KEPT) break;
    built.delete(old);
  }
  return spec;
}

/** El número de la pista propia que se nombra, si es una de ellas. Vale con la huella detrás o sin ella. */
export const ownIdOf = (course: string): string | null => (course.startsWith(PREFIX) ? course.slice(PREFIX.length).split('-')[0] : null);
export const nameOwn = (id: string): string => PREFIX + id;
export function ownCourse(course: string): CourseSpec | null {
  const own = findOwn(ownIdOf(course) ?? '');
  return own && ownSpec(own);
}

function describe({ pieces, items }: Sketch): string {
  const count = (kind: string): number => pieces.filter((piece) => piece.kind === kind).length, spots = (kind: string): number => items.filter((item) => item.kind === kind).length;
  const has = thingsOf({ jumps: count('jump'), gaps: count('gap'), loops: count('loop'), twists: count('twist'), sections: pieces.filter(isRound).map(({ kind }) => kind), tunnel: count('tunnel') > 0, drops: count('open'), crossings: 0, ice: spots('ice'), mud: spots('mud'), leaps: spots('leap') });
  return `Your own course, with ${has.length > 0 ? listOf(has) : 'nothing but corners'}`;
}

/** Abre un archivo de pista y la guarda con las demás. @returns su número o, en una frase, por qué no ha podido ser */
export function openOwn(text: string): { readonly id: string } | { readonly problem: string } {
  const sketch = readSketch(text);
  if (!sketch) return { problem: 'That file is not a course' };
  const id = addOwn(sketch, provenPace(buildCircuit(compile(sketch).circuit)));
  return id ? { id } : { problem: `You already have ${MOST_OWN} courses: delete one first` };
}

export function provenPace(track: Track): number | null {
  const verdict = testDrive(track);
  return 'kmh' in verdict ? verdict.kmh : null;
}
