import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { blend, drumNozzle, frame, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Un reactor grande, en el centro de la popa (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [{ x: 0, y: 10.4, z: 41, radius: 4.8 }];

/** Verde petróleo con pinceladas blancas y testigos amarillos (paleta original). */
const PAINT: Paint = { hull: 0x127a78, hullDeep: 0x0a4648, hullLight: 0xeef2f2, accent: 0xf0e61a };

/**
 * Martín Pescador Mk.II: rediseño completo en trimarán furtivo con todas las uniones empotradas
 * (cero elementos flotantes). Mantiene el pico largo facetado, el reactor central hexagonal y las
 * dos paredes exteriores con sus tres testigos amarillos en popa; añade alas-puente delanteras
 * con tomas de aire 3D, paredes canted (inclinadas hacia fuera) de perfil más agresivo, cabina
 * tendida con cresta dorsal, puente aerodinámico trasero y un difusor ventral recogido bajo la
 * embocadura del motor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.2), low = shade(hullDeep, 0.76), pale = shade(hullLight, 0.86);

  // 1. Fuselaje central facetado en aguja más afilada, ensanchándose en la cintura hasta empotrarse en las paredes (x = 20.2).
  const rows = body(b, [
    [-52.5, [0, 2.3], [2.2, 2.2], [2.6, 2.0], [2.7, 1.8], [2.6, 1.5], [0, 1.5]],
    [-44.5, [0, 4.7], [3.0, 4.6], [4.9, 1.7], [6.1, -0.1], [6.5, -1.1], [0, -1.1]],
    [-24.5, [0, 10.8], [3.5, 10.7], [6.8, 4.8], [8.6, 1.4], [9.6, -1.0], [0, -1.0]],
    [-8.5, [0, 11.6], [7.0, 10.0], [9.2, 6.2], [11.2, 1.8], [12.0, -1.0], [0, -1.0]],
    [1.0, [0, 18.8], [5.2, 18.6], [9.4, 13.0], [12.6, 4.4], [13.6, -0.9], [0, -0.9]],
    [15.6, [0, 20.2], [6.8, 20.0], [13.2, 12.2], [20.2, 4.2], [20.2, -0.4], [0, -0.4]],
    [27.5, [0, 19.8], [6.0, 19.6], [12.6, 12.0], [20.2, 4.1], [20.2, -0.3], [0, -0.3]],
    [32.5, [0, 19.4], [5.6, 19.2], [10.4, 14.2], [13.8, 7.8], [12.6, 0.2], [0, 0.2]],
    [38.0, [0, 19.0], [5.3, 18.8], [8.6, 14.8], [11.4, 10.4], [6.2, 3.6], [0, 3.6]],
  ], (i, k) => (
    k === 4 ? hullDark
      : k === 3 ? low
        : k === 2 ? (i % 2 ? hullDeep : hull)
          : k === 1 ? (i % 2 ? hull : lit)
            : i % 2 ? lit : hull
  ), low, 0x1c1e24);

  // Detalles de superficie, pinceladas blancas, juntas y dorsal '13'.
  slats(b, cell(rows, 1, 0), [0.1, 0, 0.96, 0.5], 4, false, low);
  mark(b, '13', cell(rows, 0, 0), [0.56, 0], v(-1, 0, 0), 0.56, hullLight, [1]);
  for (const [i, u0, u1] of [[2, 0.62, 0.96], [4, 0.36, 0.6], [6, 0.3, 0.8]] as const) {
    for (const k of [1, 2]) patch(b, cell(rows, i, k), [u0, 0.04, u1, 1], k > 1 ? pale : hullLight, 0.16);
  }
  fang(b, cell(rows, 5, 1), [0.3, 0.02], [0.74, 0.96], 0.5, hullLight);
  fang(b, cell(rows, 5, 2), [0.74, 0.02], [0.4, 0.96], 0.5, pale);
  patch(b, cell(rows, 4, 0), [0.38, 0, 0.6, 1], hullLight, 0.16);
  seam(b, cell(rows, 5, 0), [0.1, 0.12, 0.92, 0.84], 0.32, hullDeep);
  seam(b, cell(rows, 7, 0), [0.12, 0.12, 0.88, 0.84], 0.28, hullDeep);
  for (const k of [1, 2]) seam(b, cell(rows, 1, k), [0.1, 0.12, 0.92, 0.86], 0.28, hullDeep);
  b.lamp(4.7, 1.7, -45.5, 0.6, 0.5, 1.4, 0xffe6a0);

  // 2. Cabina acristalada tendida y continua apoyada exactamente sobre el fuselaje.
  glazing(b, [
    [-24.5, [0, 11.1], [2.0, 11.0], [3.5, 10.7]],
    [-15.0, [0, 15.2], [3.0, 14.8], [6.0, 10.4]],
    [-8.5, [0, 16.8], [3.8, 16.3], [7.2, 10.0]],
    [1.0, [0, 19.2], [5.1, 19.0], [9.4, 13.1]],
  ], { tint: 0x103a5e, frame: 0x101c20, posts: [1, 2] });

  // Cresta dorsal furtiva a lo largo del lomo trasero hasta el borde de la popa (z = 38.0).
  body(b, [
    [4.0, [0, 19.6], [0.32, 19.5], [0.9, 19.0], [0, 18.8]],
    [17.0, [0, 21.0], [0.28, 20.9], [0.8, 20.0], [0, 19.8]],
    [31.0, [0, 20.9], [0.24, 20.8], [0.7, 19.4], [0, 19.2]],
    [38.0, [0, 20.1], [0.22, 20.0], [0.6, 18.9], [0, 18.8]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? lit : hullDeep), undefined, dark);
  b.lamp(0, 19.8, 38.1, 0.7, 0.8, 0.4, 0xff3a2a);

  // 3. Alas-puente delanteras empotradas desde el fuselaje (x = 9.0..12.4) hasta el interior de las paredes (x = 20.4).
  const frontWing: Panel = [
    v(9.0, 2.2, -17.0),
    v(20.4, 1.4, -7.5),
    v(20.4, 1.8, 11.0),
    v(12.2, 3.6, 1.0),
  ];
  slab(b, frontWing, v(0, -1.5, 0), [hull, low, hullLight]);
  patch(b, frontWing, [0.14, 0.08, 0.88, 0.24], hullLight, 0.14);
  patch(b, frontWing, [0.36, 0.56, 0.84, 0.78], accent, 0.14);

  // Tomas de aire 3D encajadas en el salto frontal de la cintura (entre fuselaje y paredes, z = 10.2..15.6).
  body(b, [
    [10.2, [12.4, 5.2], [19.8, 4.6], [19.8, 0.2], [12.6, 0.2], [12.4, 5.2]],
    [15.6, [12.8, 7.6], [20.2, 4.4], [20.2, -0.4], [13.0, -0.4], [12.8, 7.6]],
  ], (_, k) => (k === 0 ? lit : k === 1 ? hull : hullDeep), undefined, hullDeep);
  // Conducto oscuro con lamas horizontales mirando hacia delante en z = 10.2.
  b.both(v(12.6, 4.8, 10.15), v(19.6, 4.3, 10.15), v(19.6, 0.5, 10.15), v(12.8, 0.5, 10.15), 0x0d1016);
  for (const y of [1.4, 2.5, 3.6]) {
    b.boxes(16.1, y, 10.0, 6.4, 0.26, 0.7, y === 2.5 ? metal : metalDark);
  }
  b.boxes(16.1, 2.6, 9.95, 0.3, 3.9, 0.7, 0x161920);

  // 4. Paredes laterales canted (inclinadas hacia fuera) con perfil furtivo y remate trasero vertical sólido.
  const wall = body(b, [
    [-46.0, [19.7, -4.0], [19.7, 1.8], [21.3, 2.0], [21.6, -4.0], [19.7, -4.0]],
    [-14.0, [19.7, -4.0], [19.7, 8.2], [23.0, 9.0], [23.2, -4.0], [19.7, -4.0]],
    [16.0, [19.7, -4.0], [19.7, 14.2], [24.6, 15.4], [24.8, -4.0], [19.7, -4.0]],
    [35.5, [19.7, -4.0], [19.7, 16.2], [25.2, 17.4], [25.0, -4.0], [19.7, -4.0]],
    [43.0, [19.7, -4.0], [19.7, 15.0], [24.6, 16.0], [24.6, -4.0], [19.7, -4.0]],
  ], (i, k) => (
    k === 1 ? lit
      : k === 3 ? hullDark
        : k === 0 ? hullDeep
          : i % 2 ? shade(hull, 0.86) : hull
  ), dark, hullDeep);

  for (const [i, u0, u1] of [[0, 0.1, 0.18], [0, 0.4, 0.5], [0, 0.64, 0.74]] as const) {
    for (const k of [1, 2]) patch(b, cell(wall, i, k), [u0, 0, u1, 1], blend(hull, accent, 0.45), 0.14);
  }
  seam(b, cell(wall, 1, 2), [0.06, 0.1, 0.94, 0.9], 0.34, hullDeep);
  mark(b, 'KINGFISHER', cell(wall, 1, 2), [0.5, 0.62], v(0, 0, -1), 1.0, hullLight);
  mark(b, '13', cell(wall, 2, 2), [0.5, 0.5], v(0, 0, -1), 2.3, hullLight);
  patch(b, cell(wall, 2, 2), [0.86, 0.06, 0.96, 0.94], hullLight, 0.14);
  patch(b, cell(wall, 2, 1), [0.3, 0, 0.7, 1], hullLight, 0.14);
  // Luz frontal encajada en la punta delantera de cada pared y tres testigos amarillos a ras en la popa (y <= 15.0).
  b.lamp(20.6, -0.6, -46.1, 1.3, 0.7, 0.4, 0xffe6a0);
  for (const y of [-0.8, 5.2, 11.2]) b.lamp(22.2, y, 43.1, 2.4, 2.4, 0.5, accent);
  for (const z of [16.5, 25.0]) b.beam(v(18.8, 2.2, z), v(20.4, 2.2, z), 3.0, 2.4, metalDark, metal);

  // 5. Puente aerodinámico trasero en flecha alta empotrado en el fuselaje (x = 4.6) y en las paredes (x = 20.4).
  const rearBridge: Panel = [
    v(4.6, 19.0, 28.0),
    v(4.6, 18.6, 36.4),
    v(20.4, 14.6, 39.2),
    v(20.4, 14.8, 31.4),
  ];
  slab(b, rearBridge, v(0, -0.85, 0), [hull, hullDeep, accent]);
  patch(b, rearBridge, [0.14, 0.12, 0.86, 0.3], hullLight, 0.14);
  patch(b, rearBridge, [0.14, 0.68, 0.86, 0.84], accent, 0.14);

  // 6. Embocadura hexagonal del reactor central y difusor ventral recogido bajo la panza del fuselaje.
  const hex = [v(0, 16.4, 38.0), v(3.5, 16.3, 38.0), v(7.4, 10.4, 38.0), v(3.6, 4.4, 38.0), v(0, 4.4, 38.0)];
  b.both(hex[0], hex[1], hex[2], v(0, 10.4, 38.0), 0x24262c);
  b.both(v(0, 10.4, 38.0), hex[2], hex[3], hex[4], 0x24262c);
  frame(b, hex, 0.8, hullLight);
  b.lamp(8.6, 13.4, 37.6, 0.8, 0.8, 0.6, 0xff3a2a);

  // Difusor ventral compacto en U invertida pegado al vientre central (z = 24.0..38.0, x <= 6.2).
  body(b, [
    [24.0, [0, -0.3], [6.2, -0.3], [6.6, -2.4], [5.8, -2.4], [5.4, -0.6], [0, -0.6]],
    [32.5, [0, 0.6], [6.0, 0.5], [6.4, -1.6], [5.6, -1.6], [5.2, 0.2], [0, 0.2]],
    [38.0, [0, 3.8], [5.6, 3.6], [6.0, 1.4], [5.2, 1.4], [4.8, 3.2], [0, 3.3]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0d1016));
  for (const x of [0, 2.6]) {
    slab(
      b,
      [v(x, -2.2, 25.5), v(x, 1.6, 37.8), v(x, x === 0 ? 3.3 : 3.2, 37.8), v(x, -0.5, 25.5)],
      v(-0.28, 0, 0),
      [x === 0 ? metal : metalDark, 0x14171f, accent],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const MARTIN_PESCADOR: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };