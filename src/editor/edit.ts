import { hypot } from '../math/exact';
import { clamp } from '../math/vec3';
import { SECTIONS } from '../generator/blueprint';
import { FALL, RUN } from '../generator/layout';
import { PAD, PIT } from '../generator/supplies';
import { buildCircuit } from '../track/circuitBuilder';
import { reachesGap } from '../track/gapFlight';
import { aimLeap, sightings } from '../track/leapAim';
import type { Track, TrackSpan } from '../track/track';
import { createFrame } from '../track/track';
import { lookOver } from './checker';
import type { Compiled, Route } from './compile';
import { QUICKEST, compile, sizeOfLoop } from './compile';
import type { Bend, Item, ItemKind, LeanSide, Piece, PieceKind, Sketch, Spot, Twist } from './sketch';
import { LEANS, LIMITS, holdOf, isRamp, isRound, leastTwist, lengthRange, roundRange, smoothTwist } from './sketch';

/** Lo que mide una esquina nueva, y cuánto se aparta cada una de las dos de una chicane. */
const NEW_RADIUS = 1500;
const CHICANE = { from: 0.36, to: 0.64, aside: 0.17, most: 900 } as const;
/** Hueco que se deja alrededor de una pieza que se pone sola. */
const ELBOW = 300;
/** Lo que ocupa la parrilla de 30 naves detrás de la línea de salida (race.ts): ahí no se pone sola ninguna pieza. */
export const GRID = 3200;
/** Pista despejada que se le deja al que cae de un salto al vacío. */
const TOUCHDOWN = 900;
/** De cuánto en cuánto se cambia lo que gira una carretera, en grados. */
export const TURN_STEP = 15;
/** A menos de esto de lo que hace falta para que sea suave, se queda en ello. */
const SMOOTH_ENOUGH = 45;
/** Paso con el que se busca sitio. */
const SEARCH = 200;
/** Curvas más cerradas en las que se pone sola una pieza grande: si se puede elegir, y si no hay nada mejor cerca. */
const CALM = 6000, GENTLE = 2400;

/** Cambia de sitio todo lo que está puesto en la vuelta, porque las esquinas ya no son las mismas. */
function relocate(sketch: Sketch, move: (spot: Spot) => Spot): void {
  for (const spot of [sketch.start, ...sketch.heights, ...sketch.widths, ...sketch.pieces, ...sketch.items]) Object.assign(spot, move({ corner: spot.corner, along: spot.along }));
}

/** Pone una esquina en ese sitio de la vuelta: de momento queda en línea y no se nota. @returns cuál es */
export function addCorner(sketch: Sketch, { corner, along }: Spot, point: { readonly x: number; readonly z: number }): number {
  if (sketch.corners.length >= LIMITS.corners[1]) return corner;
  const at = clamp(along, 0.05, 0.95);
  relocate(sketch, (spot) => {
    if (spot.corner !== corner) return { ...spot, corner: spot.corner > corner ? spot.corner + 1 : spot.corner };
    return spot.along < at ? { corner, along: spot.along / at } : { corner: corner + 1, along: (spot.along - at) / (1 - at) };
  });
  sketch.corners.splice(corner + 1, 0, { x: point.x, z: point.z, radius: NEW_RADIUS, bank: null });
  return corner + 1;
}

/** Quita una esquina: la pista va derecha de la anterior a la siguiente. */
export function removeCorner(sketch: Sketch, route: Route, k: number): void {
  const n = sketch.corners.length;
  if (n <= LIMITS.corners[0]) return;
  const before = (k + n - 1) % n, one = route.sideLength(before), two = route.sideLength(k), shifted = (corner: number): number => (corner > k ? corner - 1 : corner);
  relocate(sketch, ({ corner, along }) => ({
    corner: shifted(corner === k ? before : corner),
    along: corner === before ? (along * one) / (one + two) : corner === k ? (one + along * two) / (one + two) : along,
  }));
  sketch.corners.splice(k, 1);
}

