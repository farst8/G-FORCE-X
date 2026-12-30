import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, frame, mark, onPanel, patch, rivets, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en popa: dos centrales principales grandes y dos exteriores auxiliares. */
const NOZZLES: readonly Nozzle[] = [
  { x: -5.4, y: 6.6, z: 42.6, radius: 3.6 },
  { x: 5.4, y: 6.6, z: 42.6, radius: 3.6 },
  { x: -13.6, y: 5.8, z: 42.2, radius: 2.6 },
  { x: 13.6, y: 5.8, z: 42.2, radius: 2.6 },
];

/** Arena con faldón granate y bandas oscuras en la cubierta (esquema original). */
const PAINT: Paint = { hull: 0xdcc85a, hullDeep: 0xa08c34, hullLight: 0xf4e69a, accent: 0xb0202c };

/**
 * Búnker Mk.II: mantiene la arquitectura de carro flotante sobre faldón granate, cuello acanalado
 * y caja blindada en cuña; añade defensas delanteras tipo ariete, placas de blindaje lateral,
 * cabina más baja y ancha, torreta ensanchada con cápsulas laterales de sensores, un arco
 * deflector trasero y propulsión cuádruple.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const wine = shade(accent, 0.62), navy = 0x23294e, lit = shade(hull, 1.08);

  // 1. Faldón granate de barcaza algo más alargado en proa y popa.
  const skirt = body(b, [
    [-38.8, [0, 2.5], [11.6, 2.5], [12.0, 2.2], [0, 1.9]],
    [-30.2, [0, 2.5], [24.6, 2.5], [24.2, 1.5], [0, -0.5]],
    [-19.0, [0, 2.5], [24.8, 2.5], [22.4, -4.0], [0, -4.0]],
    [8.0, [0, 2.5], [24.8, 2.5], [22.4, -4.0], [0, -4.0]],
    [35.2, [0, 2.5], [24.6, 2.5], [22.0, -4.0], [0, -4.0]],
    [41.8, [0, 2.5], [18.4, 2.5], [18.2, 2.2], [0, 2.0]],
  ], (_, k) => (k === 0 ? shade(accent, 0.8) : k === 1 ? wine : hullDark));

  for (let i = 1; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      seam(b, cell(skirt, i, 1), [j / 3 + 0.02, 0.16, (j + 1) / 3 - 0.02, 0.84], 0.4, shade(accent, 0.4));
    }
  }
  frame(b, [skirt[0][1], skirt[1][1], skirt[4][1], skirt[5][1]], 0.9, accent);
  for (const z of [-24, 32]) b.lamp(24.8, 1.4, z, 0.5, 0.8, 2.0, 0xffb03a);

  // Defensas blindadas tipo ariete en los costados de la proa del faldón.
  slab(
    b,
    [
      v(11.4, 2.7, -39.2),
      v(17.8, 2.6, -36.8),
      v(23.6, 2.6, -31.1),
      v(21.2, 2.6, -29.0),
      v(10.8, 2.6, -36.8),
    ],
    v(0, -1.6, 0),
    [metalDark, dark, metal],
  );
  // Barra parachoques central con nervios metálicos uniendo el ariete en la proa.
  b.boxes(0, 2.2, -39.1, 21.0, 1.1, 1.2, metalDark);
  for (const x of [0, 4.2, 8.4]) b.boxes(x, 2.3, -39.7, 1.1, 1.4, 0.9, metal);
  b.lamp(14.6, 2.0, -38.3, 2.4, 0.65, 0.5, 0xffd890);

  // 2. Bloque trasero de motores ensanchado para las 4 toberas (unido directamente al faldón).
  const block = body(b, [
    [28.0, [0, 10.8], [13.8, 10.8], [18.4, 5.6], [18.4, 2.5]],
    [41.6, [0, 10.8], [13.8, 10.8], [18.4, 5.6], [18.4, 2.5]],
  ], (_, k) => (k === 1 ? 0x6d717c : metalDark), undefined, 0x23252b);
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 3; k++) {
      patch(b, cell(block, 0, k), [i / 6 + 0.02, 0, i / 6 + 0.09, 1], k ? metal : shade(metal, 0.86), 0.24);
    }
  }

  // 3. Caja blindada en cuña asentada directamente sobre el faldón granate (sin separación).
  const box = body(b, [
    [-38.3, [0, 5.4], [11.6, 5.3], [12.0, 2.4], [0, 2.4]],
    [-30.4, [0, 9.2], [13.6, 9.1], [24.2, 2.4], [0, 2.4]],
    [-17.5, [0, 15.0], [18.0, 14.9], [24.4, 2.4], [0, 2.4]],
    [3.0, [0, 15.0], [18.0, 14.9], [24.4, 2.4], [0, 2.4]],
    [23.5, [0, 15.0], [18.0, 14.9], [24.4, 2.4], [0, 2.4]],
    [29.2, [0, 10.8], [13.8, 10.8], [24.0, 2.4, -1.2], [0, 2.4]],
  ], (i, k) => (k === 2 ? hullDark : k === 1 ? (i === 1 ? hull : i === 4 ? hullDeep : i % 2 ? hull : lit) : i < 2 ? lit : hull), hullDeep);

  // Bandas antideslizantes azul marino en la cubierta.
  for (const [i, u0, u1] of [[2, 0.02, 0.3], [2, 0.66, 0.98], [3, 0.3, 0.46], [3, 0.72, 0.96]] as const) {
    patch(b, cell(box, i, 0), [u0, 0, u1, 0.98], navy, 0.16);
    for (const u of [u0 - 0.07, u1 + 0.02]) {
      patch(b, cell(box, i, 0), [Math.max(0, u), 0, Math.min(1, u + 0.05), 0.98], hullLight, 0.16);
    }
  }

  // Placas de blindaje lateral añadido (spaced armor) integradas hasta la base del casco.
  const shield: Panel = [
    v(21.1, 10.4, -16.0),
    v(21.1, 10.4, 19.5),
    v(24.7, 3.6, 18.2),
    v(24.7, 3.6, -14.8),
  ];
  slab(b, shield, v(-0.9, 0.35, 0), [hull, hullDeep, accent]);
  patch(b, shield, [0.06, 0.12, 0.94, 0.26], accent, 0.16);
  patch(b, shield, [0.1, 0.42, 0.42, 0.66], navy, 0.16);
  // Respiraderos oscuros en la parte baja del blindaje lateral.
  for (let i = 0; i < 6; i++) {
    patch(b, shield, [0.1 + i * 0.14, 0.74, 0.18 + i * 0.14, 0.92], dark, 0.18);
  }

  // Morro: dorsal numérico (sin texto de nombre), faros rasgados y remaches.
  mark(b, '64', cell(box, 1, 0), [0.5, 0], v(-1, 0, 0), 1.15, accent, [1]);
  for (const side of [0.36, 0.72]) {
    b.both(
      ...([[0.2, side], [0.1, side + 0.24], [0.3, side + 0.26], [0.42, side + 0.04]].map(([u, w]) =>
        onPanel(cell(box, 0, 0), u + 0.3, w, 0.2),
      ) as unknown as Panel),
      side < 0.5 ? 0xffd890 : 0x1c1f26,
    );
  }
  rivets(b, cell(box, 1, 1), 5, 2, 0.14, hullDeep);
  for (const i of [2, 3]) rivets(b, cell(box, i, 1), 6, 2, 0.1, hullDeep);
  mark(b, '64', cell(box, 3, 1), [0.58, 0.175], v(0, 0, -1), 1.0, navy);
  seam(b, cell(box, 2, 1), [0.14, 0.1, 0.62, 0.32], 0.34, hullDeep);

  // Popa de la caja: persiana y chaflanes oscuros.
  slats(b, cell(box, 4, 0), [0.1, 0, 0.94, 0.72], 4, false, 0x7a6b28);
  patch(b, cell(box, 4, 1), [0.24, 0.12, 0.8, 0.5], navy, 0.2);

  // 4. Cabina blindada ligeramente más aerodinámica: parabrisas tendido en V suave y techo perfilado.
  const cab = body(b, [
    [-17.8, [0, 15.1], [9.2, 15.0, 2.2], [9.4, 14.9, 2.2]],
    [-4.2, [0, 19.9], [6.4, 19.7, 0.8], [11.4, 14.9]],
    [5.4, [0, 20.6], [7.0, 20.4], [11.8, 14.9]],
    [21.4, [0, 20.0], [6.6, 19.8], [11.2, 14.9]],
  ], (i, k) => (
    i === 2
      ? (k ? hull : lit)
      : i === 0
        ? (k ? b.glass(0x20306e) : b.glass(0x35509c))
        : k ? b.glass(0x1b2860) : b.glass(0x2c4186)
  ), undefined, hullDeep);

  frame(b, [v(0, 15.2, -17.8), cab[0][1], cab[1][1], v(0, 19.9, -4.2)], 0.75, metalDark);
  frame(b, [cab[1][1], cab[2][1], cab[2][2], cab[0][2]], 0.75, metalDark);
  b.beam(v(0, 15.2, -17.8), v(0, 19.9, -4.2), 0.55, 0.55, metalDark, metal, false);
  // Visera blindada en cuña acompañando la flecha del parabrisas.
  slab(
    b,
    [v(0, 20.0, -4.0), v(0, 19.3, -7.8), v(6.6, 19.1, -6.2), v(6.4, 19.8, -3.4)],
    v(0, -0.5, 0),
    [hullDeep, dark, accent],
  );
  for (let i = 0; i < 6; i++) patch(b, cell(cab, 2, 1), [0.16 + i * 0.13, 0.36, 0.22 + i * 0.13, 0.72], dark, 0.2);
  for (let i = 0; i < 3; i++) b.boxes(0, 16.0 + i * 1.45, 21.6, 14.4 - i * 2, 0.75, 0.5, i % 2 ? navy : hullLight);

  // 5. Torreta ensanchada asentada sobre el nuevo techo perfilado, con doble módulo frontal y cápsulas.
  const turret = body(b, [
    [6.4, [0, 20.5], [6.8, 20.3], [6.9, 20.2]],
    [9.6, [0, 24.0], [5.2, 23.9], [6.9, 20.1]],
    [18.8, [0, 23.8], [5.2, 23.7], [6.7, 19.9]],
    [21.4, [0, 20.0], [6.5, 19.8], [6.6, 19.7]],
  ], (i, k) => (k ? hullDeep : i === 1 ? hullLight : hull));

  seam(b, cell(turret, 1, 0), [0.14, 0.1, 0.86, 0.8], 0.36, hullDeep);
  patch(b, cell(turret, 0, 0), [0.2, 0.1, 0.8, 0.8], navy, 0.2);

  // Doble cañón corto / telémetro táctico saliendo del frente de la torreta.
  b.boxes(0, 22.1, 6.2, 5.2, 2.0, 3.2, metalDark);
  for (const x of [1.45]) {
    b.boxes(x, 22.1, 2.2, 1.0, 1.0, 6.8, dark);
    b.boxes(x, 22.1, -1.4, 1.25, 1.25, 1.0, metal);
  }

  // Cápsulas laterales blindadas acopladas a la torreta.
  b.boxes(8.0, 22.0, 14.2, 2.4, 2.4, 7.6, hullDeep);
  b.boxes(8.0, 22.0, 10.2, 1.8, 1.6, 0.6, dark);
  b.boxes(8.0, 23.3, 14.2, 2.2, 0.4, 6.8, accent);

  // Doble antena trasera inclinada y baliza ámbar.
  b.beam(v(5.6, 23.6, 17.4), v(6.4, 28.0, 20.4), 0.28, 0.28, metal);
  b.beam(v(3.4, 23.8, 18.2), v(3.8, 26.8, 20.2), 0.24, 0.24, metalDark);
  b.lamp(0, 24.5, 12.2, 2.8, 0.8, 1.2, 0xff7a2a);

  // 6. Arco deflector blindado sobre el bloque trasero de motores.
  const leg: Panel = [v(16.0, 8.2, 29.6), v(16.4, 7.8, 39.2), v(13.6, 16.6, 41.2), v(13.6, 17.1, 35.6)];
  slab(b, leg, v(-1.1, -0.2, 0), [hull, hullDeep, accent]);
  const bar: Panel = [v(0, 17.2, 35.6), v(0, 16.7, 41.2), v(13.6, 16.7, 41.2), v(13.6, 17.2, 35.6)];
  slab(b, bar, v(0, -0.9, 0), [hull, hullDeep, accent]);
  patch(b, bar, [0.18, 0.14, 0.82, 0.42], navy, 0.16);
  b.lamp(0, 16.5, 41.4, 6.2, 0.7, 0.5, 0xff3a2a);

  // Separadores verticales en popa y 4 reactores de tambor.
  for (const x of [0, 9.8, 17.6]) b.boxes(x, 6.4, 41.8, 0.8, 7.2, 0.8, metalDark);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const BUNKER: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
