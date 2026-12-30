import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { bolt } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { between, drumNozzle, mark, patch, rivets, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Gran reactor central escoltado por dos reactores auxiliares en la raíz de las aletas. */
const NOZZLES: readonly Nozzle[] = [
  { x: 0, y: 11.2, z: 40.4, radius: 5.2 },
  { x: -10.8, y: 4.8, z: 39.2, radius: 2.3 },
  { x: 10.8, y: 4.8, z: 39.2, radius: 2.3 },
];

/** Azul noche con rayos cian y acentos amarillos (esquema original). */
const PAINT: Paint = { hull: 0x2b2f78, hullDeep: 0x14163c, hullLight: 0xf4e01c, accent: 0x1fe4f2 };

/**
 * Barracuda Mk.II: conserva el fuselaje en aguja alta y la cola de tres aletas gruesas en ancla,
 * afilando la proa con aletas de barbilla más abiertas, barriendo la aleta dorsal hacia atrás,
 * retrasando el borde de ataque de las aletas laterales con winglets en las puntas y añadiendo
 * dos propulsores auxiliares junto al reactor central.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.24), low = shade(hullDeep, 0.8);

  // 1. Fuselaje central en aguja más afilada.
  const rows = body(b, [
    [-50.5, [0, 4.4], [2.4, 4.3], [2.8, 3.2], [2.4, 1.5], [0, 1.5]],
    [-41.5, [0, 6.8], [3.0, 6.7], [4.6, 3.8], [4.2, -1.5], [0, -1.6]],
    [-22.5, [0, 12.8], [3.1, 12.6], [8.6, 4.3], [8.0, -0.3], [0, -0.5]],
    [1.0, [0, 16.8], [4.3, 16.0], [10.6, 6.8], [9.2, 0.5], [0, 0.4]],
    [9.6, [0, 20.0], [3.8, 19.8], [11.4, 8.0], [9.6, 0.8], [0, 0.7]],
    [13.5, [0, 20.0], [4.2, 19.8], [11.8, 8.5], [9.8, 1.0], [0, 0.8]],
    [38.4, [0, 19.8], [5.8, 19.6], [11.2, 9.4], [6.2, 0.8], [0, 0.6]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i % 2 ? hullDeep : low)
        : k === 1 ? (i % 2 ? hull : lit)
          : i === 0 ? hullDeep : i % 2 ? hull : lit
  ), hullDeep, 0x2a2c33);

  patch(b, cell(rows, 1, 0), [0.22, 0, 0.6, 1], hullLight, 0.18);
  seam(b, cell(rows, 1, 0), [0.68, 0.12, 0.96, 0.86], 0.26, low);

  // Barbilla: dos aletas de tiburón más abiertas y alargadas a ras de suelo.
  slab(b, [v(4.2, 3.2, -41.5), v(12.2, 2.2, -21.0), v(8.6, 4.1, -21.0)], v(-0.6, -1.0, 0), [hull, hullDeep, accent]);
  slab(b, [v(4.2, 2.8, -41.5), v(12.2, 2.0, -21.0), v(11.0, -2.0, -21.0), v(4.0, -1.6, -41.5)], v(-1.4, 0, 0), [hullDeep, low, metalDark]);

  // Rayos cian, bloques amarillos, remaches y dorsal numérico (sin texto de nombre).
  bolt(b, cell(rows, 1, 1), [0.04, 0.42], [0.98, 0.36], 4, 0.26, 0.12, accent);
  bolt(b, cell(rows, 2, 1), [0.02, 0.3], [0.6, 0.14], 3, 0.2, 0.09, accent);
  patch(b, cell(rows, 2, 1), [0.5, 0.52, 0.86, 1], hullLight, 0.18);
  patch(b, cell(rows, 2, 2), [0.5, 0, 0.94, 0.94], hullLight, 0.18);
  patch(b, cell(rows, 2, 2), [0.06, 0.1, 0.4, 0.9], shade(hullLight, 0.62), 0.18);
  mark(b, '54', cell(rows, 5, 1), [0.42, 0.52], v(0, 0, -1), 1.75, hullLight);
  seam(b, cell(rows, 5, 1), [0.7, 0.1, 0.95, 0.9], 0.3, hullDeep);
  rivets(b, cell(rows, 3, 1), 4, 2, 0.16, hullDeep);

  // 2. Cabina acristalada tendida y limpia sobre el fuselaje.
  glazing(b, [
    [-21.0, [0, 13.8], [2.8, 13.6], [3.6, 12.4]],
    [-10.0, [0, 16.5], [3.2, 16.2], [5.8, 12.0]],
    [1.0, [0, 18.6], [3.6, 18.2], [7.2, 12.2]],
    [9.6, [0, 20.3], [3.6, 20.1], [4.0, 19.4]],
  ], { tint: 0x27409c, frame: 0x1b1c26, posts: [1, 2] });

  // 3. Aleta dorsal gruesa barrida hacia atrás con canto negro acanalado y espalda metálica.
  const front = [v(3.6, 19.8, 9.6), v(2.3, 27.2, 19.5), v(1.8, 35.4, 24.5)];
  const rear = [v(5.8, 19.6, 38.4), v(4.2, 27.4, 37.8), v(2.6, 35.4, 36.2)];
  const lowSide: Panel = [front[0], rear[0], rear[1], front[1]];
  const topSide: Panel = [front[1], rear[1], rear[2], front[2]];
  b.both(...lowSide, hull);
  b.both(...topSide, lit);
  for (const i of [0, 1]) {
    b.both(front[i], front[i + 1], v(0, front[i + 1].y, front[i + 1].z), v(0, front[i].y, front[i].z), dark);
    b.both(rear[i], rear[i + 1], v(0, rear[i + 1].y, rear[i + 1].z), v(0, rear[i].y, rear[i].z), 0x2f3138);
  }
  b.both(v(0, 35.4, 24.5), v(0, 35.4, 36.2), rear[2], front[2], hullDeep);
  bolt(b, topSide, [0.06, 0.58], [0.94, 0.24], 3, 0.34, 0.16, accent);
  patch(b, lowSide, [0.16, 0.22, 0.52, 0.36], hullLight, 0.18);
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const pr = t < 0.5 ? between(rear[0], rear[1], t * 2) : between(rear[1], rear[2], (t - 0.5) * 2);
    b.beam(v(-pr.x + 0.3, pr.y, pr.z + 0.1), v(pr.x - 0.3, pr.y, pr.z + 0.1), 0.7, 0.7, i % 2 ? metal : metalDark, i % 2 ? metal : metalDark, false);
    if (i < 6) {
      const tf = (i + 1.2) / 7.2;
      const pf = tf < 0.5 ? between(front[0], front[1], tf * 2) : between(front[1], front[2], (tf - 0.5) * 2);
      b.beam(v(-pf.x + 0.3, pf.y, pf.z - 0.1), v(pf.x - 0.3, pf.y, pf.z - 0.1), 0.55, 0.5, metalDark, metalDark, false);
    }
  }
  b.lamp(0, 34.6, 36.5, 1.8, 0.8, 0.6, 0xff3a2a);

  // 4. Aletas laterales gruesas más barridas hacia atrás + winglets ascendentes en las puntas.
  const top: Panel = [v(11.8, 8.4, 13.5), v(11.2, 9.4, 38.8), v(25.2, -0.6, 37.6), v(24.2, -0.2, 18.2)];
  const under: Panel = [v(9.8, 1.0, 13.5), v(6.2, 0.8, 38.4), v(22.4, -4.4, 37.2), v(21.4, -3.8, 18.8)];
  b.both(...top, lit);
  b.both(...under, low);
  b.both(top[0], top[3], under[3], under[0], dark);
  b.both(top[3], top[2], under[2], under[3], hullDeep);
  b.both(top[2], top[1], under[1], under[2], 0x2f3138);
  bolt(b, top, [0.08, 0.82], [0.92, 0.66], 4, 0.22, 0.1, accent);
  seam(b, top, [0.1, 0.08, 0.86, 0.46], 0.34, hullDeep);
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.6) / 8.4;
    b.beam(between(top[1], top[2], t), between(under[1], under[2], t), 0.8, 0.8, i % 2 ? metal : metalDark, i % 2 ? metal : metalDark);
    if (i < 6) b.beam(between(top[0], top[3], t), between(under[0], under[3], t), 0.5, 0.6, metalDark, metalDark);
  }

  // Winglets ascendentes en las puntas de las aletas laterales.
  slab(
    b,
    [
      v(24.0, -0.2, 18.6),
      v(26.2, 7.6, 29.8),
      v(26.0, 7.2, 38.8),
      v(25.0, -0.6, 37.6),
    ],
    v(-1.0, -0.2, 0),
    [hull, hullDeep, accent],
  );
  const wingletOut: Panel = [v(24.0, -0.2, 18.6), v(25.0, -0.6, 37.6), v(26.0, 7.2, 38.8), v(26.2, 7.6, 29.8)];
  patch(b, wingletOut, [0.58, 0.14, 0.88, 0.82], hullLight, 0.18);
  b.lamp(23.1, -2.0, 18.6, 0.7, 0.7, 1.2, 0xffd070);
  b.lamp(25.9, 7.0, 39.0, 0.65, 0.65, 0.7, 0xff3a2a);

  // 5. Triple propulsión en ancla: reactor central grande + dos auxiliares en las raíces.
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const BARRACUDA: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
