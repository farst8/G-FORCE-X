import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { darkNozzle, mark, onPanel, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

const NOZZLES: readonly Nozzle[] = [
  { x: -11.6, y: 4.5, z: 40.4, radius: 3.8 },
  { x: 11.6, y: 4.5, z: 40.4, radius: 3.8 },
];

/** Gris de caza, morro azul marino y escamas azules en las derivas (esquema original). */
const PAINT: Paint = { hull: 0x989ba7, hullDeep: 0x5f6373, hullLight: 0xc4c7d2, accent: 0x2f42b0 };

/**
 * Garza Mk.II: caza aeroespacial con morro azul marino más afilado, canards delanteros,
 * cabina estilizada con cresta dorsal, góndolas en rombo selladas limpiamente al fuselaje,
 * tomas de aire laterales verticales de arriba abajo, alas en flecha y derivas/quillas
 * barridas hacia atrás con sus escamas azules características.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const navy = shade(accent, 0.62), low = shade(hullDeep, 0.8);

  // 1. Fuselaje central estilizado con morro azul marino largo y afilado.
  const hullRows = body(b, [
    [-42.3, [0, 4.0], [2.2, 3.9], [4.0, 2.7, 0.3], [3.0, 1.3], [0, 1.2]],
    [-32.2, [0, 6.2], [3.8, 6.0], [7.4, 2.9, 1.4], [5.2, 0.2], [0, 0.1]],
    [-22.5, [0, 8.2], [4.8, 8.0], [9.8, 2.9, 2.4], [6.8, -0.7, 2.4], [0, -0.8, 2.4]],
    [-10.5, [0, 9.6], [6.4, 8.9], [10.8, 3.6], [8.2, -0.8], [0, -0.9]],
    [4.5, [0, 10.4], [8.0, 9.8], [10.4, 4.6], [8.6, -0.8], [0, -0.9]],
    [13.0, [0, 10.4], [8.0, 9.8], [10.4, 4.6], [8.6, -0.8], [0, -0.9]],
    [22.5, [0, 10.2], [8.0, 9.6], [9.4, 4.6], [8.6, -0.8], [0, -0.9]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i < 2 ? (k === 0 ? accent : k === 1 ? shade(accent, 0.8) : navy)
        : k === 0 ? hullLight
          : k === 1 ? (i % 2 ? hull : shade(hull, 1.08))
            : hullDeep
  ), navy, 0x2c2f38);

  // Morro: franja de transición, sensores y dorsal numérico (sin texto de nombre).
  patch(b, cell(hullRows, 1, 0), [0.88, 0, 0.96, 1], hullLight, 0.2);
  patch(b, cell(hullRows, 1, 1), [0.88, 0, 0.96, 1], hullLight, 0.2);
  seam(b, cell(hullRows, 0, 0), [0.24, 0.14, 0.86, 0.8], 0.26, shade(accent, 1.4));
  mark(b, '48', cell(hullRows, 1, 0), [0.42, 0], v(-1, 0, 0), 0.92, white, [1]);
  for (const x of [1.2, 2.6]) b.boxes(x, 2.5, -42.3, 0.9, 1.3, 0.5, dark);
  mark(b, '48', cell(hullRows, 3, 1), [0.36, 0.56], v(0, 0, -1), 1.2, white);
  seam(b, cell(hullRows, 3, 1), [0.68, 0.14, 0.94, 0.86], 0.28, hullDeep);
  for (let i = 0; i < 4; i++) patch(b, cell(hullRows, 3, 2), [0.2 + i * 0.12, 0.2, 0.26 + i * 0.12, 0.7], metalDark, 0.2);

  // Canards delanteros en flecha en los flancos del morro.
  const canard: Panel = [
    v(8.4, 2.9, -24.5),
    v(15.6, 2.2, -14.8),
    v(15.0, 2.2, -10.8),
    v(10.8, 3.5, -12.0),
  ];
  slab(b, canard, v(0, -0.7, 0), [hull, hullDeep, hullLight]);
  patch(b, canard, [0.12, 0.12, 0.42, 0.88], accent, 0.16);

  // 2. Cabina facetada estilizada y carenado con pequeña cresta dorsal.
  glazing(b, [
    [-16.8, [0, 9.8], [2.7, 9.7], [3.3, 9.3]],
    [-6.8, [0, 12.6], [3.4, 12.3], [5.7, 9.4]],
    [0.8, [0, 14.8], [4.0, 14.4], [7.4, 9.8]],
    [4.5, [0, 15.2], [4.2, 14.8], [8.1, 9.8]],
    [15.8, [0, 16.0], [4.5, 15.7], [4.9, 15.3]],
  ], { tint: 0x2f86c0, frame: 0x3a3d4a, posts: [1, 3] });

  const cowl = body(b, [
    [4.5, [8.0, 9.9], [8.1, 9.8], [8.2, 9.6]],
    [15.8, [4.6, 15.6], [8.0, 9.8], [8.2, 9.5]],
    [26.5, [4.5, 15.9], [7.8, 10.0, -1.6], [8.4, 9.4, -2.0]],
  ], (i, k) => (k ? hullDeep : i ? hull : hullLight));

  const spine = body(b, [
    [15.8, [0, 16.2], [4.6, 15.7]],
    [26.5, [0, 16.2], [4.5, 15.9]],
  ], () => hullLight);
  seam(b, cell(spine, 0, 0), [0.14, 0.1, 0.86, 0.84], 0.28, hullDeep);
  seam(b, cell(cowl, 1, 0), [0.1, 0.12, 0.86, 0.8], 0.28, hullDeep);

  // Pequeña aleta/cresta dorsal sobre el carenado trasero.
  body(b, [
    [16.4, [0, 16.3], [0.22, 16.2], [0.65, 16.0], [0, 15.9]],
    [22.4, [0, 19.0], [0.2, 18.8], [0.6, 16.0], [0, 15.9]],
    [26.5, [0, 18.6], [0.18, 18.4], [0.55, 16.0], [0, 15.9]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hull : hullDeep), undefined, dark);

  const gill: Panel = [v(0, 10.0, 24.9), v(7.8, 10.0, 24.9), v(6.4, 3.8, 22.3), v(0, 3.8, 22.3)];
  b.both(v(0, 16.2, 26.5), v(4.5, 15.9, 26.5), v(7.8, 10.0, 24.9), v(0, 10.0, 24.9), hullDeep);
  b.both(...gill, dark);
  slats(b, gill, [0, 0.06, 0.98, 0.94], 4, true, 0x9a9daa);
  b.both(v(0, 3.8, 22.3), v(6.4, 3.8, 22.3), v(8.6, -0.8, 22.5), v(0, -0.9, 22.5), 0x2c2f38);
  b.lamp(0, 14.0, 26.3, 3.6, 0.8, 0.5, 0xff3a2a);

  // 3. Góndolas en rombo cerradas que se estrechan en popa en un carenado hexagonal centrado en las toberas circulares.
  const pod = body(b, [
    [8.8, [8.2, 9.8], [12.4, 7.8], [16.6, 4.7], [14.6, -0.8], [8.6, -0.8], [7.1, 4.0], [8.2, 9.8]],
    [12.8, [8.4, 9.8], [13.8, 7.8], [19.4, 4.7], [17.0, -0.8], [8.6, -0.8], [7.0, 4.0], [8.4, 9.8]],
    [22.0, [8.9, 9.6], [14.0, 8.6], [18.2, 4.6], [15.6, -0.4], [8.8, -0.4], [6.8, 4.2], [8.9, 9.6]],
    [33.6, [9.1, 8.9], [14.1, 8.9], [16.65, 4.5], [14.1, 0.1], [9.1, 0.1], [6.55, 4.5], [9.1, 8.9]],
    [35.6, [9.15, 8.75], [14.05, 8.75], [16.5, 4.5], [14.05, 0.25], [9.15, 0.25], [6.7, 4.5], [9.15, 8.75]],
    [39.2, [9.3, 8.45], [13.9, 8.45], [16.15, 4.5], [13.9, 0.55], [9.3, 0.55], [7.05, 4.5], [9.3, 8.45]],
  ], (i, k) => (
    i === 3 ? metal
      : k === 0 ? (i > 1 ? hullLight : hull)
        : k === 1 ? hull
          : k === 2 ? hullDeep
            : k === 5 ? hull : low
  ), hullDeep, dark);

  // Juntas y bandas azules sobre las góndolas.
  seam(b, cell(pod, 1, 1), [0.24, 0.14, 0.92, 0.86], 0.28, hullDeep);
  seam(b, cell(pod, 2, 0, 3, 2), [0.12, 0.12, 0.8, 0.88], 0.28, hullDeep);
  patch(b, cell(pod, 2, 1), [0.28, 0.28, 0.54, 0.72], accent, 0.24);

  // 4. Alas en flecha cortas (menos envergadura horizontal) ancladas al canto exterior de cada góndola.
  // Tomas de aire laterales verticales con conducto profundo hacia el interior de la nave.
  body(b, [
    [4.2, [8.6, 8.6], [14.4, 8.1], [16.0, 4.6], [14.8, 0.2], [8.6, 0.2], [8.6, 8.6]],
    [13.4, [8.4, 9.7], [14.0, 7.9], [19.1, 4.7], [16.8, -0.75], [8.6, -0.75], [8.4, 9.7]],
  ], (_, k) => (
    k === 0 ? hullLight
      : k === 1 ? hull
        : k === 2 ? hullDeep
          : low
  ), undefined, hullDeep);
  // Labio biselado y túnel interior hueco metido hacia dentro hasta z = 8.6 con fondo negro.
  body(b, [
    [4.2, [8.6, 8.6], [14.4, 8.1], [16.0, 4.6], [14.8, 0.2], [8.6, 0.2], [8.6, 8.6]],
    [4.7, [10.4, 7.9], [13.9, 7.5], [15.3, 4.6], [14.2, 0.8], [10.4, 0.8], [10.4, 7.9]],
    [8.6, [10.7, 7.4], [13.6, 7.0], [14.8, 4.6], [13.8, 1.3], [10.7, 1.3], [10.7, 7.4]],
  ], (i) => (i === 0 ? metalDark : 0x10131a), undefined, 0x07080c);
  // Rejilla negra en 3D incrustada dentro del conducto, con lamas profundas y doble nervio vertical.
  const slatRows: readonly [number, number, number][] = [
    [1.4, 10.6, 14.0],
    [2.4, 10.6, 14.4],
    [3.4, 10.6, 14.8],
    [4.4, 10.6, 15.1],
    [5.4, 10.6, 14.8],
    [6.4, 10.6, 14.3],
    [7.3, 10.6, 13.7],
  ];
  for (const [y, x0, x1] of slatRows) {
    b.boxes((x0 + x1) * 0.5, y, 5.55, x1 - x0, 0.28, 1.65, dark);
  }
  b.boxes(12.2, 4.4, 5.45, 0.28, 6.6, 1.55, 0x161920);
  b.boxes(13.6, 4.4, 5.45, 0.28, 6.4, 1.55, 0x161920);

  // Alas en flecha cortas ancladas desde el canto exterior de cada góndola hasta las derivas.
  const wing: Panel = [
    v(19.0, 4.8, 13.2),
    v(15.9, 4.8, 37.8),
    v(24.4, 4.3, 38.6),
    v(23.8, 4.3, 21.6),
  ];
  slab(b, wing, v(0, -1.0, 0), [hull, hullDeep, hullLight]);
  seam(b, wing, [0.26, 0.16, 0.88, 0.86], 0.3, hullDeep);
  patch(b, wing, [0.91, 0.04, 0.99, 0.96], hullDeep, 0.2);
  patch(b, wing, [0.02, 0.06, 0.14, 0.94], accent, 0.2);

  // 5. Derivas altísimas y quillas ventrales más recogidas en ancho, barridas hacia atrás con escamas azules.
  const fin: Panel = [v(23.8, 3.8, 21.6), v(24.4, 3.8, 38.6), v(28.4, 27.6, 41.4), v(28.0, 27.6, 32.0)];
  const keel: Panel = [v(23.8, 3.8, 21.6), v(24.4, 3.8, 38.6), v(27.0, -4.6, 39.8), v(26.6, -4.6, 26.8)];
  slab(b, fin, v(-1.0, 0, 0), [hull, hullDeep, hullLight]);
  slab(b, keel, v(-1.0, 0, 0), [hullDeep, low, hullLight]);

  const scale = (panel: Panel, u: number, w: number, du: number, dw: number): void => {
    for (const lift of [0.18, -1.2]) {
      const at = (x: number, y: number): Vec3 => onPanel(panel, u + x * du, w + y * dw, lift);
      b.both(at(-1, 0), at(-0.6, -0.9), at(0.6, -0.9), at(1, 0), accent);
      b.both(at(1, 0), at(0.6, 0.9), at(-0.6, 0.9), at(-1, 0), shade(accent, 1.3));
    }
  };
  for (let i = 0; i < 6; i++) scale(fin, 0.8 - i * 0.02, 0.1 + i * 0.16, 0.13 + i * 0.012, 0.07);
  scale(keel, 0.8, 0.26, 0.13, 0.2);
  scale(keel, 0.82, 0.74, 0.13, 0.2);
  b.lamp(28.2, 27.8, 40.2, 0.8, 0.6, 1.6, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const GARZA: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
