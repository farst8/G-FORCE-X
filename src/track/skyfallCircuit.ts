import type { CircuitSpec, PlungeSpec, Profile, ZoneSpec } from './circuitBuilder';
import { plungeReach } from './circuitBuilder';
import { Pen } from './pen';

const DEG = Math.PI / 180;
/** El abismo: 65 grados, casi a plomo, con una ceja tan cerrada que quien llega deprisa se despega. */
const DIVE: Omit<PlungeSpec, 'at'> = { drop: 4900, brow: 4200, foot: 2700, angle: 65 * DEG };

/** Lo recorrido en planta al llegar a cada sitio. */
type Marks = Record<'dive' | 'foot' | 'wall' | 'swap' | 'other' | 'pipe' | 'pipeEnd' | 'lip' | 'ring' | 'bloom' | 'second' | 'landing' | 'coil' | 'strip' | 'screw' | 'top', number>;

/** La curva a la que se llega tras la caída, con un peralte corriente, y la de la pared. */
const WALLS = [2600, 2100] as const;
/** Recta llana al pie de la caída: se sale de la compresión sin torcerse, y se ve venir la curva. */
const LEVEL = 1100;
const LEAN = 34;
const SWAP = 1900;
/** La vuelta que dan por encima de sí mismos los que han pasado por el anillo: la que se ahorra quien lo salta, que cae ya arriba. */
const COIL = 1400;
const SCREW = 1600;
/** Lo que se gira subiendo: dos vueltas y la media que deja la nave mirando a la meta. */
const SCREW_TURN = 900 * DEG;
/** Vuelo hasta la boca del anillo, tubo cerrado, lo que tarda en abrirse, su rampa y el segundo salto. */
const RING = { reach: 1700, length: 2000, bloom: 900, ramp: 500, fall: 1300 } as const;
/** Lo que mide la recta de salida por detrás de la línea y por delante. */
const PIER = 4300, FRONT = 1500;

/** @param pipe radio del medio tubo; @param strip la recta donde caen los que saltan el anillo */
function draw(pipe: number, strip: number): { readonly pen: Pen; readonly at: Marks; readonly hearts: readonly [ReturnType<Pen['pivot']>, ReturnType<Pen['pivot']>] } {
  const pen = new Pen(0, 0, 0), at = {} as Marks, mark = (name: keyof Marks): void => { at[name] = pen.drawn; };
  pen.straight(FRONT);
  mark('dive');
  pen.straight(plungeReach(DIVE));
  mark('foot');
  pen.straight(LEVEL);
  mark('wall');
  pen.turn(WALLS[0], -90 * DEG);
  mark('swap');
  pen.straight(SWAP);
  mark('other');
  pen.turn(WALLS[1], 90 * DEG).straight(1400);
  mark('pipe');
  pen.turn(pipe, 180 * DEG);
  mark('pipeEnd');
  pen.straight(3000);
  mark('lip');
  pen.straight(RING.reach);
  mark('ring');
  pen.straight(RING.length);
  mark('bloom');
  pen.straight(RING.bloom + RING.ramp);
  mark('second');
  pen.straight(RING.fall);
  mark('landing');
  pen.straight(900);
  mark('coil');
  const below = pen.pivot(-COIL);
  pen.turn(COIL, -360 * DEG);
  mark('strip');
  pen.straight(strip);
  mark('screw');
  const above = pen.pivot(SCREW);
  pen.turn(SCREW, SCREW_TURN);
  mark('top');
  pen.straight(PIER);
  return { pen, at, hearts: [below, above] };
}

/** El medio tubo mide lo que haga falta para acabar en la recta de salida, y esa recta, lo que quede hasta el sacacorchos. */
function closed(): ReturnType<typeof draw> {
  const { pos: { z } } = draw(4000, 0).pen, pipe = 4000 + z / 2, { pos: { x } } = draw(pipe, 0).pen;
  return draw(pipe, x);
}
const { pen, at: AT, hearts } = closed();
export const SKYFALL_MARKS = AT;
/** Los centros de la vuelta de abajo y del sacacorchos, con sus radios. */
export const SKYFALL_HEARTS = [{ ...hearts[0], radius: COIL }, { ...hearts[1], radius: SCREW }] as const;
const LAP = pen.drawn;
export const skyfallPart = (d: number): number => d / LAP;
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

const PIPE = Math.PI * 2;
/** Media anchura desplegada del medio tubo, de la boca del anillo y de su interior. */
const TROUGH = 1350, MOUTH = 1150, INSIDE = 1000;
/** Alturas sobre el fondo de la caída, que es de donde se parte después de ella. */
const RAMP = 700, EXIT = 450, LANDED = 0, STRIP = 520, TOP = DIVE.drop;
/** Donde el medio tubo está entero. */
const TROUGHED = [AT.pipe + 900, AT.pipeEnd - 200] as const;
export const SKYFALL_PIPE = TROUGHED;
/** Lo que baja por la parte recta de la caída, en planta. */
const FACE = [DIVE.brow * 0.9063, (DIVE.drop - (DIVE.brow + DIVE.foot) * (1 - 0.4226)) * 0.4663] as const;

