import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Un único gran reactor central elevado ligeramente para alojar el difusor en U invertida debajo. */
const NOZZLES: readonly Nozzle[] = [
  { x: 0, y: 4.2, z: 42.4, radius: 4.2 },
];

/** Rojo carmín con galones amarillos en el morro (esquema original). */
const PAINT: Paint = { hull: 0xd8101c, hullDeep: 0x860812, hullLight: 0xf2e8e2, accent: 0xf2d61c };

/**
 * Cardenal Mk.II: dardo larguísimo rojo carmín con una toma de aire muy sutil integrada en el
 * morro, única deriva trasera vertical más barrida con canto amarillo, un solo gran reactor
 * central elevado y un difusor trasero en canal de U invertida que nace desde el suelo hacia
 * el interior del cuerpo con remate achaflanado en diagonal.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.16), low = shade(hullDeep, 0.72), coal = 0x17181c;

  // 1. Fuselaje principal en dardo con canal difusor en U invertida que nace del suelo en z = 25.8.
  const rows = body(b, [
    [-59.5, [0, 0.1], [2.8, 0.0], [3.0, -0.2], [2.8, -0.6], [1.6, -0.65], [1.4, -0.65], [0, -0.7]],
    [-47.0, [0, 2.3], [3.8, 2.1], [5.6, -1.4], [6.3, -4.0], [4.2, -4.0], [4.0, -4.0], [0, -4.0]],
    [-32.2, [0, 5.2], [4.1, 5.0], [7.2, 0.2], [7.9, -4.0], [5.2, -4.0], [5.0, -4.0], [0, -4.0]],
    [-17.0, [0, 6.8], [4.2, 6.6], [8.8, 1.0], [9.5, -4.0], [5.8, -4.0], [5.6, -4.0], [0, -4.0]],
    [-13.4, [0, 7.5], [4.0, 7.3], [9.2, 1.1], [9.8, -4.0], [6.0, -4.0], [5.8, -4.0], [0, -4.0]],
    [0.0, [0, 8.6], [5.6, 8.5], [10.2, 1.4], [10.8, -4.0], [6.2, -4.0], [6.0, -4.0], [0, -4.0]],
    [18.4, [0, 9.1], [7.6, 9.0], [11.4, 1.8], [11.8, -4.0], [6.4, -4.0], [6.2, -4.0], [0, -4.0]],
    [25.8, [0, 16.1], [5.4, 15.9], [11.8, 1.9], [11.6, -4.0], [6.8, -4.0], [6.4, -4.0], [0, -4.0]],
    [35.6, [0, 15.0], [5.4, 14.8], [10.6, 2.8], [10.4, -4.0], [7.0, -4.0], [6.1, -2.2], [0, -2.1]],
    [40.4, [0, 14.4], [5.4, 14.2], [7.8, 7.4], [8.6, -4.0], [6.8, -4.0], [5.8, -1.1], [0, -1.0]],
  ], (i, k) => (
    k === 5 ? (i >= 7 ? 0x101218 : hullDark)
      : k === 4 ? (i >= 7 ? 0x16181e : hullDark)
        : k === 3 ? hullDark
          : k === 2 ? (i % 2 ? hullDeep : shade(hull, 0.84))
            : k === 1 ? (i % 2 ? hull : lit)
              : i === 4 ? coal : i % 2 ? lit : hull
  ), hullDeep);

  // Mamparo trasero cerrado únicamente por encima del canal difusor (dejando el túnel abierto).
  b.both(v(0, 14.4, 40.4), v(5.4, 14.2, 40.4), v(5.8, -1.1, 40.4), v(0, -1.0, 40.4), 0x26282e);
  b.both(v(5.4, 14.2, 40.4), v(7.8, 7.4, 40.4), v(8.6, -4.0, 40.4), v(6.8, -4.0, 40.4), 0x26282e);
  b.both(v(5.4, 14.2, 40.4), v(6.8, -4.0, 40.4), v(5.8, -1.1, 40.4), v(5.8, -1.1, 40.4), 0x26282e);

  // Galones amarillos del morro, juntas y dorsal numérico (sin rótulo de texto).
  for (const [i, u0, u1] of [[0, 0.36, 0.48], [0, 0.56, 0.82], [1, 0.26, 0.42], [1, 0.52, 0.66], [1, 0.78, 0.9]] as const) {
    for (const k of [0, 1, 2]) patch(b, cell(rows, i, k), [u0, 0, u1, 1], accent, 0.16);
  }
  for (const k of [0, 1]) patch(b, cell(rows, 3, k), [0.36, 0, 0.84, k ? 0.62 : 1], hullLight, 0.18);
  mark(b, '36', cell(rows, 3, 0), [0.6, 0], v(-1, 0, 0), 0.95, hullDeep, [1]);
  for (const i of [4, 5]) seam(b, cell(rows, i, 1), [0.1, 0.14, 0.9, 0.86], 0.28, hullDeep);
  seam(b, cell(rows, 6, 1), [0.06, 0.2, 0.92, 0.84], 0.28, hullDeep);
  mark(b, '36', cell(rows, 7, 1), [0.5, 0.42], v(0, 0, -1), 1.75, hullLight);
  for (let i = 0; i < 4; i++) patch(b, cell(rows, 6, 1), [0.3, 0.3 + i * 0.14, 0.9, 0.36 + i * 0.14], dark, 0.2);

  // 2. Toma de aire muy sutil integrada en el lomo del morro, con túnel oscuro y dos lamas finas.
  body(b, [
    [-32.2, [0, 6.25], [2.1, 6.1], [2.7, 5.0], [0, 5.0]],
    [-29.2, [0, 6.95], [2.35, 6.8], [3.1, 5.3], [0, 5.3]],
    [-21.0, [0, 7.45], [2.45, 7.3], [3.3, 6.2], [0, 6.2]],
    [-14.2, [0, 7.38], [2.2, 7.25], [3.1, 7.1], [0, 7.05]],
  ], (i, k) => (k === 0 ? (i % 2 ? lit : hull) : hullDeep));
  // Conducto interior hueco hacia atrás hasta z = -28.0 para dar profundidad real.
  body(b, [
    [-32.2, [0, 6.25], [2.1, 6.1], [2.7, 5.0], [0, 5.0]],
    [-31.6, [0, 6.05], [1.9, 5.95], [2.3, 5.2], [0, 5.2]],
    [-28.0, [0, 5.95], [1.7, 5.85], [2.0, 5.45], [0, 5.45]],
  ], (i) => (i === 0 ? metalDark : 0x101218), undefined, 0x07080c);
  // Ribete amarillo fino en el labio superior y dos lamas oscuras con divisor central.
  b.boxes(0, 6.22, -32.15, 4.0, 0.12, 0.24, accent);
  b.boxes(0, 5.48, -31.7, 3.9, 0.15, 0.5, dark);
  b.boxes(0, 5.82, -31.7, 3.6, 0.15, 0.5, dark);
  b.boxes(0, 5.65, -31.75, 0.2, 0.78, 0.5, metalDark);

  // 3. Cabina acristalada retrasada.
  glazing(b, [
    [-2.8, [0, 9.6], [2.8, 9.5], [3.4, 9.0]],
    [9.0, [0, 15.2], [4.4, 14.8], [6.7, 9.4]],
    [18.4, [0, 15.8], [5.0, 15.5], [7.8, 9.3]],
    [25.8, [0, 16.3], [5.4, 16.1], [5.7, 15.8]],
  ], { tint: 0x2c3f8a, frame: 0x24222a, posts: [1, 2] });

  // 4. Voladizo de cola sobre el reactor elevado y prolongación achaflanada en diagonal del difusor.
  const tail = body(b, [
    [25.8, [0, 16.2], [5.4, 16.0], [5.5, 15.8], [5.5, 9.2]],
    [40.4, [0, 14.5], [5.4, 14.3], [6.4, 11.2], [7.0, 8.8]],
    [45.8, [0, 13.4], [5.1, 13.2], [5.4, 11.2], [5.4, 9.4]],
  ], (i, k) => (k === 0 ? (i ? hull : lit) : hullDeep), undefined);
  b.both(tail[2][0], tail[2][1], tail[2][3], v(0, 9.4, 45.8), hullDeep);
  b.both(v(0, 9.4, 45.8), tail[2][3], tail[1][3], v(0, 8.8, 40.4), low);
  seam(b, cell(tail, 0, 0), [0.12, 0.2, 0.6, 0.84], 0.3, hullDeep);
  b.lamp(0, 11.3, 46.0, 6.4, 0.95, 0.5, 0xff3a2a);

  // Remate trasero del difusor en U invertida (sin tapa trasera para mantener abierto el canal).
  body(b, [
    [40.4, [0, -0.5], [6.5, -0.6], [8.6, -4.0], [6.8, -4.0], [5.8, -1.1], [0, -1.0]],
    [45.2, [0, -0.15, 0.0], [6.1, -0.25, -0.6], [8.1, -4.0, -3.0], [6.6, -4.0, -3.0], [5.5, -0.65, -0.6], [0, -0.55, 0.0]],
  ], (_, k) => (
    k === 0 ? hullDeep
      : k === 1 ? low
        : k === 2 ? metalDark
          : k === 3 ? 0x16181e
            : 0x101218
  ));
  // Cierre fino del borde trasero en U invertida para dar grosor real al chaflán.
  b.both(v(0, -0.15, 45.2), v(6.1, -0.25, 44.6), v(5.5, -0.65, 44.6), v(0, -0.55, 45.2), 0x1b1d23);
  b.both(v(6.1, -0.25, 44.6), v(8.1, -4.0, 42.2), v(6.6, -4.0, 42.2), v(5.5, -0.65, 44.6), 0x1b1d23);

  // Aletas verticales internas dentro del canal en U invertida siguiendo el remate diagonal.
  slab(
    b,
    [v(2.5, -3.9, 29.0), v(2.5, -3.9, 42.2), v(2.5, -0.62, 44.8), v(2.5, -2.15, 35.6)],
    v(-0.28, 0, 0),
    [metalDark, 0x16181e, metal],
  );
  // Remates metálicos laterales en los hombros de popa junto al motor elevado.
  for (let i = 0; i < 3; i++) b.boxes(7.0 - i * 0.25, 1.4 + i * 2.1, 40.6, 1.2, 0.75, 0.6, i % 2 ? metal : metalDark);

  // 5. Tres aletas (deriva dorsal vertical y dos paneles laterales) con formas angulosas facetadas.
  // Helper local para trazar la franja amarilla siguiendo tramos convexos del borde de cada aleta.
  const addFinTrim = (
    poly: readonly (readonly [number, number])[],
    indices: readonly number[],
    width: number,
    mapPt: (y: number, z: number) => Vec3,
    rootInnerZ: number,
  ): void => {
    const inner = indices.map((polyIdx, idx): readonly [number, number] => {
      const [y, z] = poly[polyIdx];
      if (idx === 0) return [y, rootInnerZ];
      let ny = 0, nz = 0;
      if (idx > 0) {
        const [py, pz] = poly[indices[idx - 1]];
        const dy = y - py, dz = z - pz, len = Math.hypot(dy, dz) || 1;
        ny += -dz / len;
        nz += dy / len;
      }
      if (idx < indices.length - 1) {
        const [qy, qz] = poly[indices[idx + 1]];
        const dy = qy - y, dz = qz - z, len = Math.hypot(dy, dz) || 1;
        ny += -dz / len;
        nz += dy / len;
      }
      const nLen = Math.hypot(ny, nz) || 1;
      return [y + (ny / nLen) * width, z + (nz / nLen) * width];
    });
    for (let i = 0; i < indices.length - 1; i++) {
      const [y0, z0] = poly[indices[i]], [y1, z1] = poly[indices[i + 1]];
      const [iy0, iz0] = inner[i], [iy1, iz1] = inner[i + 1];
      b.both(mapPt(y0, z0), mapPt(iy0, iz0), mapPt(iy1, iz1), mapPt(y1, z1), accent);
    }
  };

  // Deriva dorsal clásica (fiel al perfil trapezoidal original, ligeramente estilizada para la popa Mk.II).
  const deriva: Panel = [v(0.5, 14.9, 30.6), v(0.5, 13.0, 44.8), v(0.5, 29.6, 50.4), v(0.5, 29.6, 42.8)];
  slab(b, deriva, v(-1, 0, 0), [hull, hull, accent], true);
  b.both(v(0.66, 14.9, 30.6), v(0.66, 14.9, 32.8), v(0.66, 28.0, 43.5), v(0.66, 29.6, 42.8), accent);
  b.both(v(0.66, 29.6, 42.8), v(0.66, 28.0, 42.6), v(0.66, 28.0, 49.8), v(0.66, 29.6, 50.4), accent);
  mark(b, '36', deriva, [0.56, 0.3], v(0, 0, -1), 0.95, hullLight);
  b.lamp(0, 29.0, 50.3, 0.9, 0.6, 0.6, 0xff3a2a);

  const wing: Panel = [v(10.8, 1.9, 25.0), v(9.6, 1.9, 36.2), v(25.8, 0.4, 36.4), v(25.8, 0.4, 27.6)];
  slab(b, wing, v(0, -0.9, 0), [hull, low, hullLight]);
  for (const u of [0.22, 0.78]) patch(b, wing, [u, 0, u + 0.16, 1], hullLight, -0.16);

  // Paneles laterales angulosos: mentón delantero en cuña, meseta superior y popa biselada en el plano x = shieldX(y).
  const shieldX = (y: number): number => 26.6 - ((y + 4.0) / 11.6) * 0.6;
  const shieldPts: readonly (readonly [number, number])[] = [
    [-4.0, 12.8], // base delantera recortada
    [-4.0, 40.0], // base trasera
    [1.2, 46.0],  // espolón trasero inferior
    [4.2, 44.2],  // chaflán trasero superior
    [7.2, 29.8],  // hombro trasero de la meseta
    [7.6, 21.8],  // pico delantero de la meseta
    [1.2, 10.6],  // mentón frontal avanzado en cuña
  ];
  slab(b, shieldPts.map(([y, z]) => v(shieldX(y), y, z)), v(-0.9, 0, 0), [hull, hullDeep, accent]);
  for (const dx of [0.16, -1.06]) {
    addFinTrim(shieldPts, [0, 6, 5, 4, 3], 1.2, (y, z) => v(shieldX(y) + dx, y, z), 14.2);
  }
  const shieldRef: Panel = [
    v(shieldX(-4.0), -4.0, 12.8),
    v(shieldX(-4.0), -4.0, 40.0),
    v(shieldX(3.6), 3.6, 44.6),
    v(shieldX(7.0), 7.0, 22.0),
  ];
  mark(b, '36', shieldRef, [0.56, 0.36], v(0, 0, -1), 1.4, hullLight);
  patch(b, shieldRef, [0.82, 0.44, 0.92, 0.76], dark, 0.16);
  b.lamp(shieldX(2.7), 2.7, 45.1, 0.8, 0.65, 1.3, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CARDENAL: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