/** Mete un quiebro en la recta que sale de una esquina. @returns la primera de las dos esquinas nuevas */
export function addChicane(sketch: Sketch, corner: number): number {
  const { corners } = sketch, a = corners[corner], b = corners[(corner + 1) % corners.length], long = hypot(b.x - a.x, b.z - a.z), hx = (b.x - a.x) / long, hz = (b.z - a.z) / long;
  if (corners.length + 2 > LIMITS.corners[1]) return corner;
  const aside = Math.min(CHICANE.most, long * CHICANE.aside), at = (t: number, side: number): { x: number; z: number } => ({ x: a.x + hx * long * t + hz * aside * side, z: a.z + hz * long * t - hx * aside * side });
  const first = addCorner(sketch, { corner, along: CHICANE.from }, at(CHICANE.from, 1));
  addCorner(sketch, { corner: first, along: (CHICANE.to - CHICANE.from) / (1 - CHICANE.from) }, at(CHICANE.to, -1));
  return first;
}

/** Trozo de la vuelta que ocupa una pieza, desde su sitio: lo que tiene detrás y lo que tiene delante. */
export function extentOf(piece: Piece): readonly [behind: number, ahead: number] {
  if (piece.kind === 'jump') return [RUN, FALL];
  if (piece.kind === 'gap') return [RUN, piece.length + TOUCHDOWN];
  return piece.kind === 'loop' ? [0, sizeOfLoop(piece).length] : [0, piece.length];
}

/** Lo que ya ocupan las piezas que no dejan poner otra en su sitio. Los túneles y los tramos sin muros van con cualquiera. */
function takenBy(pieces: readonly Piece[], { route, placeOf, omitted }: Compiled): (d: number, length: number) => boolean {
  const spans = pieces.filter((piece) => piece.kind !== 'open' && piece.kind !== 'tunnel' && !omitted.includes(piece)).map((piece) => { const [back, front] = extentOf(piece); return [route.wrap(placeOf(piece) - back - ELBOW), back + front + ELBOW * 2] as const; });
  return (d, length) => spans.some(([from, long]) => route.wrap(d - from) < long || route.wrap(from - d) < length);
}

/** Dónde se quiere una pieza: `d`, y si se ha dicho ese sitio y no otro o vale el primero bueno de ahí en adelante. */
export interface Wish { readonly d: number; readonly exact: boolean }

/**
 * Sitio para algo que mide eso y que no puede pisar a otra pieza ni quedar partido por la salida. Si vale cualquiera, se busca de ahí en
 * adelante: donde la pista va casi recta si lo hay cerca, si no donde se curva poco y, si tampoco, donde sea. Si se ha dicho uno, el más cercano.
 * @param suits algo más que tiene que cumplir. Se pregunta lo último, y solo si el sitio no se ha dicho
 * @returns la distancia a la salida, o nada si no lo hay
 */
function freePlace(others: readonly Piece[], compiled: Compiled, track: Track, { d: near, exact }: Wish, [behind, ahead]: readonly [number, number], suits: (d: number) => boolean = () => true): number | null {
  const { route } = compiled, f = createFrame(), { total } = route, taken = takenBy(others, compiled), long = behind + ahead;
  const most = exact ? total : total - GRID, fits = (d: number): boolean => { const from = route.wrap(d - behind); return from + long <= most && !taken(from, long); };
  if (exact) {
    for (let away = 0; away <= total / 2; away += SEARCH) for (const side of away === 0 ? [0] : [1, -1]) if (fits(near + away * side)) return route.wrap(near + away * side);
    return null;
  }
  const bends = Array.from({ length: Math.ceil(total / SEARCH) }, (_, i) => Math.abs(track.sample(track.fromPlan(Math.min(1, (i * SEARCH) / total)), f).curvature));
  const calmest = (d: number): number => { let worst = 0; for (let at = -behind; at <= ahead; at += SEARCH) worst = Math.max(worst, bends[Math.floor(route.wrap(d + at) / SEARCH)]); return worst; };
  for (const [radius, reach] of [[CALM, total / 8], [GENTLE, total / 4], [GENTLE, total], [0, total]] as const) for (let away = 0; away < reach; away += SEARCH) {
    if (fits(near + away) && (radius === 0 || calmest(near + away) < 1 / radius) && suits(route.wrap(near + away))) return route.wrap(near + away);
  }
  return null;
}

