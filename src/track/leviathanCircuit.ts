import type { CircuitSpec, Corner, Profile, ZoneSpec } from './circuitBuilder';
import { planLength } from './mounds';

/** Por dónde va el cuerpo del animal, en planta: las mismas curvas por encima y por debajo. */
const WAIST: Corner = { x: -3000, z: -2400, radius: 6000 };
const CHEST: Corner = { x: 2600, z: 0, radius: 6500 };

const CORNERS: readonly Corner[] = [
  // De la recta de salida al rabo, que sube torcido hasta las caderas.
  { x: -19500, z: -7000, radius: 1900 },
  { x: -15600, z: -7000, radius: 2400 },
  { x: -8800, z: -291, radius: 3300 },
  // Por encima del espinazo.
  WAIST, CHEST,
  // El cuello se dobla, y por la boca se salta.
  { x: 6300, z: 0, radius: 2600 },
  { x: 12300, z: 6000, radius: 2400 },
  { x: 15534, z: 4661, radius: 2400 },
  { x: 15534, z: 0, radius: 2400 },
  // Y vuelta por dentro de las costillas.
  CHEST, WAIST,
  // Entre las vértebras sueltas, y la horquilla.
  { x: -12868, z: 1188, radius: 1500 },
  { x: -13300, z: 6000, radius: 1300 },
  { x: -16300, z: 4000, radius: 1300 },
  { x: -19500, z: 7800, radius: 1350 },
].map((c) => ({ ...c, radius: c.radius * 0.999 }));
const LAP = planLength(CORNERS);
const by = (list: Profile): Profile => list.map(([at, v]) => [at / LAP, v]);
const pad = (at: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: at / LAP, length: 170, lateral, halfWidth });

/** Dónde cae cada parte del animal, en planta desde la salida: las vértebras del rabo, la cadera, las costillas, el cuello y el filo de la mandíbula. */
export const BODY = { tail: 8700, hips: 20300, chest: 23300, neck: 32600, lip: 36600 } as const;
export const alongPlan = (d: number): number => d / LAP;

/** Lomo sin bordes, y lo que se ahueca la calzada entre las costillas. */
const RIDGE = -1.5;
const BELLY = 1.1;

export const LEVIATHAN_CIRCUIT: CircuitSpec = {
  corners: CORNERS,
  startAt: 0.5,
  heights: by([
    [0, 500], [4300, 500], [17600, 3250], [22000, 3250], [27000, 2850], [33000, 3500], [41500, 3500], [51500, 880], [60000, 880], [LAP, 880],
  ]),
  halfWidths: by([[0, 340], [8800, 340], [11000, 330], [33000, 330], [34600, 300], [36300, 300], [39400, 640], [41500, 560], [44500, 440], [57000, 420], [60000, 480], [73000, 480], [75000, 380], [79000, 360], [LAP, 340]]),
  bends: by([[0, 0], [8300, 0], [10800, RIDGE], [32600, RIDGE], [34400, 0], [57500, 0], [60000, BELLY], [73000, BELLY], [75000, 0], [LAP, 0]]),
  maxBank: 0,
  banks: by([
    [0, 0], [15800, 0], [17500, 0.2], [20000, 0.2], [21500, 0], [40200, 0], [41800, 0.55], [50800, 0.55], [52500, 0], [LAP, 0],
  ]),
  jumps: [{ at: BODY.lip / LAP, run: 1400, rise: 200, fall: 2000, drop: 380, hollow: true }],
  pull: 0.05,
  byPlan: true,
  padsToScale: true,
  boostPads: [
    pad(3600, 0), pad(9600, 0), pad(14000, 0), pad(23500, 190), pad(29800, -190), pad(35200, 0),
    pad(43500, 260), pad(53500, 0), pad(57000, 0), pad(62000, -260), pad(65000, 260), pad(68000, -260), pad(71500, 260),
    pad(78200, 0), pad(89500, 0),
  ],
  pits: [{ at: 24600 / LAP, length: 3400, lateral: -240, halfWidth: 70 }, { at: 88300 / LAP, length: 3600, lateral: 240, halfWidth: 75 }],
  open: [[10000 / LAP, 33000 / LAP]],
  clearance: 420,
};
