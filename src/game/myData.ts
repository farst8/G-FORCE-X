import { cleanName } from '../editor/sketchFile';
import { SYMBOLS } from '../generator/courseCode';
import { isHandheld } from '../input/touch';
import { MOST_OWN_SHIPS, OWN_FIRST, readShip } from '../shipyard/fleet';
import { FORMER } from './championship';
import type { OwnCourse } from './ownCourses';
import { ID_LENGTH, MOST_OWN, freeName, nameOwn, ownIdOf, ownText, readOwn, shapeOf } from './ownCourses';

/**
 * Todo lo que el jugador ha hecho en este navegador, en un archivo: pistas y naves propias, marcas, fantasmas, copas, favoritas y ajustes. Cada
 * navegador, y cada perfil, guarda lo suyo; con él se pasa de uno a otro. Al cargarlo se junta con lo que haya: no se borra nada.
 *
 * Solo va lo que se nombra aquí. Lo del pack y lo leído del cartucho no sale nunca, ni la dirección privada de este equipo.
 */
const FORMAT = 'g-force-x-data', VERSION = 1;
/** El navegador guarda unos 5 millones de letras: un archivo de verdad no llega a esto ni de lejos. */
const BIGGEST = 32 << 20;

const COURSE = 'pista-propia.', SHIP = 'nave-propia.', CUP = 'copa.', GHOST = '.fantasma';
const TIME = /^mejor-(?:vuelta|carrera)\.[\w.-]+$/, COURSE_ID = /^[a-z0-9]{1,12}$/;
const SETTINGS = 'eleccion', ENGINES = 'motores', FAVOURITES = 'pistas-favoritas', GENERATOR = 'generador', RUNNING_CUP = 'campeonato', LAST = 'pista';
/** Lo que se copia tal cual. */
const PLAIN = ['musica', 'apodo'] as const;
const SINGLE: ReadonlySet<string> = new Set([SETTINGS, ENGINES, FAVOURITES, GENERATOR, RUNNING_CUP, LAST, ...PLAIN]);
/** Lo que depende del aparato: del ordenador al teléfono, o al revés, no se pasa. */
const OF_THE_DEVICE = ['graphics', 'reflections', 'pace', 'fullscreen', 'throttle', 'knock', 'rumble'] as const;
/** Pistas corridas que recuerda el generador (generatorLog.ts) y pistas con motor propio (tunes.ts). */
const MOST_RACED = 12, MOST_TUNED = 150;

type Store = ReadonlyMap<string, string>;
type Raw = Readonly<Record<string, unknown>>;
export interface MyData { readonly phone: boolean; readonly items: Store }
/** Lo que trae un archivo que aquí no estuviera. */
export interface News { courses: number; ships: number; times: number; ghosts: number; cups: number; favourites: number; /** Pistas y naves para las que no queda sitio. */ left: number }
/** Lo que hay que escribir para juntarlo, lo que más ocupa al final, y qué es. */
export interface Merge { readonly writes: Store; readonly news: News }

const isMine = (key: string): boolean => SINGLE.has(key) || TIME.test(key) || [COURSE, SHIP, CUP].some((start) => key.startsWith(start));
const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const read = (text: string | undefined): unknown => { try { return JSON.parse(text ?? 'null'); } catch { return null; } };
const readRaw = (text: string | undefined): Raw => { const value = read(text); return isRaw(value) ? value : {}; };
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** Lo que hay ahora en este navegador. */
export function myData(storage: Storage = localStorage): Store {
  const items = new Map<string, string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i) ?? '', text = storage.getItem(key);
    if (text !== null && isMine(key)) items.set(key, text);
  }
  return items;
}

export const writeData = (items: Store, now = new Date(), phone = isHandheld()): string => JSON.stringify({ format: FORMAT, version: VERSION, saved: now.toISOString(), phone, items: Object.fromEntries(items) }, null, 1);

/** @returns nada si no es un archivo de datos del juego */
export function readData(text: string): MyData | null {
  const { format, version, phone, items } = readRaw(text);
  if (format !== FORMAT || version !== VERSION || !isRaw(items)) return null;
  const mine = Object.entries(items).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && isMine(entry[0]));
  return { phone: phone === true, items: new Map(mine) };
}

/** @returns el texto de un archivo elegido, o nada si es demasiado grande para ser uno de estos */
export const openData = async (file: File): Promise<MyData | null> => (file.size > BIGGEST ? null : readData(await file.text()));

/** Junta lo de un archivo con lo que hay. No toca nada: solo dice qué habría que escribir. */
export function mergeData(mine: Store, { items: theirs, phone }: MyData, onPhone = isHandheld(), random: () => number = Math.random): Merge {
  const writes = new Map<string, string>(), ghosts = new Map<string, string>(), news: News = { courses: 0, ships: 0, times: 0, ghosts: 0, cups: 0, favourites: 0, left: 0 };
  const now = (key: string): string | undefined => writes.get(key) ?? mine.get(key);
  const put = (key: string, value: unknown): void => { writes.set(key, typeof value === 'string' ? value : JSON.stringify(value)); };

  const courses = mergeCourses(mine, theirs, random, put, news), ships = mergeShips(mine, theirs, put, news);
  /** El nombre que lleva aquí una pista del archivo, si es de las propias y ha tenido que cambiar de número. */
  const courseHere = (id: string): string => {
    const own = ownIdOf(id), moved = own === null ? undefined : courses.get(own);
    return own === null || moved === undefined ? id : nameOwn(moved) + id.slice(nameOwn(own).length);
  };

  for (const [key, text] of theirs) {
    if (!TIME.test(key)) continue;
    const at = key.indexOf('.') + 1, here = key.slice(0, at) + courseHere(key.slice(at));
    if (key.endsWith(GHOST)) {
      const steps = stepsOf(text), old = stepsOf(now(here));
      if (steps === 0 || (old > 0 && old <= steps)) continue;
      ghosts.set(here, text);
      news.ghosts++;
    } else {
      const steps = Number(text), old = Number(now(here)) || 0;
      if (!Number.isSafeInteger(steps) || steps <= 0 || (old > 0 && old <= steps)) continue;
      put(here, String(steps));
      news.times++;
    }
  }
  mergeCups(mine, theirs, put, news);

  if (theirs.has(FAVOURITES)) {
    const known = listOf(read(mine.get(FAVOURITES))), ids = new Set(known.map((one) => (isRaw(one) ? one.id : null)));
    const fresh = listOf(read(theirs.get(FAVOURITES))).flatMap((one) => {
      if (!isRaw(one) || typeof one.id !== 'string' || typeof one.name !== 'string' || typeof one.neon !== 'number') return [];
      const id = courseHere(one.id);
      if (ids.has(id)) return [];
      ids.add(id);
      return [{ id, name: cleanName(one.name), neon: Math.trunc(one.neon) & 0xffffff }];
    });
    news.favourites = fresh.length;
    if (fresh.length > 0) put(FAVOURITES, [...known, ...fresh]);
  }

  if (theirs.has(SETTINGS)) put(SETTINGS, mergeSettings(readRaw(mine.get(SETTINGS)), readRaw(theirs.get(SETTINGS)), ships, phone !== onPhone));
  if (theirs.has(ENGINES)) put(ENGINES, mergeEngines(readRaw(mine.get(ENGINES)), readRaw(theirs.get(ENGINES)), ships, courseHere));
  if (theirs.has(GENERATOR)) {
    const old = readRaw(mine.get(GENERATOR)), its = readRaw(theirs.get(GENERATOR));
    if (old.version === undefined) put(GENERATOR, its);
    else if (old.version === its.version) put(GENERATOR, { ...old, raced: [...new Set([...listOf(old.raced), ...listOf(its.raced)])].slice(0, MOST_RACED) });
  }
  // Una copa a medias no se puede juntar con otra: se queda la de aquí.
  const running = readRaw(theirs.get(RUNNING_CUP));
  if (!mine.has(RUNNING_CUP) && Array.isArray(running.mounts)) put(RUNNING_CUP, { ...running, mounts: running.mounts.map((mount) => (isRaw(mount) ? { ...mount, ship: shipHere(ships, mount.ship) } : mount)) });
  const last = theirs.get(LAST);
  if (last) put(LAST, courseHere(last));
  for (const key of PLAIN) if (theirs.has(key)) put(key, theirs.get(key));

  for (const [key, text] of [...writes]) if (mine.get(key) === text) writes.delete(key);
  return { writes: new Map([...writes, ...ghosts]), news };
}