/** Radios con los que se prueba un looping, del corriente al menor. */
const LOOP_SIZES = [1350, 1200, 1050, LIMITS.loop[0]] as const;
/** Hueco entre la pista que entra en un looping y la que sale, y sitios que se miran en busca de uno en el que no se eche encima de otro tramo. */
const LOOP_ASIDE = 250, CLEAR_TRIES = 14;

/**
 * Pone un looping que ya está en la lista en una recta en la que quepa entero, sin encoger sus curvas ni pisar otra pieza y, si puede ser,
 * sin meterse en otro tramo: para eso sale por el lado que esté libre. @returns si lo hay
 */
function seatLoop(sketch: Sketch, compiled: Compiled, track: Track, loop: Extract<Piece, { kind: 'loop' }>, { d, exact }: Wish): boolean {
  const { route } = compiled, { corners, pieces } = sketch, others = pieces.filter((piece) => piece !== loop), left = compiled.omitted.length, flaws = lookOver(track).length;
  /** ¿Estorba en la parrilla? Alargar la recta de la salida también puede llevar ahí a otra pieza. */
  const queued = (piece: Piece, { route: { total }, placeOf }: Compiled): boolean => (piece.kind === 'loop' || isRamp(piece)) && placeOf(piece) + extentOf(piece)[1] > total - GRID;
  const works = (grown: Compiled): boolean => {
    if (!exact && pieces.some((piece) => queued(piece, grown) && (piece === loop || !queued(piece, compiled)))) return false;
    return grown.omitted.length <= left && !grown.radii.some((radius, i) => radius < Math.min(LIMITS.radius[0], compiled.radii[i]) - 1) && !takenBy(others, grown)(grown.placeOf(loop), extentOf(loop)[1]);
  };
  const here = route.spotAt(d), away = (spot: Spot): number => { const gap = route.wrap(route.distanceOf(spot) - d); return Math.min(gap, route.total - gap); };
  const everywhere = corners.flatMap((_, i) => [0.5, 0.25, 0.75, 0.1, 0.9].map((along): Spot => ({ corner: (here.corner + i) % corners.length, along })));
  // Donde se ha dicho y, si no, en la recta que quede más cerca, aunque haya que hacerlo algo menor; sin haberlo dicho, el de siempre en la primera que lo admita.
  const spots = exact ? [here, ...everywhere.sort((a, b) => away(a) - away(b))] : everywhere;
  /** Lo que se aparta la salida, según lo ancha que sea ahí la pista. */
  const aside = (spot: Spot): number => { const at = route.distanceOf(spot), wide = Math.max(...[-1, 0, 1].map((k) => compiled.halfAt(route.wrap(at + k * ELBOW)))); return clamp(Math.ceil((wide * 2 + LOOP_ASIDE) / 100) * 100, 1000, LIMITS.shift[1]); };
  /** De esquina a esquina no llega ni para él solo: no hace falta probarlo. */
  const short = ({ corner }: Spot): boolean => { const a = corners[corner], b = corners[(corner + 1) % corners.length]; return hypot(b.x - a.x, b.z - a.z) < sizeOfLoop(loop).advance; };
  for (const near of exact ? [true, false] : [false]) {
    let second: Partial<typeof loop> | null = null, tries = 0;
    for (const radius of LOOP_SIZES) for (const spot of near ? spots.filter((one) => one.corner === here.corner) : spots) for (const side of [1, -1]) {
      if (tries >= CLEAR_TRIES) break;
      const seat = { ...spot, radius, shift: side * aside(spot) };
      Object.assign(loop, seat);
      if (short(spot)) continue;
      const grown = compile(sketch);
      if (!works(grown)) continue;
      tries++;
      if (lookOver(buildCircuit(grown.circuit, false)).length <= flaws) return true;
      second ??= seat;
    }
    if (second) {
      Object.assign(loop, second);
      return true;
    }
  }
  return false;
}

