import * as exact from '../math/exact';
import type { CircuitSpec, Profile, ZoneSpec } from './circuitBuilder';
import { Pen } from './pen';

/** Una rueda de pie: radio de su suelo, que es la cara de dentro, y altura del eje sobre el muelle de abajo. Su centro es el origen en planta. */
export const WHEEL = { radius: 6000, height: 6000 } as const;
/** El doblez con el que se deja el aro para entrar en el radio, y el ángulo del aro en el que empieza para salir derecho hacia el eje. */
const ELBOW = 1500;
const LEAVE = Math.PI * 2 - exact.acos(-ELBOW / (WHEEL.radius - ELBOW));
const DEG = Math.PI / 180;

/** El picado que baja del extremo del eje a la altura del muelle. */
const DIVE = { brow: 3600, foot: 2400, angle: 50 * DEG } as const;
const FALL = (WHEEL.height - (DIVE.brow + DIVE.foot) * (1 - exact.cos(DIVE.angle))) / exact.sin(DIVE.angle);

/** Lo recorrido al llegar a cada sitio. */
type Marks = Record<'rim' | 'elbow' | 'hub' | 'axle' | 'end' | 'dive' | 'foot' | 'yard' | 'bay' | 'home', number>;

/** @param pier recta del muelle que falta por detrás de la salida; @param reach lo que avanza la recta del patio */
function draw(pier: number, reach: number): { readonly pen: Pen; readonly at: Marks; readonly ring: readonly [number, number] } {
  const pen = new Pen(-4600, 0, 0), at = {} as Marks, mark = (name: keyof Marks): void => { at[name] = pen.drawn; };
  pen.straight(4600);
  mark('rim');
  const first = pen.points.length;
  pen.climb(WHEEL.radius, LEAVE, { waves: 3, reach: 620 });
  const ring = [first, pen.points.length - 1] as const;
  mark('elbow');
  pen.climb(ELBOW, Math.PI * 2 - LEAVE).straight((WHEEL.radius - ELBOW) * exact.sin(Math.PI * 2 - LEAVE) - 1400);
  mark('hub');
  pen.turn(1400, 90 * DEG);
  mark('axle');
  pen.straight(9600);
  mark('end');
  pen.turn(1900, 90 * DEG).straight(1300);
  mark('dive');
  pen.climb(DIVE.brow, -DIVE.angle).straight(FALL).climb(DIVE.foot, DIVE.angle);
  mark('foot');
  pen.straight(900).turn(1700, 90 * DEG);
  mark('yard');
  pen.straight(reach);
  mark('bay');
  pen.turn(1300, -60 * DEG).straight(700).turn(1300, 120 * DEG).straight(900).turn(1900, 30 * DEG);
  mark('home');
  pen.straight(pier);
  return { pen, at, ring };
}

/** Las dos rectas que quedaban libres se estiran lo justo para acabar donde se empezó. */
function closed(): ReturnType<typeof draw> {
  const { pen: { pos } } = draw(0, 0);
  return draw(-4600 - pos.x, -pos.z);
}
const { pen, at: AT, ring: RING } = closed();
export const STARWHEEL_MARKS = AT;
const LAP = pen.drawn;
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

const TUBE = Math.PI * 2;
const AXLE = -Math.PI * 2;
/** Lo recorrido al llegar a cada ángulo del aro, y a tantas unidades del principio del eje. */
const rim = (degrees: number): number => pen.along(RING[0], RING[1], (degrees * DEG) / LEAVE);
const axle = (d: number): number => AT.axle + d;
/** Para el decorado: fracción de vuelta a la que se llega a un ángulo del aro, o a una distancia del trazo. */
export const rimPart = (degrees: number): number => rim(degrees) / LAP;
export const wheelPart = (d: number): number => d / LAP;