/** Lo guarda. @returns cuántas cosas no han cabido; lo que hubiera en su sitio sigue como estaba */
export function applyMerge({ writes }: Merge, storage: Storage = localStorage): number {
  let missed = 0;
  for (const [key, text] of writes) try { storage.setItem(key, text); } catch { missed++; }
  return missed;
}

/** Lo que dura un fantasma, en pasos; 0 si no lo hay o no se entiende. */
function stepsOf(ghost: string | undefined): number {
  const { steps, data } = readRaw(ghost);
  return typeof steps === 'number' && steps > 0 && typeof data === 'string' ? steps : 0;
}

type Put = (key: string, value: unknown) => void;

/** Añade las pistas que no se tengan. Si con el mismo número hay dos distintas, se quedan las dos. @returns el número que lleva aquí cada una del archivo */
function mergeCourses(mine: Store, theirs: Store, random: () => number, put: Put, news: News): ReadonlyMap<string, string> {
  const open = (store: Store): OwnCourse[] => [...store].flatMap(([key, text]) => {
    const id = key.startsWith(COURSE) ? key.slice(COURSE.length) : '';
    return COURSE_ID.test(id) ? readOwn(id, text) ?? [] : [];
  });
  const here = new Map(open(mine).map((own) => [own.id, own])), names = new Set([...here.values()].map(({ sketch }) => sketch.name)), places = new Map<string, string>();
  for (const own of open(theirs)) {
    const same = here.get(own.id), twin = same && shapeOf(same) === shapeOf(own) ? same : [...here.values()].find((one) => shapeOf(one) === shapeOf(own));
    if (twin) {
      places.set(own.id, twin.id);
      // Solo se le ha cambiado el nombre: vale el último que se le puso.
      if (twin === same && own.edited > same.edited && own.sketch.name !== same.sketch.name) put(COURSE + own.id, ownText(own));
      continue;
    }
    if (here.size >= MOST_OWN) { news.left++; continue; }
    let { id } = own;
    while (here.has(id)) id = Array.from({ length: ID_LENGTH }, () => SYMBOLS[Math.floor(random() * SYMBOLS.length)]).join('').toLowerCase();
    const added: OwnCourse = { ...own, id, sketch: { ...own.sketch, name: freeName(own.sketch.name, names) } };
    here.set(id, added);
    names.add(added.sketch.name);
    places.set(own.id, id);
    put(COURSE + id, ownText(added));
    news.courses++;
  }
  return places;
}

/** Lo mismo con las naves, que van en huecos numerados. @returns el número de nave que lleva aquí cada una del archivo */
function mergeShips(mine: Store, theirs: Store, put: Put, news: News): ReadonlyMap<number, number> {
  const slots = Array.from({ length: MOST_OWN_SHIPS }, (_, i) => i), here = new Map<number, string>(), places = new Map<number, number>();
  for (const i of slots) {
    const ship = readShip(mine.get(SHIP + i) ?? null);
    if (ship) here.set(i, ship.code);
  }
  for (const i of slots) {
    const ship = readShip(theirs.get(SHIP + i) ?? null);
    if (!ship) continue;
    const twin = here.get(i) === ship.code ? i : slots.find((slot) => here.get(slot) === ship.code), slot = twin ?? (here.has(i) ? slots.find((one) => !here.has(one)) : i);
    if (slot === undefined) { news.left++; continue; }
    places.set(OWN_FIRST + i, OWN_FIRST + slot);
    if (twin !== undefined) continue;
    here.set(slot, ship.code);
    put(SHIP + slot, ship);
    news.ships++;
  }
  return places;
}

/** El número que lleva aquí una nave del archivo: las de serie, el suyo. @returns nada si es una propia que no ha cabido */
const shipHere = (ships: ReadonlyMap<number, number>, ship: unknown): number | undefined => (typeof ship !== 'number' ? undefined : ship < OWN_FIRST ? ship : ships.get(ship));

/** De cada copa y nivel, el mejor final. */
function mergeCups(mine: Store, theirs: Store, put: Put, news: News): void {
  /** Las de cuando había tres niveles llevaban su posición, y no su nombre (championship.ts). */
  const nameNow = (key: string): string => key.replace(/\.(\d)$/, (all, level: string) => (FORMER[Number(level)] ? `.${FORMER[Number(level)]}` : all));
  const markIn = (store: Store, key: string): { rank: number; points: number } | null => {
    const former = Object.keys(FORMER).map((level) => key.replace(/\.[^.]+$/, `.${level}`)).find((old) => nameNow(old) === key), { rank, points } = readRaw(store.get(key) ?? store.get(former ?? ''));
    return Number.isInteger(rank) && Number.isInteger(points) ? { rank: rank as number, points: points as number } : null;
  };
  for (const key of new Set([...theirs.keys()].filter((one) => one.startsWith(CUP)).map(nameNow))) {
    const its = markIn(theirs, key), old = markIn(mine, key);
    if (!its || (old && (old.rank < its.rank || (old.rank === its.rank && old.points >= its.points)))) continue;
    put(key, its);
    news.cups++;
  }
}

/** Mandan los del archivo; de las naves propias que ya había aquí se queda su motor. */
function mergeSettings(old: Raw, its: Raw, ships: ReadonlyMap<number, number>, otherDevice: boolean): Raw {
  const pilotsOf = (settings: Raw): readonly Raw[] => (Array.isArray(settings.pilots) ? settings.pilots : [settings]).map((pilot) => (isRaw(pilot) ? pilot : {}));
  const before = pilotsOf(old);
  const pilots = pilotsOf(its).map((pilot, i) => {
    const engines = listOf(pilot.engines).slice(0, OWN_FIRST), own = listOf(before[i]?.engines).slice(OWN_FIRST);
    own.forEach((engine, k) => { engines[OWN_FIRST + k] = engine; });
    for (const [from, to] of ships) if (listOf(pilot.engines)[from] !== undefined) engines[to] = listOf(pilot.engines)[from];
    return { ship: shipHere(ships, pilot.ship), livery: pilot.livery, view: pilot.view, engines: Array.from(engines, (engine) => engine ?? null) };
  });
  const kept = otherDevice ? Object.fromEntries(OF_THE_DEVICE.map((key) => [key, old[key]])) : {};
  return { ...its, ...kept, pilots };
}

/** El motor de cada nave en cada pista: manda el del archivo donde lo haya. */
function mergeEngines(old: Raw, its: Raw, ships: ReadonlyMap<number, number>, courseHere: (id: string) => string): Raw {
  const all = new Map<string, unknown>();
  for (const [course, tuned] of Object.entries(its)) {
    if (!Array.isArray(tuned)) continue;
    const id = courseHere(course), known = listOf(old[id]);
    all.set(id, Array.from({ length: Math.max(tuned.length, known.length) }, (_, i) => {
      const mine = isRaw(known[i]) ? known[i] : {}, theirs = isRaw(tuned[i]) ? tuned[i] : {};
      return { ...mine, ...Object.fromEntries(Object.entries(theirs).flatMap(([ship, engine]) => { const to = shipHere(ships, Number(ship)); return to === undefined ? [] : [[to, engine]]; })) };
    }));
  }
  // Las de aquí, al final: si no caben todas, se olvidan antes las del archivo.
  const mine = Object.entries(old).map(([id, tuned]): [string, unknown] => [id, all.get(id) ?? tuned]);
  for (const [id] of mine) all.delete(id);
  return Object.fromEntries([...all, ...mine].slice(-MOST_TUNED));
}

const count = (n: number, one: string, many = `${one}s`): string => (n > 0 ? `${n} ${n === 1 ? one : many}` : '');

/** Lo que trae, en una frase; vacía si no trae nada que no se tenga. */
export function tellNews({ courses, ships, times, ghosts, cups, favourites }: News): string {
  const all = [count(courses, 'course'), count(ships, 'ship'), count(times, 'record'), count(ghosts, 'ghost'), count(cups, 'cup result'), count(favourites, 'favourite')].filter(Boolean);
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0] ?? '';
}

export const dataFileName = (now = new Date()): string => `g-force-x-data-${[now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')}.json`;

/** Lo que hay que decir cuando el juego se vuelva a abrir, que es cuando se ve lo cargado. */
const NOTE = 'datos-cargados';
export function leaveNote(text: string): void { try { sessionStorage.setItem(NOTE, text); } catch { /* Se verá igual, sin que se diga. */ } }
export function takeNote(): string | null {
  try {
    const text = sessionStorage.getItem(NOTE);
    sessionStorage.removeItem(NOTE);
    return text;
  } catch { return null; }
}