/** Sitios en los que se prueba un salto al vacío, y lo que se separan. */
const GAP_TRIES = 14, GAP_STRIDE = 1000;

/** Dice si un salto al vacío que ya está en la lista vale en un sitio: que no se lleve por delante nada de lo pintado, que se llegue lanzado y que se pase, probado en vuelo. */
function crossable(sketch: Sketch, { route, dangling }: Compiled, gap: Extract<Piece, { kind: 'gap' }>): (d: number) => boolean {
  const failed: number[] = [];
  return (d) => {
    // Al lado de donde no se ha podido, tampoco se podrá.
    if (failed.length >= GAP_TRIES || failed.some((at) => Math.abs(at - d) < GAP_STRIDE)) return false;
    Object.assign(gap, route.spotAt(d));
    const grown = compile(sketch);
    if (grown.dangling.length > dangling.length) return false;
    const track = buildCircuit(grown.circuit, false), hole = gapNear(track, track.fromPlan(d / route.total)), good = hole !== null && reachesGap(track, hole);
    if (!good) failed.push(d);
    return good;
  };
}

/**
 * Sitios para una carretera retorcida, de mejor a peor: el radio de la curva o del cambio de rasante más cerrado que se admite, porque de
 * canto una curva levanta a la nave como una loma; si tiene que haber muros, y la pista que se deja tras un salto o una banda de salto,
 * para que quien vuela no caiga ya en ella.
 */
const TWIST_SITES = [{ radius: 12000, walls: true, after: 6000 }, { radius: 5000, walls: true, after: 6000 }, { radius: GENTLE, walls: true, after: 6000 }, { radius: GENTLE, walls: false, after: 6000 }, { radius: GENTLE, walls: false, after: 0 }] as const;

/** Dice si una carretera retorcida vale en un sitio de esos. Nunca con una banda de salto dentro, que echa fuera a la nave. */
function twistable({ route }: Compiled, track: Track, length: number, { radius, walls, after }: (typeof TWIST_SITES)[number]): (d: number) => boolean {
  const f = createFrame(), at = (d: number): number => track.fromPlan(route.wrap(d) / route.total), flights = [...track.zones.leaps.map(({ start }) => start), ...track.zones.jumps.map(({ lip }) => lip)];
  return (d) => {
    const from = at(d - after), long = track.wrap(at(d + length) - from);
    if (flights.some((s) => track.wrap(s - from) < long)) return false;
    for (let away = 0; away <= length; away += SEARCH) {
      const s = at(d + away), { curvature, rise } = track.sample(s, f);
      if (Math.max(Math.abs(curvature), Math.abs(rise)) > 1 / radius || (walls && track.isOpen(s))) return false;
    }
    return true;
  };
}

/** Cambia cómo se retuerce una carretera, y la alarga o la acorta para que siga siendo igual de brusca. Crece hasta la pieza siguiente, no más. */
export function turnTwist({ pieces }: Sketch, { route, placeOf, omitted }: Compiled, index: number, change: (twist: Twist) => void): void {
  const piece = pieces[index];
  if (piece.kind !== 'twist') return;
  const bare = (): number => smoothTwist(piece, 1) - holdOf(piece), pace = (piece.length - holdOf(piece)) / bare(), here = placeOf(piece);
  const room = Math.min(route.total - here, ...pieces.filter((one) => one !== piece && one.kind !== 'open' && one.kind !== 'tunnel' && !omitted.includes(one)).map((one) => route.wrap(placeOf(one) - extentOf(one)[0] - here) - ELBOW * 2));
  change(piece);
  const wanted = Math.round((holdOf(piece) + bare() * pace) / 100) * 100;
  piece.length = Math.min(wanted, Math.max(piece.length, room));
}

/**
 * Alarga por una de sus rectas el peralte de una curva, o lo acorta.
 * @param hold lo que se mantiene entero desde el final de su arco; nulo para que se pierda solo, como en cualquier otra
 */
export function holdLean({ corners }: Sketch, { leans }: Compiled, corner: number, side: LeanSide, hold: number | null): void {
  const now = leans[corner][side];
  if (!now || (now.room === null && hold !== null)) return;
  if (hold === null) delete corners[corner][side];
  else corners[corner][side] = { hold: clamp(Math.round(hold), 0, Math.floor(now.room ?? 0)), ease: corners[corner][side]?.ease ?? null };
}
/** Cambia en cuánto se endereza un peralte alargado. Con lo que pide para ser suave, seguirá siéndolo aunque cambien el peralte o el ancho. */
export function easeLean({ corners }: Sketch, { leans }: Compiled, corner: number, side: LeanSide, ease: number): void {
  const lean = corners[corner][side], now = leans[corner][side];
  if (!lean || !now) return;
  lean.hold = Math.round(now.hold);
  lean.ease = Math.abs(ease - now.smooth) < SMOOTH_ENOUGH ? null : Math.max(Math.round(ease), Math.ceil(now.smooth * QUICKEST));
}

/** Lo pintado que se queda sin calzada al poner un salto al vacío pasa a justo antes de su rampa. */
function makeWay(sketch: Sketch, { dangling: before }: Compiled, gap: Extract<Piece, { kind: 'gap' }>): void {
  const { route, dangling, placeOf } = compile(sketch);
  let at = placeOf(gap) - RUN - ELBOW;
  for (const item of dangling) if (!before.includes(item)) {
    at -= item.length;
    Object.assign(item, route.spotAt(at));
    at -= ELBOW;
  }
}

/** Cambia un salto corriente por uno al vacío, o al revés. Al quitarle la pista de detrás, la rampa se levanta lo que haga falta para pasar. */
export function turnRamp(sketch: Sketch, compiled: Compiled, index: number): void {
  const piece = sketch.pieces[index];
  if (!isRamp(piece)) return;
  const { corner, along, rise, drop } = piece;
  if (piece.kind === 'gap') {
    sketch.pieces[index] = { corner, along, kind: 'jump', rise, drop };
    return;
  }
  const gap: Extract<Piece, { kind: 'gap' }> = { corner, along, kind: 'gap', rise: Math.max(rise, HOLLOW.rise), drop, length: HOLLOW.length };
  sketch.pieces[index] = gap;
  makeWay(sketch, compiled, gap);
}

/** El vacío de la pista hecha cuyo filo está más cerca de un sitio. */
export function gapNear(track: Track, s: number): TrackSpan | null {
  const away = ({ start }: TrackSpan): number => Math.min(track.wrap(start - s), track.wrap(s - start));
  return track.zones.gaps.reduce<TrackSpan | null>((best, one) => (best && away(best) <= away(one) ? best : one), null);
}

/**
 * Añade una pieza donde se quiere o, si ahí no puede ir, en el sitio más cercano en el que quepa. Las que se estiran se acortan si hace falta.
 * @returns cuál es, o -1 si no hay sitio para ella en toda la pista: entonces no se añade nada
 */
