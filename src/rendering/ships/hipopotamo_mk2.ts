import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab, stripe } from './forms';
import type { Panel } from './parts';
import { darkNozzle, mark, patch, rivets, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en fila en la popa (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -11.3, y: 5.3, z: 37.8, radius: 2.7 },
  { x: 11.3, y: 5.3, z: 37.8, radius: 2.7 },
  { x: -3.8, y: 5.3, z: 37.8, radius: 2.7 },
  { x: 3.8, y: 5.3, z: 37.8, radius: 2.7 },
];

/** Violeta con cinturón azul noche y acentos amarillos (paleta original). */
const PAINT: Paint = { hull: 0x8a48d0, hullDeep: 0x4c2488, hullLight: 0xe6dff2, accent: 0xffd21e };

/**
 * Hipopótamo Mk.II: reinterpretación aerodinámica que sustituye las formas cúbicas de tanque por
 * dos pontones esculpidos con tomas frontales 3D, un fuselaje central en cuña enlazado por
 * alerones-puente delanteros, cabina fastback con toma dorsal hueca, derivas traseras cantadas
 * unidas por un alerón barrido y un difusor Venturi ventral bajo los cuatro reactores.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.14), low = shade(hullDeep, 0.76), navy = 0x1d1c52;

  // 1. Pontones laterales esculpidos (sustituyen los patines planos de trineo).
  const skid = body(b, [
    [-41.2, [14.0, -0.4], [18.5, -0.4], [19.6, -1.6], [18.8, -3.2], [14.0, -3.2], [14.0, -0.4]],
    [-30.0, [13.2, 2.6], [20.6, 2.6], [23.8, -0.4], [24.2, -4.0], [13.2, -4.0], [13.2, 2.6]],
    [-8.0, [12.8, 3.8], [21.2, 3.8], [25.2, 0.2], [25.0, -4.0], [12.8, -4.0], [12.8, 3.8]],
    [18.0, [12.8, 4.4], [21.0, 4.4], [24.8, 0.6], [24.4, -4.0], [12.8, -4.0], [12.8, 4.4]],
    [36.0, [13.2, 3.6], [20.0, 3.6], [23.2, 0.2], [22.6, -4.0], [13.2, -4.0], [13.2, 3.6]],
    [39.8, [14.0, 2.0], [18.8, 2.0], [20.4, -0.8], [19.6, -3.2], [14.0, -3.2], [14.0, 2.0]],
  ], (i, k) => (
    k === 0 ? (i % 2 ? hull : lit)
      : k === 1 ? (i === 0 ? navy : hull)
        : k === 2 ? navy
          : k === 3 ? hullDark
            : hullDeep
  ), navy, 0x262832);

  stripe(b, skid, 1, 0.56, 0.96, navy, 1, 5);
  stripe(b, skid, 0, 0.72, 0.86, accent, 1, 4);
  for (const i of [1, 2, 3]) {
    seam(b, cell(skid, i, 0), [0.06, 0.12, 0.94, 0.82], 0.28, hullDeep);
    for (let j = 0; j < 2; j++) {
      patch(b, cell(skid, i, 0), [0.2 + j * 0.42, 0.24, 0.36 + j * 0.42, 0.52], j % 2 ? metalDark : dark, 0.16);
    }
  }
  // Toma de aire frontal 3D en la proa de cada pontón y faros LED rasgados.
  b.both(v(14.4, -0.8, -41.25), v(18.2, -0.8, -41.25), v(18.6, -2.8, -41.25), v(14.4, -2.8, -41.25), 0x0e1016);
  for (const y of [-1.4, -2.2]) b.boxes(16.4, y, -41.35, 3.6, 0.22, 0.4, y === -1.4 ? accent : metalDark);
  b.lamp(19.0, -1.0, -40.7, 0.7, 0.5, 1.2, 0xfff0c0);
  b.lamp(24.0, 0.4, -22.0, 0.5, 0.5, 2.2, accent);
  for (let i = 0; i < 3; i++) b.boxes(17.2, -2.2 + i * 1.15, 39.9, 5.4 - i * 0.5, 0.42, 0.45, i % 2 ? metal : metalDark);

  // 2. Casco central en cuña más largo y perfilado, empotrado sólidamente en ambos pontones.
  const hullRows = body(b, [
    [-35.0, [0, 3.6], [5.8, 3.5], [7.2, 2.8], [6.8, 2.0], [0, 1.9]],
    [-24.0, [0, 6.2], [7.4, 6.2], [10.8, 4.8], [12.6, 0.8], [0, 0.6]],
    [-10.0, [0, 9.6], [8.6, 9.6], [14.2, 7.6], [14.8, 0.6], [0, 0.5]],
    [10.0, [0, 11.4], [9.0, 11.4], [14.8, 9.0], [15.0, 0.8], [0, 0.7]],
    [26.0, [0, 11.2], [8.8, 11.2], [14.6, 8.8], [15.0, 1.2], [0, 1.1]],
    [36.2, [0, 10.6], [8.6, 10.6], [14.4, 8.4], [14.6, 1.8], [0, 1.7]],
  ], (i, k) => (
    k === 3 ? (i ? hullDark : hullLight)
      : k === 2 ? (i === 0 ? hullLight : i % 2 ? hull : shade(hull, 0.92))
        : k === 1 ? navy
          : i === 0 ? navy : hullDeep
  ), navy, 0x20222a);

  // Detalles del casco: colmillo claro, dorsal '29', respiraderos y remaches en el cinturón azul noche.
  patch(b, cell(hullRows, 0, 0), [0.18, 0.16, 0.82, 0.84], hullLight, 0.16);
  patch(b, cell(hullRows, 0, 3), [0.36, 0, 0.64, 1], hull, 0.16);
  stripe(b, hullRows, 2, 0, 0.12, navy);
  fang(b, cell(hullRows, 1, 2), [0.02, 0.98], [0.54, 0.1], 0.85, hullLight);
  mark(b, '29', cell(hullRows, 2, 2), [0.5, 0.24], v(0, 0, -1), 1.1, hullLight);
  mark(b, '29', cell(hullRows, 0, 0), [0.5, 0], v(-1, 0, 0), 0.72, navy, [1]);
  for (const w of [0.42, 0.72]) {
    for (let i = 0; i < 6; i++) patch(b, cell(hullRows, 4, 2), [0.24 + i * 0.11, w, 0.3 + i * 0.11, w + 0.18], dark, 0.18);
  }
  rivets(b, cell(hullRows, 2, 1), 7, 1, 0.14, hullDeep);
  // Toma de aire frontal baja bajo el morro central con labio amarillo.
  b.boxes(0, 2.7, -35.1, 10.8, 0.9, 0.45, 0x101218);
  b.boxes(0, 2.15, -35.2, 11.4, 0.28, 0.55, accent);

  // Alerones-puente delanteros en flecha uniendo el morro central con la proa de ambos pontones.
  const frontBridge: Panel = [
    v(6.4, 2.2, -32.4),
    v(14.6, 1.2, -34.6),
    v(14.6, 1.8, -24.0),
    v(10.6, 2.6, -21.0),
  ];
  slab(b, frontBridge, v(0, -1.15, 0), [navy, hullDark, accent]);
  patch(b, frontBridge, [0.16, 0.1, 0.84, 0.28], hullLight, 0.14);

  // 3. Cabina acristalada tendida y más baja, apoyada exactamente sobre hullRows.
  glazing(b, [
    [-24.0, [0, 6.45], [4.2, 6.35], [6.6, 6.15]],
    [-15.0, [0, 12.6], [4.8, 12.2], [7.8, 8.35]],
    [-6.0, [0, 14.6], [5.4, 14.2], [8.4, 9.9]],
    [4.0, [0, 15.2], [5.8, 14.8], [8.6, 10.8]],
  ], { tint: 0x2f7cc0, frame: 0x201d38, posts: [1, 2, 3] });

  // 4. Lomo fastback inclinado hacia la popa + toma de aire dorsal 3D hueca (sustituye la joroba cúbica).
  const roof = body(b, [
    [4.0, [0, 15.2], [5.8, 14.8], [8.6, 10.8]],
    [14.0, [0, 15.4], [6.0, 15.0], [8.9, 11.3]],
    [22.0, [0, 14.8], [5.8, 14.4], [8.8, 11.2]],
    [36.2, [0, 10.8], [6.8, 10.7], [8.6, 10.6]],
  ], (i, k) => (
    i === 2 && k === 0 ? 0x1a1c24
      : k === 0 ? (i ? lit : hull)
        : i === 0 ? hullLight : hullDeep
  ), undefined, 0x20222a);

  slats(b, cell(roof, 2, 0), [0.1, 0.04, 0.9, 0.92], 6, false, hull);
  seam(b, cell(roof, 0, 0), [0.12, 0.14, 0.88, 0.84], 0.28, hullDeep);
  patch(b, cell(roof, 0, 1), [0.24, 0.2, 0.78, 0.74], hull, 0.16);
  mark(b, '29', cell(roof, 1, 1), [0.5, 0.5], v(0, 0, -1), 1.15, accent);

  // Toma de aire dorsal 3D integrada sobre el lomo.
  const scoop = body(b, [
    [10.8, [0, 18.0], [3.2, 17.7], [4.4, 15.1], [0, 15.1]],
    [18.5, [0, 18.2], [3.4, 17.9], [4.8, 14.9], [0, 14.9]],
    [28.5, [0, 14.8], [2.4, 14.6], [3.8, 12.8], [0, 12.8]],
  ], (i, k) => (k === 0 ? (i ? hull : lit) : k === 1 ? navy : low), 0x101218, hullDeep);
  b.both(v(0, 17.6, 10.75), v(2.9, 17.3, 10.75), v(3.9, 15.2, 10.75), v(0, 15.2, 10.75), 0x0c0e14);
  for (const y of [15.9, 16.8]) b.boxes(0, y, 10.65, 6.2, 0.24, 0.5, y === 16.8 ? accent : metalDark);
  b.boxes(0, 16.4, 10.6, 0.34, 2.2, 0.55, metalDark);
  patch(b, cell(scoop, 0, 0), [0.16, 0.08, 0.84, 0.32], accent, 0.14);

  // 5. Pilones verticales alineados con la pared vertical del casco + alerón trasero ensanchado.
  const fin: Panel = [
    v(14.4, 8.2, 26.8),
    v(14.4, 7.8, 36.2),
    v(14.4, 20.9, 39.8),
    v(14.4, 20.9, 32.8),
  ];
  slab(b, fin, v(-0.9, 0, 0), [hull, navy, accent]);
  patch(b, fin, [0.22, 0.62, 0.86, 0.82], hullLight, 0.16);
  patch(b, fin, [0.16, 0.2, 0.78, 0.34], accent, 0.16);
  b.lamp(13.95, 20.6, 39.9, 0.7, 0.6, 0.6, 0xff3a2a);

  const rearWing: Panel = [
    v(0, 20.2, 33.4),
    v(0, 20.2, 39.4),
    v(14.2, 20.2, 39.4),
    v(14.2, 20.2, 33.4),
  ];
  slab(b, rearWing, v(0, -0.8, 0), [navy, hullDeep, accent]);
  patch(b, rearWing, [0.1, 0.06, 0.28, 0.94], accent, 0.14);
  patch(b, rearWing, [0.72, 0.06, 0.9, 0.94], hullLight, 0.14);
  b.lamp(0, 19.8, 39.5, 6.4, 0.48, 0.42, 0xff3a2a, false);

  // 6. Difusor Venturi ventral encajado entre los dos pontones bajo los cuatro reactores.
  body(b, [
    [18.0, [0, -2.6], [13.4, -2.6], [13.4, -3.4], [0, -3.4]],
    [28.0, [0, -0.8], [13.4, -0.8], [13.4, -1.6], [0, -1.6]],
    [36.8, [0, 1.8], [13.4, 1.8], [13.4, 1.0], [0, 1.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 2 ? 0x0e1118 : metalDark), 0x161820, 0x181b22);
  // Cinco aletas verticales del difusor naciendo del suelo del túnel Venturi.
  slab(
    b,
    [v(0.24, -3.8, 19.5), v(0.24, -2.4, 36.6), v(0.24, 1.1, 36.6), v(0.24, -2.8, 19.5)],
    v(-0.48, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const x of [4.4, 8.8]) {
    slab(
      b,
      [v(x, -3.8, 19.5), v(x, -2.4, 36.6), v(x, 1.1, 36.6), v(x, -2.8, 19.5)],
      v(-0.38, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, 1.4, 36.9, 3.2, 0.45, 0.35, 0xff3a2a, false);

  // 7. Remate trasero de los motores y los cuatro reactores en fila.
  b.boxes(7.5, 5.4, 36.4, 0.7, 7.6, 0.7, metalDark);
  b.boxes(0, 9.6, 36.4, 24.0, 0.6, 0.7, metal);
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const HIPOPOTAMO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };