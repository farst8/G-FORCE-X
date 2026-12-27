import type { CircuitSpec, PlungeSpec, Profile, ZoneSpec } from './circuitBuilder';
import { plungeReach } from './circuitBuilder';
import { Pen } from './pen';

const DEG = Math.PI / 180;
/** El picado de la salida: 35 grados justos, con la ceja lo bastante abierta para bajar pegado. */
const DIVE: Omit<PlungeSpec, 'at'> = { drop: 1700, brow: 2700, foot: 3000, angle: 35 * DEG };
/** Alturas: fondo del picado, boca de salida del tubo, final del cilindro, y la recta de salida es el cero. */
const LOW = -DIVE.drop, HIGH = 2500, OVER = 1150;

/** Lo recorrido en planta, loopings aparte, al llegar a cada sitio. */
type Marks = Record<'dive' | 'loop' | 'loopEnd' | 'tube' | 'lip' | 'back' | 'coil' | 'coilEnd' | 'south' | 'crossing' | 'west' | 'last' | 'home', number>;

/** El looping sale por el lado, lo bastante apartado para que la bajada no se meta en la subida ni con los muros. */
const LOOP = 1500, SHIFT = 1200;
const TUBE_TURN = 4600;
const COIL = { radius: 4000, angle: 46 * DEG } as const;
/** Radios de la vuelta a casa: el giro hacia el sur, el que lleva al oeste y la curva peraltada. */
const HOME = [2700, 2500, 2050] as const;
/** Dónde cruza boca abajo la recta de salida (por delante de la parrilla: se ve nada más arrancar) y lo que mide esa recta por detrás de la línea. */
const CROSSING = 1300, PIER = 7800;

/** @param run recta que sigue al looping; @param south la que cruza por encima de la salida; @param west la de antes de la última curva */
function draw(run: number, south: number, west: number): { readonly pen: Pen; readonly at: Marks; readonly heart: ReturnType<Pen['pivot']> } {
  const pen = new Pen(0, 0, 0), at = {} as Marks, mark = (name: keyof Marks): void => { at[name] = pen.drawn; };
  pen.straight(3300);
  mark('dive');
  pen.straight(plungeReach(DIVE) + 500);
  mark('loop');
  pen.loop(LOOP, SHIFT);
  mark('loopEnd');
  pen.straight(Math.min(2600, run));
  mark('tube');
  pen.straight(Math.max(0, run - 2600));
  const heart = pen.pivot(TUBE_TURN);
  pen.turn(TUBE_TURN, 180 * DEG);
  pen.straight(1500);
  mark('lip');
  pen.straight(4600);
  mark('back');
  pen.turn(COIL.radius, COIL.angle);
  mark('coil');
  pen.turn(COIL.radius, -2 * COIL.angle).turn(COIL.radius, COIL.angle);
  mark('coilEnd');
  pen.straight(700).turn(HOME[0], 90 * DEG);
  mark('south');
  pen.straight(south);
  mark('crossing');
  pen.turn(HOME[1], -90 * DEG);
  mark('west');
  pen.straight(west);
  mark('last');
  pen.turn(HOME[2], -180 * DEG);
  mark('home');
  pen.straight(PIER);
  return { pen, at, heart };
}

/** Las rectas que quedaban libres se estiran lo justo para cruzar la salida donde toca y acabar donde se empezó. */
function closed(): ReturnType<typeof draw> {
  const { pos: { x, z } } = draw(0, 0, 0).pen;
  // Sin estirar nada se cruza en x + PIER + HOME[1] y se acaba en (x, z): la primera recta corre la vuelta al este, y las otras dos la cierran.
  const west = PIER + CROSSING - HOME[1], run = west - x;
  return draw(run, -z, west);
}
const { pen, at: AT, heart } = closed();
export const VORTEX_MARKS = AT;
/** El centro de la gran curva del tubo, y su radio. */
export const VORTEX_HEART = { ...heart, radius: TUBE_TURN };
const LAP = pen.drawn;
export const vortexPart = (d: number): number => d / LAP;
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

/** De boca abajo a tumbado 75 grados hacia el interior de la última curva, en vueltas de tonel. */
const WALL = 1 - 75 / 360;
const PIPE = Math.PI * 2;
const BARREL = -Math.PI * 2;
/** Media anchura desplegada del tubo y del cilindro. */
const INSIDE = 1000, OUTSIDE = 1300;
/** Donde el tubo está ya cerrado, y donde el cilindro está ya entero. */
const CLOSED = [AT.tube + 900, AT.lip - 2900] as const;
const ROUND = [AT.lip + 3000, AT.coilEnd - 1500] as const;
export const VORTEX_TUBE = CLOSED;
export const VORTEX_BARREL = ROUND;