export function addPiece(sketch: Sketch, compiled: Compiled, track: Track, kind: PieceKind, wish: Wish): number {
  const { route } = compiled, { pieces } = sketch;
  if (pieces.length >= LIMITS.things[1]) return -1;
  const piece = newPiece(kind, route.spotAt(wish.d), compiled.halfAt(wish.d)), others = [...pieces], last = pieces.push(piece) - 1;
  if (piece.kind === 'open' || piece.kind === 'tunnel') return last;
  if (piece.kind === 'loop') {
    if (seatLoop(sketch, compiled, track, piece, wish)) return last;
  } else if (piece.kind === 'gap') {
    const extent = extentOf(piece), at = (wish.exact ? null : freePlace(others, compiled, track, wish, extent, crossable(sketch, compiled, piece))) ?? freePlace(others, compiled, track, wish, extent);
    if (at !== null) {
      Object.assign(piece, route.spotAt(at));
      makeWay(sketch, compiled, piece);
      return last;
    }
  } else {
    // Si se ha dicho dónde, antes más corta ahí que entera en otra parte.
    const shortest = piece.kind === 'twist' ? piece.length * SNUG_TWIST : lengthRange(kind)?.[0] ?? 0, sizes = 'length' in piece ? [piece.length, (piece.length + shortest) / 2, shortest] : [0];
    const seat = (length: number, suits?: (d: number) => boolean): number | null => { if ('length' in piece) piece.length = length; return freePlace(others, compiled, track, wish, extentOf(piece), suits); };
    // Una carretera retorcida, antes más corta en un sitio bueno que entera en uno malo.
    if (piece.kind === 'twist' && !wish.exact) for (const site of TWIST_SITES) for (const length of sizes) {
      const at = seat(length, twistable(compiled, track, length, site));
      if (at !== null) { Object.assign(piece, route.spotAt(at)); return last; }
    }
    const tries = sizes.map((length) => ({ length, at: seat(length) })).filter((one): one is { length: number; at: number } => one.at !== null);
    const gap = ({ at }: { at: number }): number => (wish.exact ? Math.min(route.wrap(at - wish.d), route.wrap(wish.d - at)) : 0), best = tries.reduce<(typeof tries)[number] | null>((one, other) => (one && gap(one) <= gap(other) ? one : other), null);
    if (best) {
      if ('length' in piece) piece.length = best.length;
      Object.assign(piece, route.spotAt(best.at));
      return last;
    }
  }
  pieces.pop();
  return -1;
}

/** Medidas de un salto al vacío nuevo: cualquier nave lo pasa desde unos 600 km/h. */
export const HOLLOW = { rise: 260, drop: 0, length: 1400 } as const;

/** Carretera retorcida nueva: una vuelta entera, que se corre a cualquier velocidad por cualquier carril. Donde no cabe, algo más corta, y entonces por los bordes hay que ir con cuidado. */
const TWIST = { turn: 360, on: true, hold: 0, length: 9000 } as const, SNUG_TWIST = 0.65;

/** Pieza nueva de cada clase, con medidas corrientes. Los saltos no bajan nada: así la pista de detrás no cambia de altura. */
function newPiece(kind: PieceKind, spot: Spot, half: number): Piece {
  switch (kind) {
    case 'jump': return { ...spot, kind, rise: 150, drop: 0 };
    case 'gap': return { ...spot, kind, ...HOLLOW };
    case 'loop': return { ...spot, kind, radius: 1350, shift: 1000 };
    case 'twist': return { ...spot, kind, ...TWIST, length: Math.max(TWIST.length, Math.ceil(smoothTwist({ ...TWIST }, half) / 500) * 500) };
    case 'tunnel': return { ...spot, kind, length: 5000 };
    case 'open': return { ...spot, kind, length: 3000 };
    default: return { ...spot, kind, length: kind === 'half pipe' ? 8000 : 9000, half: SECTIONS[kind].half };
  }
}

const ITEMS: Readonly<Record<ItemKind, Omit<Item, keyof Spot | 'kind'>>> = {
  boost: { length: PAD.length, lateral: 0, half: PAD.halfWidth }, leap: { length: LIMITS.leap[0], lateral: 0, half: 130 }, energy: { length: 3000, lateral: LIMITS.lateral[1], half: PIT.halfWidth },
  ice: { length: 1600, lateral: 0, half: 160 }, mud: { length: 1000, lateral: 0, half: 130 },
};
export const newItem = (kind: ItemKind, spot: Spot): Item => ({ kind, ...ITEMS[kind], ...spot });

/** Semiancho de una banda de salto que deja sitio para rodearla, respecto al de la calzada, y lo más que mide sola. */
const BAND_SHARE = 0.42, BAND_HALF = 170, BAND_EDGE = 14;
/** Hasta dónde se busca un atajo para una banda nueva, de lo que hay cogido en adelante. */
const BAND_SEARCH = 14000;
/** Sitios en los que se prueba volando, de los que parecen valer. */
const BAND_TRIES = 6;

