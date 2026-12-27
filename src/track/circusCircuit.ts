import * as exact from '../math/exact';
import type { CircuitSpec, Profile, ZoneSpec } from './circuitBuilder';
import { loopAdvance } from './circuitBuilder';
import { Pen } from './pen';

const DEG = Math.PI / 180;

/** La rampa que lanza por el aro de fuego: lo que mide, lo que sube, lo que se vuela y a qué altura espera la bajada del otro lado. */
const RAMP = { run: 6500, rise: 1700, gap: 1900, landing: 800 } as const;
/** De donde se cae al looping sin muros, ya en llano. */
const SLOPE = 3300;
/** El looping sin red, y lo que se aparta su salida. */
const RING = { radius: 1400, shift: 980 } as const;
/** El tren fantasma, 270 grados a izquierdas en tres trozos: se entra ancho, se cierra dentro del túnel y se abre al salir. Radio y grados. */
const GHOST = [[2300, 110], [1500, 90], [3800, 70]] as const;
/** La cuesta de la montaña rusa pasa por dentro del looping a la altura EYE, y desde ahí sube lo mismo que luego se cae. */
const EYE = 1500, HEIGHT = 4300;
const LIFT = { angle: 24 * DEG, foot: 4000, top: 3500 } as const;
/** La curva de arriba, la plataforma y la caída. */
const PERCH = 1700, PLATFORM = 700;
const DROP = { angle: 72 * DEG, brow: 3600, foot: 2400 } as const;
/** El doble mortal: dos volteretas seguidas alrededor de la noria. */
const COIL = { radius: 1400, turns: 2, shift: -1500 } as const;
/** La curva que baja a la meta. */
const LAST = 3500;
/** Lo que mide la salida por delante de la línea, y el radio de la primera curva. */
const FRONT = 1500, FIRST = 1400;

export type CircusMark = 'corner' | 'parade' | 'ramp' | 'lip' | 'landed' | 'ring' | 'ringEnd' | 'ghost' | 'tight' | 'opening' | 'level' | 'lift' | 'top' | 'platform' | 'brow' | 'foot' | 'coil' | 'coilEnd' | 'slalom' | 'home';

/** Cuesta entre dos llanos: se empina con un radio y se vuelve a tender con otro. */
function ramp(pen: Pen, angle: number, first: number, second: number, height: number): void {
  const side = Math.sign(height), left = Math.abs(height) - (first + second) * (1 - exact.cos(angle));
  pen.climb(first, side * angle).straight(left / exact.sin(angle)).climb(second, -side * angle);
}

/** @param parade recta de antes de la rampa; @param run la de después del looping; @param pier la que llega a la meta */
function draw(parade: number, run: number, pier: number): { readonly pen: Pen; readonly at: Record<CircusMark, number>; readonly spot: Record<CircusMark, { readonly x: number; readonly z: number }> } {
  const pen = new Pen(0, 0, 0), at = {} as Record<CircusMark, number>, spot = {} as Record<CircusMark, { readonly x: number; readonly z: number }>;
  const mark = (name: CircusMark): void => { at[name] = pen.drawn; spot[name] = { x: pen.pos.x, z: pen.pos.z }; };
  pen.straight(FRONT); mark('corner');
  pen.turn(FIRST, -90 * DEG); mark('parade');
  pen.straight(parade); mark('ramp');
  pen.straight(RAMP.run); mark('lip');
  pen.straight(RAMP.gap); mark('landed');
  pen.straight(SLOPE); mark('ring');
  pen.loop(RING.radius, RING.shift); mark('ringEnd');
  pen.straight(run); mark('ghost');
  GHOST.forEach(([radius, degrees], i) => { pen.turn(radius, degrees * DEG); mark((['tight', 'opening', 'level'] as const)[i]); });
  pen.straight(Math.max(0, pen.pos.x - spot.ring.x)); mark('lift');
  ramp(pen, LIFT.angle, LIFT.foot, LIFT.top, HEIGHT); mark('top');
  pen.turn(PERCH, -90 * DEG); mark('platform');
  pen.straight(PLATFORM); mark('brow');
  ramp(pen, DROP.angle, DROP.brow, DROP.foot, -HEIGHT); mark('foot');
  pen.straight(900); mark('coil');
  pen.coil(COIL.radius, COIL.turns, COIL.shift); mark('coilEnd');
  pen.straight(900); mark('slalom');
  pen.turn(LAST, -90 * DEG); mark('home');
  pen.straight(pier);
  return { pen, at, spot };
}

/** La cuesta tiene que pasar por el centro del looping, y las rectas de antes de la rampa y de la meta cierran la vuelta. */
function closed(): ReturnType<typeof draw> {
  const { spot } = draw(0, 0, 0), run = spot.ring.z + loopAdvance(RING.radius) / 2 - spot.level.z, { pen: { pos } } = draw(0, run, 0);
  return draw(-pos.z, run, -pos.x);
}
const { pen, at: AT, spot } = closed();
export const CIRCUS_MARKS = AT;
const LAP = pen.drawn;
export const circusPart = (d: number): number => d / LAP;
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral = 0, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

/** Para quien construye alrededor: el centro de cada voltereta, el aro de fuego y las alturas a las que se corre. */
export const CIRCUS_PLACES = {
  ring: { x: spot.ring.x + RING.shift / 2, z: spot.ring.z + loopAdvance(RING.radius) / 2, y: 0, radius: RING.radius, shift: RING.shift },
  coil: { x: spot.coil.x - COIL.shift / 2, z: (spot.coil.z + spot.coilEnd.z) / 2, y: EYE, radius: COIL.radius, shift: -COIL.shift },
  hoop: { x: spot.lip.x, z: spot.lip.z + RAMP.gap / 2, y: RAMP.rise },
  spot, eye: EYE, top: EYE + HEIGHT,
} as const;

/**
 * La energía de las volteretas: boca abajo, en lo alto de cada una, pegada al borde de fuera y sin muro de ese lado. Quien quiera cargar ahí tiene
 * que correr con el vacío al lado. Dónde empieza cada tira, medida desde el principio del muelle, y a qué lado va: +1 a la izquierda.
 */
const CREST = 1900, CREST_ROOM = 500, coiled = AT.coilEnd - AT.coil;
const CRESTS = ([[0.296, 1], [0.704, -1]] as const).map(([part, side]) => ({ at: AT.coil + coiled * part - CREST / 2, side }));

/** Las minas de la bajada, en filas alternas de dos y de una, para bajar en zigzag. */
const ROWS = 7;

/**
 * Circus Maximus. Lo que hace especial a Sector Beta, medido en el original: casi no hay curvas, todo son alturas enormes; una rampa larga y un
 * salto que cae directamente a un looping gigante sin muros; una curva larga en la que la calzada se queda en nada; diez mil unidades cuesta
 * arriba, la cresta y una caída casi a plomo hacia otra voltereta; una bajada ancha con minas y la energía al final. Y en toda la vuelta, tres
 * turbos (fzx_course.h, TRACK_SHAPE_AIR y las cuestas de los nudos). El trazado, las medidas y lo demás son propios: la cuesta pasa por dentro
 * del primer looping, y la caída lleva a un muelle, dos volteretas seguidas alrededor del mismo eje.
 */
export const CIRCUS_CIRCUIT: CircuitSpec = {
  corners: { drawn: pen.points },
  startAt: 0,
  heights: by([[0, 0], [AT.landed - 100, 0], [AT.ring - 600, -RAMP.landing], [AT.tight + 700, -RAMP.landing], [AT.lift, EYE - RAMP.landing], [AT.coilEnd + 200, EYE - RAMP.landing], [AT.home + 300, -RAMP.landing], [LAP, -RAMP.landing]]),
  halfWidths: by([
    [0, 400], [AT.corner, 400], [AT.ramp, 360], [AT.lip - 1500, 250], [AT.lip, 250], [AT.landed, 480], [AT.ring - 900, 480], [AT.ring + 1500, 360], [AT.ringEnd - 1500, 360], [AT.ringEnd, 340],
    [AT.ghost + 2600, 260], [AT.tight, 200], [AT.opening, 200], [AT.lift - 1500, 260], [AT.lift + 2500, 240], [AT.top - 1500, 240], [AT.top, 280], [AT.brow, 300], [AT.foot, 320], [AT.coil + 1500, 260], [AT.coilEnd - 1500, 260],
    [AT.slalom + 900, 460], [AT.home, 460], [LAP - 1500, 400], [LAP, 400],
  ]),
  bends: [[0, 0], [1, 0]],
  maxBank: 0,
  banks: by([[0, 0], [AT.ghost - 200, 0], [AT.ghost + 1200, 16 * DEG], [AT.opening + 1500, 16 * DEG], [AT.level, 0], [AT.top - 300, 0], [AT.top + 900, -10 * DEG], [AT.platform - 900, -10 * DEG], [AT.platform, 0], [AT.slalom - 200, 0], [AT.slalom + 1500, -16 * DEG], [AT.home - 1500, -16 * DEG], [AT.home + 200, 0], [LAP, 0]]),
  jumps: [{ at: AT.lip / LAP, run: RAMP.run, rise: RAMP.rise, fall: RAMP.gap, drop: -RAMP.landing, curve: 1800, crest: 1500, hollow: true, aim: RAMP.gap + 900 }],
  // Como en Thunder Falls: se nota la montaña rusa, pero la nave no se clava en lo alto de las volteretas.
  pull: 0.09,
  byPlan: true,
  // Tres, como en el original: a mitad de la rampa, en lo más estrecho del túnel y al pie de la cuesta.
  padsToScale: true,
  boostPads: [pad(AT.lip - 3600), pad(AT.tight + 1300), pad(AT.lift + 1200)],
  // La energía fácil, a los dos lados de la recta de meta; la otra, en lo alto de las volteretas.
  pits: [
    ...[1, -1].map((side) => ({ at: (AT.home + 500) / LAP, length: 2700, lateral: 330 * side, halfWidth: 80 })),
    ...CRESTS.map(({ at, side }) => ({ at: at / LAP, length: CREST, lateral: 190 * side, halfWidth: 66 })),
  ],
  mines: Array.from({ length: ROWS }, (_, i) => (i % 2 ? [0] : [-210, 210]).map((lateral) => [(AT.slalom + 900 + i * 560) / LAP, lateral] as const)).flat(),
  open: [[(AT.landed + 200) / LAP, (AT.ringEnd + 200) / LAP], [(AT.top - 200) / LAP, (AT.platform + 200) / LAP], [(AT.slalom + 300) / LAP, (AT.home - 300) / LAP],
    ...CRESTS.map(({ at, side }) => [(at - CREST_ROOM) / LAP, (at + CREST + CREST_ROOM) / LAP, side] as const)],
  tunnels: [[(AT.tight - 900) / LAP, (AT.opening + 300) / LAP]],
  clearance: 1400,
};
