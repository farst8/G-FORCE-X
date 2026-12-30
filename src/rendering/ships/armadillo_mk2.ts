import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { body, cell, machinery, slab, stripe } from './forms';
import type { Panel } from './parts';
import { drumNozzle, frame, mark, patch, rivets, seam, shade, tongue } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

const NOZZLES: readonly Nozzle[] = [
  { x: -6.0, y: 2.4, z: 40.4, radius: 4.0 },
  { x: 6.0, y: 2.4, z: 40.4, radius: 4.0 },
];

/** Naranja tostado con franjas claras por los costados y acentos crema (esquema original). */
const PAINT: Paint = { hull: 0xd8601e, hullDeep: 0x96400f, hullLight: 0xf08a4a, accent: 0xf5f0e6 };

/** Lomos en cuña Mk.II acabados en pico: arranque, punta central (con caída y barrido lateral) y pie trasero. */
const RIDGES: ReadonlyArray<readonly [front: readonly number[], crest: readonly number[], foot: readonly number[]]> = [
  [[-28.2, 12.0, 8.6], [-7.4, 24.6, 7.8, 3.4, 2.8], [-11.8, 14.0, 10.4]],
  [[-11.8, 14.0, 10.4], [13.8, 24.7, 8.0, 3.6, 3.0], [9.6, 14.0, 10.8]],
  [[9.6, 14.0, 10.8], [31.4, 19.6, 8.2, 2.7, 2.8], [27.4, 12.0, 10.6]],
  [[27.4, 12.0, 10.6], [45.6, 14.2, 7.6, 3.4, 4.4], [40.2, 7.8, 11.2]],
];

/**
 * Armadillo Mk.II: conserva el casco ancho, blindado y remachado con cuatro lomos acabados en pico,
 * afila la proa con defensas delanteras biseladas, ensancha el parabrisas envolvente,
 * añade dos aletas cortas blindadas en la popa y refuerza los dos reactores de tambor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.12), low = shade(hullDeep, 0.72);

  // 1. Mitad delantera blindada con proa más perfilada y hombros anchos.
  const front = body(b, [
    [-48.4, [0, 0.4], [4.6, 0.3], [6.8, -0.3], [8.8, -1.2], [8.8, -2.9], [0, -3.0]],
    [-44.0, [0, 3.0], [5.8, 2.8], [10.6, 0.4], [15.8, -2.5], [15.8, -2.9], [0, -3.0]],
    [-38.6, [0, 7.2], [6.8, 7.0], [12.4, 3.4], [18.0, -2.2], [18.0, -2.9], [0, -3.0]],
    [-28.2, [0, 12.1], [8.6, 11.9], [15.8, 6.2], [21.6, -2.0], [21.6, -2.9], [0, -3.0]],
    [-12.0, [0, 14.0], [10.2, 13.9], [21.4, 8.2], [27.0, -2.5], [27.0, -2.9], [0, -3.0]],
    [1.0, [0, 14.0], [10.6, 13.9], [22.0, 8.6], [28.4, 0.8], [27.2, -2.9], [0, -3.0]],
    [16.0, [0, 13.8], [10.8, 13.7], [22.2, 8.6], [29.8, 3.8], [27.4, -2.9], [0, -3.0]],
  ], (i, k) => (k === 4 ? hullDark : k === 3 ? low : k === 2 ? (i % 2 ? hull : hullDeep) : i % 2 ? lit : hull), low);

  // 2. Mitad trasera tras el escalón, con costado a plomo y popa algo más ancha.
  const rear = body(b, [
    [16.0, [0, 13.8], [10.8, 13.7], [21.8, 8.5], [26.2, 1.8], [27.0, -2.9], [0, -3.0]],
    [28.4, [0, 12.0], [10.6, 11.9], [20.8, 7.6], [25.0, 2.0], [26.4, -2.8], [0, -3.0]],
    [41.4, [0, 7.8, -1.2], [11.4, 7.6, -1.2], [17.4, 5.4], [19.8, 4.2], [19.8, 3.9], [0, -2.9, -3.2]],
  ], (i, k) => (k === 4 ? low : k === 3 ? hullDeep : k === 2 ? (i ? hullDeep : hull) : i ? hull : lit));

  // Escalón blindado en el flanco.
  slab(b, [front[6][2], front[6][3], front[6][4], v(21.6, 0, 16.0)], v(0, 0, 0.85), [hullDeep, 0x1c1d22, metal]);

  // Defensas delanteras biseladas flanqueando la boca de proa.
  slab(
    b,
    [
      v(7.4, -0.2, -48.6),
      v(13.2, -1.2, -45.6),
      v(16.0, -1.9, -43.4),
      v(14.2, -2.0, -41.8),
      v(6.6, -0.5, -46.8),
    ],
    v(0, -1.0, 0),
    [hullDeep, low, metalDark],
  );

  // Franjas claras de proa a popa, placas remachadas, branquias de flanco y dorsal (sin letras).
  stripe(b, front, 1, 0.3, 0.44, hullLight, 2);
  stripe(b, front, 1, 0.62, 0.72, hullLight, 2);
  stripe(b, front, 2, 0.06, 0.14, hullLight, 0);
  stripe(b, rear, 1, 0.3, 0.44, hullLight);
  stripe(b, rear, 1, 0.62, 0.72, hullLight);
  for (let i = 3; i < 6; i++) seam(b, cell(front, i, 2), [0.06, 0.2, 0.94, 0.86], 0.3, i % 2 ? hullDeep : lit);
  rivets(b, cell(front, 4, 2), 6, 2, 0.12, hullLight);
  rivets(b, cell(front, 5, 2), 6, 2, 0.12, hullLight);
  mark(b, '30', cell(rear, 0, 2), [0.52, 0.52], v(0, 0, -1), 1.4, accent);
  mark(b, '30', cell(front, 1, 0), [0.5, 0], v(-1, 0, 0), 0.92, accent, [1]);
  for (const u of [0.34, 0.5, 0.66]) tongue(b, cell(front, 4, 2), [u + 0.14, 0.62], [u - 0.12, 0.34], 0.16, dark);

  // 3. Parabrisas bajo y envolvente: dos lunas frontales y costados ampliados en cuña sin recortes.
  const up = (p: Vec3, k = 0.26): Vec3 => v(p.x + k * 0.65, p.y + k, p.z);
  const [a, c] = [up(front[2][1]), up(front[3][1])];
  const [e, d] = [up(v(12.0, 3.8, -38.0), 0.32), up(v(15.6, 6.4, -29.0), 0.32)];
  b.both(v(0, 7.5, -38.6), v(0, 12.4, -28.2), c, a, b.glass(0x23367c));
  b.both(v(0, 10.0, -33.4), v(0, 12.4, -28.2), c, v(7.9, 9.8, -33.4), b.glass(0x31489a));
  b.both(a, c, d, e, b.glass(0x18265c));
  frame(b, [v(0, 7.5, -38.6), a, e, d, c, v(0, 12.4, -28.2)], 0.72, 0x24252b);
  frame(b, [a, c], 0.45, 0x24252b);
  b.beam(v(0, 7.7, -38.4), v(0, 12.5, -28.3), 0.6, 0.6, 0x24252b, metalDark, false);

  // Boca de proa y focos ámbar.
  b.boxes(0, -1.5, -48.2, 14.2, 1.5, 1.3, dark);
  for (const x of [2.2, 5.4]) b.lamp(x, -0.2, -48.6, 1.7, 0.6, 0.5, 0xffc94a);

  // 4. Cuatro lomos blindados acabados en pico sobre la espina central, con rejillas en V detrás.
  RIDGES.forEach(([[z0, y0, w0], [z1, y1, w1, drop, sweep], [z2, y2, w2]], i) => {
    const yS1 = y1 - drop, zS1 = z1 - sweep;
    const top: Panel = [v(0, y0, z0), v(0, y1, z1), v(w1, yS1, zS1), v(w0, y0, z0)];
    const back: Panel = [v(0, y1, z1), v(w1, yS1, zS1), v(w2, y2, z2), v(0, y2, z2)];
    b.both(...top, i % 2 ? lit : hull);
    b.both(v(w0, y0, z0), v(w1, yS1, zS1), v(w2, y2, z2), v(w2, y2, z2), hullDeep);
    b.both(...back, 0x1a1b20);
    for (let j = 1; j < 5; j++) {
      const t = j / 5, w = w1 + (w2 - w1) * t - 0.3;
      const yC = y1 + (y2 - y1) * t, zC = z1 + (z2 - z1) * t + 0.2;
      const yS = yS1 + (y2 - yS1) * t, zS = zS1 + (z2 - zS1) * t + 0.2;
      b.beam(v(0, yC, zC), v(w, yS, zS), 0.5, 0.9, 0x8a4418, hull, false);
      b.beam(v(0, yC, zC), v(-w, yS, zS), 0.5, 0.9, 0x8a4418, hull, false);
    }
    b.beam(v(0, y1, z1), v(w1, yS1, zS1), 0.72, 0.72, hullLight, hullLight, false);
    b.beam(v(0, y1, z1), v(-w1, yS1, zS1), 0.72, 0.72, hullLight, hullLight, false);
    b.beam(v(0, y0, z0), v(0, y1, z1), 0.55, 0.55, hullLight, lit, false);
    if (i < 3) patch(b, top, [0.34, 0.28, 0.58, 0.62], accent, 0.2);
    if (i < 3) patch(b, top, [0.65, 0.28, 0.72, 0.62], accent, 0.2);
    seam(b, top, [0.1, 0.12, 0.92, 0.84], 0.3, hullDeep);
  });
  b.lamp(0, 14.4, 45.2, 2.2, 0.65, 0.8, 0xff3a2a);

  // 5. Aletas traseras cortas y blindadas ligeramente inclinadas hacia fuera.
  slab(
    b,
    [
      v(21.4, 7.2, 22.0),
      v(24.6, 13.8, 34.4),
      v(24.2, 14.0, 42.6),
      v(19.2, 5.4, 41.2),
    ],
    v(-1.1, -0.25, 0),
    [hull, hullDeep, hullLight],
  );
  const finSide: Panel = [v(21.4, 7.2, 22.0), v(19.2, 5.4, 41.2), v(24.2, 14.0, 42.6), v(24.6, 13.8, 34.4)];
  patch(b, finSide, [0.64, 0.18, 0.88, 0.78], accent, 0.18);
  b.lamp(24.4, 13.5, 42.6, 0.7, 0.6, 0.6, 0xff3a2a);

  // 6. Popa negra reforzada, maquinaria lateral y dos reactores de tambor más grandes.
  const stern: Panel = [v(0, 7.6, 40.2), v(11.4, 7.5, 40.2), v(11.4, -2.8, 38.2), v(0, -2.8, 38.2)];
  b.both(...stern, 0x24262c);
  b.both(v(11.4, 7.5, 40.2), v(19.8, 4.1, 41.4), v(19.8, 3.9, 41.4), v(11.4, -2.8, 38.2), 0x1a1b20);
  machinery(b, [v(11.4, 0, 39.2), v(17.2, 2.6, 40.6), v(17.2, 4.0, 41.0), v(11.4, 5.4, 40.0)], 2, 1);
  b.beam(v(-11.4, 7.8, 40.4), v(11.4, 7.8, 40.4), 0.85, 0.85, metal, metal, false);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const ARMADILLO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