/**
 * Sitio para una banda de salto: el primero, a partir de `near`, desde el que se llega volando a un tramo de más adelante, y el lado de la
 * calzada en el que tiene que ir. @param reach hasta dónde se busca, hacia atrás si es negativo; con 0, solo se mira qué lado vale
 * @param sides los lados que se admiten: 1 el izquierdo, -1 el derecho
 * @returns nada si no hay ninguno
 */
export function findShortcut({ route, halfAt }: Compiled, track: Track, near: number, reach = BAND_SEARCH, sides: readonly number[] = [1, -1]): { readonly d: number; readonly lateral: number; readonly half: number } | null {
  let tried = 0;
  for (let away = 0; away <= Math.min(Math.abs(reach), route.total) && tried < BAND_TRIES; away += SEARCH) {
    const d = route.wrap(near + away * (Math.sign(reach) || 1)), wide = halfAt(d), half = Math.min(BAND_HALF, wide * BAND_SHARE), lateral = wide - half - BAND_EDGE;
    for (const side of sides) {
      const pad = { start: track.fromPlan(d / route.total), length: LIMITS.leap[0], lateral: side * lateral, halfWidth: half, landing: null }, found = track.isTwisted(pad.start) ? [] : sightings(track, pad);
      if (found.length === 0) continue;
      tried++;
      if (aimLeap(track, pad, found)) return { d, lateral: side * lateral, half };
    }
  }
  return null;
}

/** Deja cada valor dentro de lo que se admite. Los sitios, de una esquina que exista. */
export function tidy(sketch: Sketch): void {
  const within = (value: number, [least, most]: readonly [number, number]): number => clamp(value, least, most);
  for (const spot of [sketch.start, ...sketch.heights, ...sketch.widths, ...sketch.pieces, ...sketch.items]) {
    spot.corner = clamp(Math.trunc(spot.corner), 0, sketch.corners.length - 1);
    spot.along = clamp(spot.along, 0, 1);
  }
  sketch.bank = within(sketch.bank, LIMITS.bank);
  sketch.corners.forEach((corner: Bend) => {
    corner.x = within(corner.x, LIMITS.reach);
    corner.z = within(corner.z, LIMITS.reach);
    corner.radius = within(corner.radius, LIMITS.radius);
    if (corner.bank !== null) corner.bank = within(corner.bank, LIMITS.bank);
    else delete corner.firm;
    for (const side of LEANS) {
      const lean = corner[side];
      if (!lean) continue;
      lean.hold = within(lean.hold, LIMITS.lean);
      if (lean.ease !== null) lean.ease = within(lean.ease, LIMITS.ease);
    }
  });
  for (const rise of sketch.heights) rise.y = within(rise.y, LIMITS.y);
  for (const breadth of sketch.widths) breadth.half = within(breadth.half, LIMITS.half);
  for (const piece of sketch.pieces) {
    if (piece.kind === 'loop') {
      piece.radius = within(piece.radius, LIMITS.loop);
      piece.shift = within(piece.shift, LIMITS.shift);
    } else if (isRamp(piece)) {
      piece.rise = within(piece.rise, LIMITS.rise);
      piece.drop = within(piece.drop, LIMITS.drop);
      if (piece.kind === 'gap') piece.length = within(piece.length, LIMITS.gap);
    } else if (piece.kind === 'twist') {
      piece.turn = within(Math.round(piece.turn), LIMITS.turn) || TURN_STEP;
      piece.hold = within(piece.hold, LIMITS.hold);
      // Girar más, o quedarse más rato, la alarga.
      piece.length = within(piece.length, [leastTwist(piece), LIMITS.twist[1]]);
    } else {
      piece.length = within(piece.length, lengthRange(piece.kind) ?? [0, 0]);
      if (isRound(piece)) piece.half = within(piece.half, roundRange(piece.kind));
    }
  }
  for (const item of sketch.items) {
    item.length = within(item.length, lengthRange(item.kind) ?? [0, 0]);
    item.lateral = within(item.lateral, LIMITS.lateral);
    item.half = within(item.half, LIMITS.spot);
  }
}