export const SKYFALL_CIRCUIT: CircuitSpec = {
  corners: { drawn: pen.points },
  startAt: 0,
  heights: by([[0, 0], [AT.pipe, 0], [AT.lip - 1700, RAMP], [AT.ring, RAMP], [AT.second - 400, EXIT], [AT.landing + 400, LANDED], [AT.coil + 500, LANDED], [AT.strip - 500, STRIP], [AT.screw - 300, STRIP], [AT.top - 300, TOP], [LAP, TOP]]),
  halfWidths: by([[0, 380], [AT.dive, 380], [AT.foot, 420], [AT.swap, 420], [AT.other, 420], [AT.pipe - 700, 440], [TROUGHED[0], TROUGH], [TROUGHED[1], TROUGH], [AT.lip - 1400, 380], [AT.lip, 340], [AT.ring - 700, 420], [AT.ring - 300, MOUTH], [AT.ring + 100, MOUTH], [AT.ring + 700, INSIDE], [AT.bloom, INSIDE], [AT.second - RING.ramp, 420], [AT.second, 380], [AT.landing, 520], [AT.coil + 600, 460], [AT.strip - 600, 460], [AT.strip + 900, 540], [AT.screw - 1500, 540], [AT.screw + 400, 250], [AT.top - 500, 250], [AT.top + 700, 380], [LAP, 380]]),
  bends: by([[0, 0], [AT.pipe - 700, 0], [TROUGHED[0], Math.PI], [TROUGHED[1], Math.PI], [AT.lip - 1500, 0], [AT.ring - 700, 0], [AT.ring - 300, PIPE], [AT.bloom, PIPE], [AT.second - RING.ramp, 0], [LAP, 0]]),
  maxBank: 0,
  // La caída se recoge sin torcerse; la primera curva se inclina poco a poco, y la siguiente ya se corre por la pared.
  banks: by([[0, 0], [AT.wall - 300, 0], [AT.wall + 1500, -LEAN * DEG], [AT.swap - 700, -LEAN * DEG], [AT.other + 300, 90 * DEG], [AT.pipe - 2100, 90 * DEG], [AT.pipe + 500, 0], [AT.coil - 200, 0], [AT.coil + 1300, -55 * DEG], [AT.strip - 1300, -55 * DEG], [AT.strip + 500, 0], [AT.screw - 400, 0], [AT.screw + 1300, 38 * DEG], [AT.top - 1300, 38 * DEG], [AT.top + 500, 0], [LAP, 0]]),
  plunges: [{ at: AT.dive / LAP, ...DIVE }],
  jumps: [
    { at: AT.lip / LAP, run: 1500, rise: 400, fall: RING.reach - 40, drop: 0, hollow: true, aim: RING.reach + 900 },
    { at: AT.second / LAP, run: RING.ramp, rise: 70, fall: RING.fall, drop: 0, hollow: true },
  ],
  pull: 0.04,
  cling: 560,
  byPlan: true,
  tight: true,
  boostPads: [
    ...[0.12, 0.45, 0.78].map((t) => pad(AT.dive + FACE[0] + t * FACE[1], 0, 90)),
    // Pegados al borde: cuanto más arriba, más cerca de salirse.
    ...[0.1, 0.32, 0.54, 0.76].map((t, i) => pad(TROUGHED[0] + t * (TROUGHED[1] - TROUGHED[0]), (i % 2 ? 1 : -1) * (TROUGH - 170), 90)),
    pad(AT.landing + 500, 0, 100), pad(AT.coil + COIL * Math.PI, 0, 90),
    pad(AT.strip + 2500, 0, 105), pad(AT.strip + 4200, 0, 105), pad(AT.top + 1200, 0, 80),
  ],
  // Al anillo se entra volando y se cae más allá de su mitad: la energía llega hasta la rampa de salida.
  pits: [{ at: (AT.ring + 500) / LAP, length: RING.length - 500, lateral: 0, halfWidth: 860 }, { at: AT.bloom / LAP, length: RING.bloom + 300, lateral: 0, halfWidth: 330 }],
  open: [
    [(AT.swap - 1300) / LAP, (AT.swap + SWAP / 2) / LAP, -1], [(AT.swap + SWAP / 2) / LAP, (AT.pipe - 600) / LAP, 1],
    [(AT.pipe - 600) / LAP, (AT.lip - 1500) / LAP],
    [AT.screw / LAP, (AT.top - 300) / LAP, 1],
  ],
  shells: [[(AT.ring - 40) / LAP, (AT.second - RING.ramp) / LAP]],
  clearance: 2600,
};
