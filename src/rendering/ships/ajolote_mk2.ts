import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, machinery, patchThrough, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, frame, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

const NOZZLES: readonly Nozzle[] = [
  { x: -5.8, y: 2.0, z: 37.2, radius: 4.2 },
  { x: 5.8, y: 2.0, z: 37.2, radius: 4.2 },
];

/** Verde agua con el lomo rojo y ribetes en la popa (esquema original). */
const PAINT: Paint = { hull: 0x35ada4, hullDeep: 0x1f6f6c, hullLight: 0xdcf0ec, accent: 0xe0222e };

/**
 * Ajolote Mk.II: conserva el volumen ancho y macizo del original con caparazón rojo en punta,
 * cabina híbrida sin solapes, tres pares de branquias laterales rojas y alerón trasero ancho
 * inclinado hacia el centro sobre los dos reactores de tambor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.14), low = shade(hullDeep, 0.74), wine = shade(accent, 0.7);

  // 1. Lomo central alto con caparazón rojo en punta.
  const hump = body(b, [
    [-47.5, [0, 3.6], [3.4, 3.4], [3.6, 3.1]],
    [-42.5, [0, 8.6], [3.0, 8.4], [6.4, 4.0]],
    [-34.0, [0, 14.0], [4.1, 13.8], [13.2, 5.6]],
    [-30.0, [0, 15.8], [4.7, 15.5], [14.8, 6.4]],
    [-20.0, [0, 17.1], [6.8, 16.9], [17.8, 8.0]],
    [-13.5, [0, 17.3], [7.2, 17.1], [18.0, 8.3]],
    [10.5, [0, 15.9], [7.8, 15.7], [18.2, 9.2]],
    [22.5, [0, 11.9], [9.0, 11.7], [17.4, 7.6]],
    [34.5, [0, 8.4], [11.0, 8.1], [17.8, 5.6]],
  ], (i, k) => (
    i < 5
      ? (k ? (i % 2 ? accent : shade(accent, 0.86)) : i % 2 ? shade(accent, 1.12) : accent)
      : i === 5
        ? (k ? hull : accent)
        : k ? hullDeep : i % 2 ? hull : lit
  ));

  // Cierre en punta del caparazón rojo contra el lomo verde agua.
  const red = (p: Vec3): Vec3 => v(p.x + 0.12, p.y + 0.16, p.z);
  b.both(red(hump[5][1]), red(hump[6][1]), red(hump[5][2]), red(hump[5][2]), shade(accent, 0.9));
  frame(b, [red(hump[1][2]), red(hump[3][2]), red(hump[5][2]), red(hump[6][1])], 0.6, wine);
  b.beam(v(-7.9, 16.0, 10.6), v(7.9, 16.0, 10.6), 0.6, 0.6, wine, wine, false);
  seam(b, cell(hump, 5, 0), [0.1, 0.12, 0.62, 0.8], 0.3, wine);

  // 2. Cabina híbrida: frente facetada y laterales amplios integrados en una cúpula glazing sin recortes.
  glazing(b, [
    [-42.5, [0, 9.1], [2.7, 8.9], [4.0, 7.8]],
    [-34.0, [0, 14.5], [3.8, 14.2], [8.6, 10.15]],
    [-30.0, [0, 17.3], [4.5, 16.9], [10.0, 11.2]],
    [-20.0, [0, 18.2], [5.4, 17.8], [10.4, 14.35]],
    [-13.5, [0, 17.5], [5.4, 17.35], [6.8, 17.2]],
  ], { tint: 0x2c4290, frame: 0x26282f, posts: [1, 2, 3] });

  // 3. Aletas anchas y macizas del casco (volumen completo) que se abren en dos colas traseras.
  const fin = body(b, [
    [-47.5, [3.5, 3.2], [3.6, 3.1], [3.4, 2.7], [0, 2.7]],
    [-30.0, [14.6, 6.4], [17.2, 5.4], [14.8, -3.2], [0, -3.4]],
    [-20.5, [17.6, 7.9], [25.8, 6.9], [27.2, -3.9], [0, -4.0]],
    [-7.5, [18.0, 8.6], [27.0, 8.1], [28.4, -3.9], [0, -4.0]],
    [6.5, [18.2, 9.2], [28.4, 9.3], [29.6, -3.9], [0, -4.0]],
    [20.5, [17.6, 7.7], [26.8, 7.0], [27.8, -3.9], [0, -4.0]],
    [34.5, [17.8, 5.6], [25.0, 4.5], [25.8, -3.9], [0, -4.0]],
  ], (i, k) => (k === 2 ? hullDark : k === 1 ? (i === 0 ? hullDeep : i % 2 ? hullDeep : shade(hullDeep, 1.16)) : i % 2 ? hull : lit), low);

  body(b, [
    [34.5, [11.0, 8.1], [17.8, 5.6], [25.0, 4.5], [25.8, -3.9], [11.2, -4.0], [11.0, 8.1]],
    [44.6, [22.4, 3.0], [22.8, 2.9], [24.0, 2.6], [24.3, -3.9], [22.6, -4.0], [22.4, 3.0]],
  ], (_, k) => (k === 4 ? 0x1f2126 : k === 3 ? hullDark : k === 2 ? hullDeep : k ? hull : lit), undefined, 0x1f2126);

  // Franjas blanco-menta del lomo, ribetes rojos de popa, rejillas y dorsal (sin texto de nombre).
  for (const z of [-3.5, 1.5]) {
    patch(b, cell(hump, 5, 1), [(z + 13.5) / 24.0, 0.6, (z + 16.0) / 24.0, 1], hullLight, 0.2);
    patch(b, cell(fin, 3, 0), [(z + 7.5) / 14.0, 0, (z + 10.0) / 14.0, 1], hullLight, 0.2);
  }
  for (const [u0, u1] of [[0.24, 0.44], [0.52, 0.62], [0.7, 0.8]] as const) {
    patch(b, cell(hump, 7, 1), [u0, 0, u1, 1], accent, 0.2);
    for (const k of [0, 1]) patch(b, cell(fin, 5, k), [u0, 0, u1, 1], accent, 0.2);
  }
  for (const i of [6, 7]) slats(b, cell(hump, i, 0), [0.26, 0, 0.84, 0.66], 6, true, hull);
  patch(b, cell(fin, 1, 0), [0.2, 0, 0.62, 1], hullLight, 0.18);
  for (const [w0, w1] of [[0.02, 0.24], [0.34, 0.52], [0.62, 0.78]] as const) {
    patch(b, cell(fin, 0, 2), [0.5, w0, 0.98, w1], dark, 0.2);
  }
  mark(b, '41', cell(fin, 3, 1), [0.5, 0.52], v(0, 0, -1), 1.7, hullLight);
  for (const i of [2, 4]) seam(b, cell(fin, i, 0), [0.08, 0.14, 0.92, 0.86], 0.3, hullDeep);
  b.lamp(29.0, 9.1, 5.2, 0.6, 0.6, 1.6, 0xffd070);

  // 4. Branquias aerodinámicas laterales: 3 pares de aletillas rojas en el borde superior del hombro.
  const gills: readonly [number, number, number, number][] = [
    [-22.0, 22.6, 6.4, 4.4],
    [-13.0, 24.0, 7.4, 5.0],
    [-3.5, 25.1, 8.4, 4.6],
  ];
  for (const [z0, xBase, yMid, span] of gills) {
    slab(
      b,
      [
        v(xBase, yMid + 0.3, z0),
        v(xBase + span, yMid + 2.1, z0 + 6.4),
        v(xBase + span * 0.85, yMid + 1.6, z0 + 8.4),
        v(xBase - 0.5, yMid - 0.2, z0 + 5.6),
      ],
      v(0, -0.75, 0),
      [accent, wine, shade(accent, 1.15)],
    );
  }

  // 5. Alerón en arco: nace ancho sobre las colas y se inclina hacia el centro al subir.
  const leg: Panel = [v(20.0, 7.2, 23.5), v(21.4, 4.8, 36.2), v(16.2, 21.4, 46.4), v(16.2, 22.1, 37.8)];
  slab(b, leg, v(-1.0, -0.2, 0), [hull, hullDeep, hullLight]);
  for (const u of [0.28, 0.56]) patchThrough(b, leg, [u, 0, u + 0.14, 1], accent, 1.0);
  const bar: Panel = [v(0, 22.3, 37.8), v(0, 21.6, 46.4), v(16.2, 21.6, 46.4), v(16.2, 22.3, 37.8)];
  slab(b, bar, v(0, -0.85, 0), [hull, hullDeep, hullLight]);
  for (const u of [0.28, 0.56]) patch(b, bar, [u, 0, u + 0.14, 1], accent, 0.18);
  b.lamp(0, 21.5, 46.6, 9.0, 0.75, 0.5, 0xff3a2a);

  // 6. Popa negra a lo ancho con rejillas, maquinaria lateral y los dos reactores de tambor.
  b.both(v(0, 8.4, 34.5), v(11.0, 8.1, 34.5), v(11.2, -4.0, 34.5), v(0, -4.0, 34.5), 0x202228);
  slats(b, [v(0, 7.6, 34.7), v(10.0, 7.4, 34.7), v(10.0, 6.2, 34.7), v(0, 6.2, 34.7)], [0, 0, 1, 1], 5, false, metalDark);
  machinery(b, [v(12.2, -3.0, 35.6), v(21.4, -3.0, 44.2), v(21.4, 2.0, 44.2), v(12.2, 5.4, 35.6)], 3, 1);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const AJOLOTE: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