/** Turbos en espiral alrededor del cilindro: dos vueltas enteras a lo largo de la ese. */
const SPIRAL = 11, PANELS = 7;
const around = (turns: number): number => { const t = turns - Math.round(turns); return t * 2 * OUTSIDE; };
const spiralAt = (i: number): number => ROUND[0] + 700 + (i * (ROUND[1] - ROUND[0] - 1700)) / (SPIRAL - 1);

export const VORTEX_CIRCUIT: CircuitSpec = {
  corners: { drawn: pen.points },
  startAt: 0,
  heights: by([[0, 0], [AT.tube, 0], [AT.lip - 900, HIGH - LOW], [AT.lip + 2600, HIGH - LOW - 350], [AT.coilEnd, OVER - LOW], [AT.crossing, OVER - LOW], [AT.home + 300, -LOW], [LAP, -LOW]]),
  halfWidths: by([[0, 380], [AT.loop - 1500, 380], [AT.loop, 460], [AT.loopEnd, 460], [AT.tube - 200, 420], [CLOSED[0], INSIDE], [CLOSED[1], INSIDE], [AT.lip - 1300, 380], [AT.lip, 360], [AT.lip + 1700, 460], [ROUND[0], OUTSIDE], [ROUND[1], OUTSIDE], [AT.coilEnd + 400, 420], [AT.crossing, 420], [AT.west, 440], [AT.home, 440], [AT.home + 2500, 380], [LAP, 380]]),
  bends: by([[0, 0], [AT.tube - 200, 0], [CLOSED[0], PIPE], [CLOSED[1], PIPE], [AT.lip - 1300, 0], [AT.lip + 1700, 0], [ROUND[0], BARREL], [ROUND[1], BARREL], [AT.coilEnd + 400, 0], [LAP, 0]]),
  maxBank: 0,
  // Media vuelta de tonel para ponerse boca abajo, y la otra media acaba en la meta: por el camino queda el peralte de 75 grados de la última curva.
  roll: by([[0, 0], [AT.south - 1200, 0], [AT.south + 3600, 0.5], [AT.crossing + 500, 0.5], [AT.west - 500, WALL], [AT.home - 1100, WALL], [AT.home + 1300, 1], [LAP, 1]]),
  plunges: [{ at: AT.dive / LAP, ...DIVE }],
  jumps: [{ at: AT.lip / LAP, run: 1100, rise: 170, fall: 1500, drop: 0, hollow: true }],
  pull: 0.04,
  byPlan: true,
  boostPads: [
    pad(AT.dive + 1250, 150, 80), pad(AT.dive + 2250, -150, 80),
    // En el techo del tubo: el suelo es de hielo.
    ...[0.1, 0.46, 0.82].map((t, i) => pad(CLOSED[0] + t * (CLOSED[1] - CLOSED[0]), i % 2 ? INSIDE - 100 : 100 - INSIDE, 80)),
    pad(AT.lip - 900, 0, 80),
    // En espiral, tres por vuelta; las minas van por la espiral de enfrente.
    ...Array.from({ length: PANELS }, (_, i) => (i * (SPIRAL - 1)) / (PANELS - 1)).map((i) => pad(spiralAt(i), around(i / 5), 80)),
    pad(AT.south + 4200, 0, 84), pad(AT.home + 2600, 0, 80),
  ],
  pits: [{ at: ((AT.loop + AT.loopEnd) / 2 - 600) / LAP, length: 1200, lateral: 0, halfWidth: 110 }, { at: (AT.home + 4300) / LAP, length: 2600, lateral: 290, halfWidth: 75 }],
  grounds: [0.04, 0.26, 0.48, 0.7].map((t, i) => ({ at: (CLOSED[0] + t * (CLOSED[1] - CLOSED[0])) / LAP, length: 2600, lateral: i % 2 ? -90 : 90, halfWidth: 360, kind: 'ice' as const })),
  // La otra hélice, media vuelta por detrás de la de los turbos: quien la sigue no pisa ninguna.
  mines: Array.from({ length: SPIRAL * 2 - 2 }, (_, i) => [spiralAt(i / 2) / LAP, around(i / 10 + 0.5)] as const),
  open: [[AT.coilEnd / LAP, (AT.home + 600) / LAP]],
  clearance: 1500,
};
