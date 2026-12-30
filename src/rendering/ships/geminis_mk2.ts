import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import type { Rib } from './forms';
import { body, cell, glazing, slab, stripe } from './forms';
import type { Panel } from './parts';
import { checks, drumNozzle, frame, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Distancia del eje de la nave al de cada casco (cotas exactas al original). */
const HULL_X = 13.3;

const NOZZLES: readonly Nozzle[] = [
  { x: -HULL_X, y: 2.3, z: 40.4, radius: 3 },
  { x: HULL_X, y: 2.3, z: 40.4, radius: 3 },
];

/** Añil en las cubiertas y gris de camuflaje en los costados (paleta original). */
const PAINT: Paint = { hull: 0x2b2f96, hullDeep: 0x55575e, hullLight: 0xc9c7cc, accent: 0xf3f4f8 };

/** Media sección de un casco, del lomo a la quilla: se completa con su simétrica respecto al eje del casco. */
type Half = readonly [z: number, ...points: ReadonlyArray<readonly [x: number, y: number]>];
const whole = ([z, ...points]: Half): Rib => [
  z,
  ...points.map(([x, y]) => [HULL_X + x, y] as const),
  ...[...points].reverse().map(([x, y]) => [HULL_X - x, y] as const),
];

/**
 * Géminis Mk.II: catamarán de dos cascos gemelos afilados, unidos por delante mediante un alerón
 * delantero de doble plano y por detrás con un alerón elevado que enlaza ambas derivas de cuadros.
 * Ambas cabinas usan material de cristal real con marco completo por ambos costados.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.22), low = shade(hullDeep, 0.7);

  // 1. Cascos gemelos ligeramente más afilados en proa.
  const sections: readonly Half[] = [
    [-50.5, [0, -3.3], [1.6, -3.3], [3.6, -3.6], [3.8, -3.85], [3.8, -4.0]],
    [-43.5, [0, 2.2], [2.0, 1.9], [4.9, -2.4], [5.3, -3.4], [5.4, -4.0]],
    [-25.0, [0, 4.3], [2.4, 3.8], [5.5, 0], [6.4, -1.6], [6.7, -4.0]],
    [-4.0, [0, 6.3], [2.8, 5.7], [5.9, 2.6], [7.3, 0.6], [7.9, -4.0]],
    [5.0, [0, 7.0], [4.4, 7.0], [6.4, 3.8], [7.6, 1.0], [8.1, -4.0]],
    [18.0, [0, 8.0], [6.1, 6.0], [7.0, 3.8], [8.2, 1.5], [8.4, -4.0]],
    [25.6, [0, 9.8], [3.9, 9.4], [7.0, 4.4], [8.2, 1.5], [8.1, -3.0]],
    [34.6, [0, 7.5], [3.9, 7.0], [6.8, 3.8], [8.1, 1.4], [7.5, -1.7]],
    [39.2, [0, 5.8], [3.9, 5.4], [4.6, 3.0], [4.8, 1.0], [4.6, -1.0]],
  ];
  const strip = (k: number): number => (k > 4 ? 8 - k : k);
  const rows = body(b, sections.map(whole), (i, k) => {
    const s = strip(k);
    if (k === 4) return hullDark;
    if (i > 5) return s === 0 ? (i % 2 ? hullDeep : shade(hullDeep, 1.15)) : s === 1 ? hullDeep : low;
    return s === 0 ? (i % 2 ? hull : lit) : s === 1 ? hull : s === 2 ? hullDeep : (i % 2 ? low : hullDeep);
  }, hullDeep, dark);

  // Filete claro, camuflaje de placas en costados, dorsal '26' y luces frontales.
  for (const k of [1, 7]) stripe(b, rows, k, k === 1 ? 0.7 : 0.14, k === 1 ? 0.86 : 0.3, hullLight, 0, 6);
  patch(b, cell(rows, 0, 0), [0.05, 0, 0.2, 1], hullLight, 0.2);
  patch(b, cell(rows, 0, 8), [0.05, 0, 0.2, 1], hullLight, 0.2);
  for (let i = 1; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      patch(b, cell(rows, i, 3), [j * 0.32 + 0.04, ((j * 5 + i) % 3) * 0.16, j * 0.32 + 0.2, 0.6 + ((j + i) % 2) * 0.36], hullLight, 0.16);
    }
  }
  for (let i = 0; i < 7; i++) patch(b, cell(rows, 4, 3), [0.1 + i * 0.12, 0.22, 0.16 + i * 0.12, 0.9], dark, 0.24);
  for (const k of [0, 8]) patch(b, cell(rows, 6, k), [0.12, 0.1, 0.62, 0.8], hullLight, 0.2);
  mark(b, '26', cell(rows, 6, 2), [0.42, 0.45], v(0, 0, -1), 1.2, accent);
  mark(b, '26', cell(rows, 1, 0), [0.24, 0.2], v(-1, 0, 0), 0.7, accent);
  seam(b, cell(rows, 2, 0), [0.1, 0.1, 0.9, 0.8], 0.26, lit);
  seam(b, cell(rows, 2, 8), [0.1, 0.2, 0.9, 0.9], 0.26, lit);
  b.lamp(HULL_X, -2.5, -49.2, 2.2, 0.5, 0.5, 0xfff0c8);

  // Pequeños estabilizadores bajos en los flancos exteriores de cada casco.
  const outerFin: Panel = [
    v(HULL_X + 7.4, -1.6, 18.0),
    v(HULL_X + 9.6, -2.2, 28.5),
    v(HULL_X + 9.3, -2.2, 35.0),
    v(HULL_X + 7.2, -1.2, 34.4),
  ];
  slab(b, outerFin, v(0, -0.65, 0), [hull, low, hullLight]);
  patch(b, outerFin, [0.32, 0.14, 0.86, 0.36], accent, 0.14);

  // 2. Cabinas gemelas con material de cristal real (sin `opaque`) y marco simétrico en ambos bordes.
  glazing(b, ([
    [-6.6, [0, 6.2], [0.1, 6.2], [0.3, 6.0]],
    [1.6, [0, 9.4], [1.3, 9.0], [3.6, 6.8]],
    [9.2, [0, 12.8], [1.9, 12.4], [5.2, 6.9]],
    [18.0, [0, 11.4], [2.6, 10.9], [6.2, 6.1]],
    [25.6, [0, 9.9], [3.6, 9.6], [3.9, 9.4]],
  ] as readonly Half[]).map(whole), { tint: 0x2f7cc0, frame: 0x2a2d38, posts: [2, 3] });
  for (const s of [-1, 1]) {
    frame(b, [
      v(HULL_X + s * 0.3, 6.0, -6.6),
      v(HULL_X + s * 3.6, 6.8, 1.6),
      v(HULL_X + s * 5.2, 6.9, 9.2),
      v(HULL_X + s * 6.2, 6.1, 18.0),
      v(HULL_X + s * 3.9, 9.4, 25.6),
    ], 0.55, 0x2a2d38);
  }

  // 3. Alerón delantero de doble plano uniendo ambos cascos por delante (empotrado en las proas).
  const frontWing: Panel = [
    v(0, -1.3, -43.2),
    v(0, -1.1, -34.2),
    v(9.4, -2.0, -31.8),
    v(9.4, -2.2, -39.6),
  ];
  slab(b, frontWing, v(0, -0.85, 0), [hull, low, accent]);
  patch(b, frontWing, [0.06, 0.04, 0.24, 0.96], accent, 0.14);
  patch(b, frontWing, [0.78, 0.04, 0.92, 0.96], hullLight, 0.14);

  const frontFlap: Panel = [
    v(0, -0.45, -35.8),
    v(0, -0.15, -32.6),
    v(9.2, -1.05, -30.6),
    v(9.2, -1.35, -33.6),
  ];
  slab(b, frontFlap, v(0, -0.42, 0), [lit, hullDeep, hullLight]);
  slab(
    b,
    [v(0.32, -1.8, -41.5), v(0.32, -1.5, -34.2), v(0.32, -0.2, -32.8), v(0.32, -0.5, -35.8)],
    v(-0.64, 0, 0),
    [metalDark, metalDark, metal],
    true,
  );
  b.lamp(0, -1.72, -43.3, 4.2, 0.42, 0.38, 0xfff0c8, false);

  // 4. Derivas gemelas de cuadros y alerón trasero puente uniendo ambos cascos por detrás.
  const fin: Panel = [
    v(HULL_X + 0.4, 8.8, 26.0),
    v(HULL_X + 0.4, 5.4, 38.8),
    v(HULL_X + 0.4, 21.8, 43.2),
    v(HULL_X + 0.4, 21.8, 36.2),
  ];
  slab(b, fin, v(-0.8, 0, 0), [accent, accent, hullLight]);
  for (const lift of [0.16, -0.96]) checks(b, fin, [0, 0, 1, 1], 4, 6, dark, lift);
  b.lamp(HULL_X, 22.0, 42.0, 0.7, 0.6, 1.2, 0xff3a2a);

  // Alerón trasero uniendo las dos derivas (definido de x = 0 a HULL_X y reflejado simétricamente).
  const rearWing: Panel = [
    v(0, 20.6, 36.8),
    v(0, 20.6, 43.2),
    v(HULL_X, 19.8, 42.2),
    v(HULL_X, 19.8, 35.8),
  ];
  slab(b, rearWing, v(0, -0.9, 0), [hull, low, accent]);
  patch(b, rearWing, [0.06, 0.04, 0.24, 0.96], accent, 0.14);
  patch(b, rearWing, [0.84, 0.04, 0.94, 0.96], hullLight, 0.14);
  b.lamp(0, 20.15, 43.3, 6.4, 0.5, 0.45, 0xff3a2a, false);

  // 5. Puente trasero en cuña uniendo ambos cascos por debajo con rampa difusora Venturi (alineado con los aletines exteriores).
  const rearDiffuser = body(b, [
    [18.0, [0, 0.2], [5.0, 0.5], [6.8, 0.5], [6.8, -2.8], [5.0, -2.8], [0, -2.6]],
    [24.5, [0, 0.9], [5.2, 1.2], [7.0, 1.2], [7.0, -2.0], [5.2, -2.0], [0, -1.2]],
    [30.5, [0, 1.6], [5.4, 1.8], [7.2, 1.6], [7.2, -1.3], [5.4, -0.9], [0, 0.1]],
    [35.0, [0, 2.2], [5.6, 2.2], [7.5, 1.8], [7.5, -0.9], [5.6, -0.3], [0, 1.0]],
  ], (i, k) => (
    k === 0 ? (i % 2 ? hull : lit)
      : k === 1 ? hullDeep
        : k === 4 ? 0x10131a
          : k === 3 ? 0x161922
            : low
  ), 0x16181f, 0x1a1c24);
  patch(b, cell(rearDiffuser, 1, 0), [0.16, 0.08, 0.84, 0.24], hullLight, 0.14);
  patch(b, cell(rearDiffuser, 2, 0), [0.16, 0.08, 0.84, 0.28], accent, 0.14);
  b.lamp(0, 1.6, 35.1, 2.8, 0.48, 0.38, 0xff3a2a, false);

  // Quilla central y aletas verticales del difusor bajo el puente trasero.
  slab(
    b,
    [v(0.22, -3.3, 19.0), v(0.22, -2.2, 34.8), v(0.22, 1.2, 34.8), v(0.22, -1.6, 19.0)],
    v(-0.44, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topRear] of [[2.4, 0.6], [4.6, 0.1]] as const) {
    slab(
      b,
      [v(x, -3.3, 19.2), v(x, -2.2, 34.8), v(x, topRear, 34.8), v(x, -1.8, 19.2)],
      v(-0.36, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }

  // 6. Popa: marcos con ranuras, difusores compactos bajo cada reactor y los dos reactores de tambor.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.boxes(HULL_X + side * 3.7, 0.4 + i * 1.6, 39.4, 0.9, 0.8, 0.6, metalDark);
  }
  b.boxes(HULL_X, -1.2, 39.6, 7.6, 0.45, 2.2, 0x1a1c22);
  for (const dx of [-2.2, 0, 2.2]) b.boxes(HULL_X + dx, -0.5, 39.8, 0.36, 1.3, 1.8, metalDark);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const GEMINIS: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };