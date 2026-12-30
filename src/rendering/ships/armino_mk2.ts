import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { grille, slats } from './decals';
import { body, cell, ribs, slab } from './forms';
import type { Panel } from './parts';
import { between, darkNozzle, frame, mark, patch, seam, shade, skin } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

// Dos toberas principales más grandes a cada lado y dos más pequeñas en vertical en el centro.
const NOZZLES: readonly Nozzle[] = [
  { x: -14.2, y: 2.4, z: 42.0, radius: 3.5 },
  { x: 14.2, y: 2.4, z: 42.0, radius: 3.5 },
  { x: 0, y: 3.6, z: 45.4, radius: 1.9 },
  { x: 0, y: -1.0, z: 44.4, radius: 1.9 },
];

/** Blanco de porcelana con los motores violeta y una cuña roja en el costado (esquema original). */
const PAINT: Paint = { hull: 0xeef0f4, hullDeep: 0x5a48a6, hullLight: 0x7f69ca, accent: 0xd8202a };

/**
 * Armiño Mk.II: mantiene la cápsula blanca de proa baja y las carcasas violeta con bloque negro,
 * evolucionando el alerón delantero con winglets de competición, una toma dorsal integrada tras
 * la cabina, dos derivas traseras cortas sobre los motores y propulsión combinada (dos toberas
 * laterales grandes y dos centrales más pequeñas en vertical).
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const soft = shade(hull, 0.86), cold = shade(hull, 0.72), coal = 0x23252c;

  // 1. Cápsula central blanca ligeramente más afilada de proa a popa.
  const shell = body(b, [
    [-55.5, [0, -0.4], [2.0, -0.5], [2.2, -0.9], [2.0, -1.2], [0, -1.2]],
    [-47.0, [0, 2.0], [3.1, 1.8], [5.0, -0.8], [4.8, -1.3], [0, -1.3]],
    [-36.5, [0, 5.2], [4.4, 5.0], [7.5, -0.6], [7.4, -1.1], [0, -1.3]],
    [-30.5, [0, 7.0], [5.2, 6.8], [8.3, 0.4], [8.6, -1.8], [0, -2.0]],
    [-11.5, [0, 12.1], [5.8, 11.8], [10.8, 3.0], [11.8, -3.9], [0, -4.0]],
    [3.0, [0, 13.4], [5.0, 13.1], [11.8, 5.2], [11.9, -3.9], [0, -4.0]],
    [20.5, [0, 14.3], [4.4, 14.0], [11.2, 7.2], [11.2, -4.0], [0, -4.0]],
    [31.5, [0, 13.0], [3.8, 12.7], [10.4, 9.0], [8.2, -4.0], [0, -4.0]],
    [45.2, [0, 9.6], [2.7, 9.5], [5.6, 6.8, -2.4], [5.0, -4.0, -3.4], [0, -4.0, -3.4]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i < 2 ? soft : i < 5 ? accent : hullDeep)
        : k === 0 ? (i % 2 ? hull : shade(hull, 0.95))
          : i % 2 ? soft : shade(hull, 0.92)
  ), cold, hullDeep);

  // 2. Parabrisas facetado limpio y sin recortes con el casco.
  const roof = cell(shell, 3, 0), [f, r] = [shell[3][1], shell[4][1]];
  const low = v(9.3, 5.8, -13.0), tail = v(9.1, 8.3, -4.2);
  const lift = (p: Vec3, k = 0.28): Vec3 => v(p.x + k, p.y + k, p.z);
  b.both(v(0, 7.35, -30.5), v(0, 12.45, -11.5), lift(r), lift(f), b.glass(0x2a3f86));
  b.both(v(0, 10.0, -20.8), v(0, 12.45, -11.5), lift(r), lift(between(f, r, 0.55)), 0x3a56a6);
  b.both(lift(f), lift(r), lift(tail), lift(low), b.glass(0x1c2a62));
  frame(b, [lift(f), lift(low), lift(tail), lift(r)], 0.6, coal);
  frame(b, [lift(f), lift(r)], 0.5, coal);
  b.beam(v(-5.5, 7.1, -30.7), v(5.5, 7.1, -30.7), 0.6, 0.6, coal, coal, false);
  b.beam(v(-6.1, 12.25, -11.5), v(6.1, 12.25, -11.5), 0.7, 0.7, coal, coal, false);
  patch(b, roof, [0.5, 0, 0.54, 1], coal, 0.52);

  // 3. Toma dorsal integrada tras la cabina (perfil bajo y deportivo).
  body(b, [
    [-4.0, [0, 14.1], [1.9, 13.9], [3.0, 12.6], [0, 12.6]],
    [6.0, [0, 14.7], [2.1, 14.5], [3.3, 13.4], [0, 13.4]],
    [18.5, [0, 14.7], [1.6, 14.5], [2.6, 14.0], [0, 14.0]],
    [25.5, [0, 13.8], [1.1, 13.6], [1.9, 13.3], [0, 13.3]],
  ], (i, k) => (k === 0 ? (i ? hull : hullLight) : k === 1 ? hullDeep : soft), dark, hullDeep);
  b.boxes(0, 13.4, -4.1, 3.2, 0.9, 0.6, coal);

  // Pequeña aleta dorsal a continuación de la toma de aire hasta la popa.
  body(b, [
    [23.0, [0, 14.2], [0.22, 14.1], [0.65, 13.6], [0, 13.2]],
    [32.0, [0, 14.7], [0.2, 14.6], [0.58, 12.8], [0, 12.4]],
    [40.5, [0, 13.9], [0.18, 13.8], [0.48, 10.8], [0, 10.4]],
    [44.2, [0, 10.8], [0.16, 10.6], [0.42, 9.8], [0, 9.5]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hullDeep : hull), undefined, hullDeep);

  // Juntas, trampillas, rejillas y dorsal numérico (sin texto de nombre).
  mark(b, '27', cell(shell, 1, 0), [0.62, 0], v(-1, 0, 0), 0.92, hullDeep, [1]);
  for (let i = 0; i < 4; i++) patch(b, cell(shell, 2, 1), [0.14 + i * 0.2, 0.2, 0.22 + i * 0.2, 0.7], hullDeep, 0.2);
  for (let i = 0; i < 3; i++) patch(b, cell(shell, 1, 1), [0.3 + i * 0.2, 0.3, 0.4 + i * 0.2, 0.8], hullLight, 0.2);
  seam(b, cell(shell, 4, 0), [0.14, 0.12, 0.88, 0.8], 0.26, cold);
  seam(b, cell(shell, 5, 0), [0.1, 0.12, 0.9, 0.8], 0.26, cold);
  patch(b, cell(shell, 5, 1), [0.18, 0.42, 0.76, 0.56], hullDeep, 0.2);
  patch(b, cell(shell, 6, 1), [0.2, 0.3, 0.72, 0.42], accent, 0.2);
  grille(b, cell(shell, 6, 0), [0.2, 0.08, 0.82, 0.7], 6, 3);
  for (const u of [0.2, 0.7]) patch(b, cell(shell, 4, 2), [u, 0.3, u + 0.04, 0.8], 0xffffff, 0.2);

  // 4. Carcasas laterales violeta con frente de láminas y bloque negro acanalado debajo.
  const pod = ribs([
    [0, [11.8, -3.9, -12.5], [19.4, -3.9, -7.4], [19.6, -4.0, -7.4], [19.6, -4.0, -7.4], [11.8, -4.0, -11.5]],
    [0, [11.8, 5.2, 2.8], [20.8, 4.7, 5.2], [23.8, -0.6, 6.2], [25.4, -3.9, 7.2], [11.9, -4.0, 7.2]],
    [0, [10.9, 8.6, 25.5], [21.0, 8.6, 25.5], [23.2, 3.4, 25.5], [25.2, -3.9, 25.5], [10.8, -4.0, 25.5]],
    [0, [8.8, 9.2, 33.8], [21.0, 9.2, 33.8], [22.8, 3.4, 33.8], [24.8, -3.9, 33.8], [8.2, -4.0, 33.8]],
    [0, [6.0, 7.4, 41.8], [20.8, 9.2, 41.2], [22.4, 3.2, 39.5], [24.5, -3.9, 40.8], [5.4, -4.0, 40.8]],
  ]);
  skin(b, pod, (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i ? coal : hullDeep)
        : k === 1 ? (i ? hullDeep : shade(hullDeep, 0.8))
          : i === 0 ? hullDeep : i % 2 ? hullLight : shade(hullLight, 0.92)
  ));
  slats(b, cell(pod, 0, 0), [0.18, 0.16, 0.92, 0.84], 5, false, 0x3c3270);
  for (let i = 1; i < 4; i++) {
    patch(b, cell(pod, i, 2), [0, 0, 1, 0.16], accent, 0.2);
    for (let j = 0; j < 5; j++) patch(b, cell(pod, i, 2), [j / 5 + 0.03, 0.24, j / 5 + 0.11, 0.96], 0x4a4d57, 0.2);
  }
  mark(b, '27', cell(pod, 1, 1), [0.42, 0.5], v(0, 0, -1), 1.35, hull);
  seam(b, cell(pod, 1, 0), [0.1, 0.12, 0.92, 0.88], 0.28, hullDeep);
  seam(b, cell(pod, 2, 0, 4, 1), [0.1, 0.12, 0.92, 0.88], 0.28, hullDeep);

  // 5. Derivas traseras cortas inclinadas hacia fuera sobre las carcasas violeta.
  slab(
    b,
    [
      v(20.9, 8.6, 23.0),
      v(24.4, 14.4, 36.2),
      v(24.2, 14.2, 44.4),
      v(20.8, 9.1, 41.2),
    ],
    v(-1.05, 0.15, 0),
    [hullDeep, coal, hullLight],
  );
  const finOut: Panel = [v(20.9, 8.6, 23.0), v(20.8, 9.1, 41.2), v(24.2, 14.2, 44.4), v(24.4, 14.4, 36.2)];
  patch(b, finOut, [0.68, 0.12, 0.92, 0.86], accent, 0.18);
  patch(b, finOut, [0.36, 0.22, 0.62, 0.42], hull, 0.18);
  b.lamp(24.2, 14.0, 44.5, 0.7, 0.6, 0.9, 0xff3a2a);

  // 6. Popa: faldón violeta, placa negra y soporte mecánico central retranqueado para las toberas verticales.
  b.both(pod[4][0], pod[4][1], pod[4][2], v(6.0, 3.2, 41.0), hullDeep);
  b.both(v(5.4, 3.2, 40.9), pod[4][2], pod[4][3], pod[4][4], coal);
  for (let i = 0; i < 5; i++) b.boxes(0, -2.4 + i * 1.7, 41.3 + i * 0.12, 7.6, 0.8, 0.8, i % 2 ? metalDark : metal);

  // 7. Alerón delantero en flecha pegado al suelo con winglets verticales en los extremos.
  slab(b, [v(2.8, -0.8, -53.2), v(9.2, -2.7, -46.8), v(10.4, -2.7, -35.6), v(7.2, -0.9, -36.0)], v(0, -0.6, 0), [hullDeep, dark, hullLight]);
  const tip: Panel = [v(9.2, -2.6, -47.2), v(10.3, -2.6, -35.6), v(23.4, -2.6, -30.8), v(23.4, -2.6, -39.2)];
  slab(b, tip, v(0, -0.7, 0), [hull, cold, hullLight]);
  patch(b, tip, [0.06, 0.58, 0.94, 0.76], hullDeep, 0.18);
  patch(b, tip, [0.06, 0.82, 0.94, 0.9], hullLight, 0.18);
  // Winglets de competición en las puntas del alerón delantero.
  slab(
    b,
    [
      v(23.4, -2.6, -39.2),
      v(24.3, 1.5, -34.2),
      v(24.3, 1.2, -30.4),
      v(23.4, -2.6, -30.8),
    ],
    v(-0.65, 0, 0),
    [hull, hullDeep, accent],
  );
  b.lamp(23.6, -2.6, -38.4, 0.6, 0.6, 1.4, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const ARMINO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
