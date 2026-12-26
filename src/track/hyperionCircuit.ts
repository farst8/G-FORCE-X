import * as exact from '../math/exact';
import type { CircuitSpec, GroundSpec, Profile, ZoneSpec } from './circuitBuilder';
import { profileAt } from './circuitBuilder';
import { Pen } from './pen';

const DEG = Math.PI / 180;

/** Lo recorrido en planta al llegar a cada sitio. */
type Marks = Record<'fork' | 'lip' | 'mouth' | 'curve' | 'curveEnd' | 'open' | 'merge' | 'plaza' | 'glass' | 'helix' | 'between' | 'second' | 'glassEnd' | 'climb' | 'takeoff' | 'crossing' | 'landing' | 'sweep' | 'west' | 'hairpin' | 'home', number>;

/** Rumbo con el que se cruza por encima de la salida, a dónde cae ese cruce y lo que mide la recta por detrás de la línea. */
const CROSS = { heading: 112 * DEG, x: 1800 } as const;
const PIER = 4300;
/** Radio de cada giro del tubo transparente. */
const HELIX = 1500;
const SWEEP = 2100, HAIRPIN = 2400;
/** Del cruce a donde empieza a girar: lo justo para que la horquilla acabe en la recta de salida. */
const PAST = (2 * HAIRPIN - SWEEP * (1 + exact.cos(CROSS.heading))) / exact.sin(CROSS.heading);

/** @param front de la salida a la bifurcación; @param radius curva del tubo; @param west recta de antes de la horquilla */
function draw(front: number, radius: number, west: number): { readonly pen: Pen; readonly at: Marks; readonly over: { readonly x: number; readonly z: number }; readonly hearts: readonly [ReturnType<Pen['pivot']>, ReturnType<Pen['pivot']>, ReturnType<Pen['pivot']>] } {
  const pen = new Pen(0, 0, 0), at = {} as Marks, mark = (name: keyof Marks): void => { at[name] = pen.drawn; };
  pen.straight(front);
  mark('fork');
  pen.straight(2300);
  mark('lip');
  pen.straight(1500);
  mark('mouth');
  pen.straight(4000);
  mark('curve');
  const curve = pen.pivot(-radius);
  pen.turn(radius, -180 * DEG);
  mark('curveEnd');
  pen.straight(500);
  mark('open');
  pen.straight(2700);
  mark('merge');
  pen.straight(2000);
  mark('plaza');
  pen.straight(4900);
  mark('glass');
  pen.straight(1300);
  mark('helix');
  const first = pen.pivot(-HELIX);
  pen.turn(HELIX, CROSS.heading - 180 * DEG - 360 * DEG);
  mark('between');
  pen.straight(2300);
  mark('second');
  const second = pen.pivot(-HELIX);
  pen.turn(HELIX, -360 * DEG);
  mark('glassEnd');
  pen.straight(2000);
  mark('climb');
  pen.straight(5200);
  mark('takeoff');
  pen.straight(1000);
  mark('crossing');
  const over = { x: pen.pos.x, z: pen.pos.z };
  pen.straight(1300);
  mark('landing');
  pen.straight(PAST - 1300);
  mark('sweep');
  pen.turn(SWEEP, 180 * DEG - CROSS.heading);
  mark('west');
  pen.straight(west);
  mark('hairpin');
  pen.turn(HAIRPIN, 180 * DEG);
  mark('home');
  pen.straight(PIER);
  return { pen, at, over, hearts: [curve, first, second] };
}

/** El radio de la curva lleva el cruce justo encima de la recta de salida, la recta de salida lo pone donde toca, y la del oeste cierra. */
function closed(): ReturnType<typeof draw> {
  const radius = 3400 - draw(0, 3400, 0).over.z / 2, front = CROSS.x - draw(0, radius, 0).over.x;
  return draw(front, radius, draw(front, radius, 0).pen.pos.x);
}
const { pen, at: AT, hearts } = closed();
export const HYPERION_MARKS = AT;
/** Los centros de la gran curva y de los dos sacacorchos, y el radio de estos. */
export const HYPERION_HEARTS = { curve: hearts[0], helices: [hearts[1], hearts[2]], helix: HELIX } as const;
const LAP = pen.drawn;
export const hyperionPart = (d: number): number => d / LAP;
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

const PIPE = Math.PI * 2;
/** El cilindro: radio por dentro, grosor de su pared y media anchura desplegada. */
export const TWIN = { radius: 420, wall: 60 } as const;
const INSIDE = TWIN.radius * Math.PI;
/** Alturas: el suelo del tubo a la entrada y a la salida, la explanada, el fondo de los sacacorchos y el filo del salto final. */
const FLOOR = -830, FLOOR_END = -520, PLAZA = -900, BOTTOM = -2500, TAKEOFF = 420, LANDED = 360;
/** Media anchura de la calzada donde se bifurca, y de cada una de sus dos rampas. */
const FORK = 460, LANE = 230;
/** Media anchura desplegada del tubo transparente. */
const GLASS = 1050;
const PLAZA_HALF = 1150;

/** Ángulo al que va la calzada de fuera, desde lo más alto del cilindro hacia el interior de la curva. */
const LEAN = 38 * DEG;
const outer = TWIN.radius + TWIN.wall;
const SIDE = {
  from: AT.fork, solid: AT.lip, to: AT.merge,
  aside: by([[0, -LANE], [AT.lip, -LANE], [AT.mouth - 480, -exact.sin(22 * DEG) * outer], [AT.mouth + 1500, -exact.sin(22 * DEG) * outer], [AT.curve + 1500, -exact.sin(LEAN) * outer], [AT.open - 500, -exact.sin(LEAN) * outer], [AT.open + 900, -960], [AT.merge - 1000, -960], [AT.merge, -720], [LAP, -720]]),
  lift: by([[0, 0], [AT.fork + 500, 0], [AT.lip, 340], [AT.mouth - 480, TWIN.radius + exact.cos(22 * DEG) * outer + 80], [AT.mouth + 300, TWIN.radius + exact.cos(22 * DEG) * outer + 40], [AT.mouth + 1500, TWIN.radius + exact.cos(22 * DEG) * outer], [AT.curve + 1500, TWIN.radius + exact.cos(LEAN) * outer], [AT.open + 100, TWIN.radius + exact.cos(LEAN) * outer], [AT.open + 1500, 430], [AT.merge - 800, 330], [AT.merge, 410], [LAP, 410]]),
  roll: by([[0, 0], [AT.lip, 0], [AT.mouth - 480, -22 * DEG], [AT.mouth + 1500, -22 * DEG], [AT.curve + 1500, -LEAN], [AT.open - 500, -LEAN], [AT.open + 1100, 0], [LAP, 0]]),
  halfWidth: by([[0, LANE - 5], [AT.lip, LANE - 5], [AT.mouth - 480, 500], [AT.open - 700, 500], [AT.open + 300, 300], [LAP, 300]]),
  bend: by([[0, 0], [AT.lip, 0], [AT.mouth - 480, -1000 / outer], [AT.open - 700, -1000 / outer], [AT.open + 300, 0], [LAP, 0]]),
};

/** La explanada, en damero: cada fila tiene un hueco por el que pasar limpio, y nunca es el mismo. */
const LANES = [-840, -280, 280, 840] as const;
const PATCHES: readonly GroundSpec[] = [[0, 2, 3], [1, 0, 2], [3, 1, 0], [2, 3, 1]].flatMap(([ice, mud, more], row) => [[ice, 'ice'], [mud, 'mud'], [more, 'ice']].map(([lane, kind]) => (
  { at: (AT.plaza + 900 + row * 900) / LAP, length: 640, lateral: LANES[lane as number], halfWidth: 235, kind: kind as GroundSpec['kind'] })));

/** Tramos del tubo transparente sin su mitad de abajo. */
const HOLES: readonly (readonly [number, number])[] = [[AT.helix + 3000, 1700], [AT.helix + 6400, 1700], [AT.between - 1000, 1900], [AT.second + 2200, 1700], [AT.second + 5400, 1700]];
export const HYPERION_HOLES = HOLES;

export const HYPERION_CIRCUIT: CircuitSpec = {
  corners: { drawn: pen.points },
  startAt: 0,
  heights: by([[0, 0], [AT.lip + 60, 0], [AT.mouth - 520, FLOOR], [AT.curve, FLOOR], [AT.open, FLOOR_END], [AT.merge, FLOOR_END], [AT.plaza - 300, PLAZA], [AT.helix - 200, PLAZA], [AT.glassEnd + 300, BOTTOM], [AT.climb + 200, BOTTOM], [AT.takeoff - 100, TAKEOFF], [AT.takeoff + 1000, TAKEOFF], [AT.landing + 100, LANDED], [AT.west, LANDED], [AT.home, 0], [LAP, 0]]),
  halfWidths: by([[0, 420], [AT.fork - 1500, FORK], [AT.lip, FORK], [AT.mouth - 500, FORK], [AT.mouth - 200, INSIDE + 60], [AT.mouth + 500, INSIDE], [AT.open + 1100, INSIDE], [AT.merge - 700, 420], [AT.merge, 400], [AT.plaza - 200, PLAZA_HALF], [AT.glass - 300, PLAZA_HALF], [AT.helix - 100, GLASS], [AT.glassEnd + 700, GLASS], [AT.climb, 440], [AT.takeoff, 400], [AT.landing, 620], [AT.sweep + 900, 520], [AT.home, 500], [AT.home + 1800, 420], [LAP, 420]]),
  bends: by([[0, 0], [AT.mouth - 500, 0], [AT.mouth - 200, PIPE], [AT.open + 1100, PIPE], [AT.merge - 700, 0], [AT.glass - 300, 0], [AT.helix - 100, PIPE], [AT.glassEnd + 700, PIPE], [AT.climb, 0], [LAP, 0]]),
  maxBank: 0,
  banks: by([[0, 0], [AT.sweep - 600, 0], [AT.sweep + 700, 60 * DEG], [AT.home - 1000, 60 * DEG], [AT.home + 900, 0], [LAP, 0]]),
  jumps: [
    { at: AT.lip / LAP, run: 800, rise: 60, fall: 1420, drop: 0, hollow: true, aim: 2600 },
    { at: AT.merge / LAP, run: 700, rise: 90, fall: 1900, drop: 0, hollow: true },
    { at: AT.takeoff / LAP, run: 1500, rise: 240, fall: 2250, drop: 0, hollow: true },
  ],
  pull: 0.04,
  byPlan: true,
  tight: true,
  boostPads: [
    ...[0.14, 0.36, 0.58, 0.8].map((t, i) => pad(AT.mouth + t * (AT.open - AT.mouth), (i % 2 ? 1 : -1) * (INSIDE - 90), 80)),
    pad(AT.plaza + 4500, 0, 225), pad(AT.climb + 1500, 0, 90), pad(AT.home + 1500, 0, 84),
  ],
  pits: [{ at: (AT.mouth + 1800) / LAP, length: AT.curveEnd - AT.mouth - 2600, lateral: 0, halfWidth: 150 }],
  grounds: PATCHES,
  open: [],
  holes: HOLES.map(([at, length]) => ({ at: at / LAP, length, lateral: 0, halfWidth: GLASS / 2 })),
  // Desde que empieza a cerrarse: quien pasa por encima no puede acabar dentro.
  shells: [[(AT.mouth - 520) / LAP, (AT.merge - 700) / LAP]],
  glass: [[(AT.helix - 100) / LAP, (AT.glassEnd + 700) / LAP]],
  side: {
    from: AT.fork / LAP, solid: AT.lip / LAP, to: AT.merge / LAP, lanes: [LANE, -LANE],
    shape: (at) => ({ aside: profileAt(SIDE.aside, at), lift: profileAt(SIDE.lift, at), roll: profileAt(SIDE.roll, at), halfWidth: profileAt(SIDE.halfWidth, at), bend: profileAt(SIDE.bend, at) }),
    boostPads: Array.from({ length: 7 }, (_, i) => pad(AT.mouth + 2600 + (i * (AT.open - AT.mouth - 3600)) / 6, 0, 80)),
    gaps: [[AT.lip / LAP, (AT.mouth - 400) / LAP, (AT.mouth + 1100) / LAP]],
    open: [[AT.lip / LAP, AT.merge / LAP]],
  },
  clearance: 1500,
};