/** Los mamparos que separan los sectores del aro, en grados: ahí la calzada se estrecha. */
export const BULKHEADS = [62, 128, 194] as const;
const WAIST = 270;
/** Lo que dura cada estrechamiento, y las anchuras de los sectores: el muelle, el parque, los talleres y el observatorio, que no tiene muros. */
const NARROW = 750;
const SECTORS = [380, 620, 460, 560] as const;
const widths: Profile = SECTORS.flatMap((wide, i): Profile => [
  ...(i > 0 ? [[rim(BULKHEADS[i - 1]) + NARROW, wide] as const] : []),
  ...(i < BULKHEADS.length ? [[rim(BULKHEADS[i]) - NARROW, wide] as const, [rim(BULKHEADS[i]) - 200, WAIST] as const, [rim(BULKHEADS[i]) + 200, WAIST] as const] : []),
]);
/** El observatorio, boca abajo y sin muros: por los lados solo hay planeta. */
export const GALLERY = [204, 236] as const;
const OPEN = [rim(GALLERY[0]), rim(GALLERY[1])] as const;

/** La cuesta que salta el hangar, en la recta del patio. */
export const HANGAR = AT.yard + 2500;

export const STARWHEEL_CIRCUIT: CircuitSpec = {
  corners: { drawn: pen.points },
  startAt: 0,
  heights: [[0, 0], [1, 0]],
  halfWidths: by([
    [0, 340], [AT.rim, 340], [AT.rim + 1500, SECTORS[0]], ...widths, [AT.elbow - 1800, SECTORS[3]], [AT.elbow, 760], [AT.hub - 900, 760], [AT.hub + 600, 380], [AT.axle, 380],
    [axle(2200), 1180], [AT.end - 2300, 1180], [AT.end, 380], [AT.dive, 340], [AT.foot, 420], [AT.yard, 340], [HANGAR - 200, 320], [HANGAR + 1700, 600], [HANGAR + 3000, 520], [AT.bay, 360], [LAP, 340],
  ]),
  bends: by([[0, 0], [AT.elbow - 1800, 0], [AT.elbow, TUBE], [AT.hub - 900, TUBE], [AT.hub + 600, 0], [AT.axle, 0], [axle(2200), AXLE], [AT.end - 2300, AXLE], [AT.end - 200, 0], [LAP, 0]]),
  maxBank: 0,
  // Tumbadas, las que se cogen lanzado: la del cubo, la del extremo del eje y la que recoge el picado. En las del patio no hay ayuda.
  banks: by([
    [0, 0], [AT.hub - 900, 0], [AT.hub + 500, 0.4], [AT.axle - 500, 0.4], [axle(700), 0], [AT.end - 300, 0], [AT.end + 700, 0.45], [AT.dive - 2000, 0.45], [AT.dive - 700, 0],
    [AT.foot, 0], [AT.foot + 1300, 0.45], [AT.yard - 500, 0.45], [AT.yard + 700, 0], [LAP, 0],
  ]),
  jumps: [{ at: HANGAR / LAP, run: 1300, rise: 210, fall: 1700, drop: 0, hollow: true }],
  pull: 0.04,
  byPlan: true,
  padsToScale: true,
  boostPads: [
    pad(3300, 0),
    // En el aro, uno en cada mamparo, y entre medias a un lado y a otro.
    ...BULKHEADS.map((at) => pad(rim(at), 0)), pad(rim(28), 190), pad(rim(84), -400), pad(rim(106), 400), pad(rim(160), 260), pad(rim(222), -200),
    pad(AT.elbow + 1500, 0), pad(AT.elbow + 3400, 0),
    // En espiral alrededor del eje: quien los sigue le da la vuelta.
    ...[0, 470, 940, -940, -470, 0].map((lateral, i) => pad(axle(1900 + i * 1150), lateral)),
    pad(AT.dive - 500, 0), pad(AT.foot - 900, 0), pad(HANGAR - 1700, 0), pad(AT.home + 700, 0),
  ],
  pits: [
    // Por las dos orillas del parque, y por debajo del eje.
    { at: rim(80) / LAP, length: 3000, lateral: 545, halfWidth: 65 }, { at: rim(80) / LAP, length: 3000, lateral: -545, halfWidth: 65 },
    { at: axle(3100) / LAP, length: 3300, lateral: 1120, halfWidth: 55 }, { at: axle(3100) / LAP, length: 3300, lateral: -1120, halfWidth: 55 },
  ],
  open: [[OPEN[0] / LAP, OPEN[1] / LAP]],
  clearance: 900,
};
