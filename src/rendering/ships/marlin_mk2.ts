import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { body, cell, glazing, machinery, patchThrough, slab, stripe } from './forms';
import type { Panel } from './parts';
import { darkNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

// Cuatro toberas grandes, bajas y ajustadas a las cotas del Marlín original.
const NOZZLES: readonly Nozzle[] = [
  { x: -15.2, y: 1.4, z: 39.4, radius: 3.0 },
  { x: 15.2, y: 1.4, z: 39.4, radius: 3.0 },
  { x: -6.6, y: 2.6, z: 39.2, radius: 3.3 },
  { x: 6.6, y: 2.6, z: 39.2, radius: 3.3 },
];

/** Azul eléctrico original, collar de cobre y cola en V a franjas. */
const PAINT: Paint = { hull: 0x2433e2, hullDeep: 0x161d9c, hullLight: 0x6f7cf2, accent: 0xc8803e };
const STRIPE = 0xc9202b;

/**
 * Marlín Mk.II: proa equilibrada en cotas del original, cabina amplia adelantada, fuselaje de
 * cintura estrecha con barquillas en azul original, estabilizadores traseros en V recogidos a la
 * envergadura original y difusor trasero Venturi en U invertida bajo los reactores centrales.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const lit = shade(hull, 1.18), low = shade(hullDeep, 0.72);

  // 1. Proa corta y equilibrada con capó oscuro (misma punta z = -46.5 que el original).
  const nose = body(b, [
    [-46.5, [0, 0.5], [1.8, 0.5], [2.8, 0.0], [2.4, -0.6], [0, -0.6]],
    [-39.5, [0, 3.2], [3.5, 3.0], [6.0, 1.4], [5.2, -1.0], [0, -1.0]],
    [-31.0, [0, 7.2], [5.2, 6.7], [8.8, 3.6], [7.6, -1.3], [0, -1.3]],
    [-20.5, [0, 8.8], [6.8, 8.2], [11.4, 5.2], [10.0, -1.0], [0, -1.0]],
    [-6.0, [0, 9.6], [8.6, 9.2], [13.2, 7.4], [11.8, 0.2], [0, 0.0]],
  ], (i, k) => (k === 3 ? hullDark : k === 2 ? hullDeep : k === 0 ? 0x171a26 : i % 2 ? hull : lit), hullDeep);
  for (let i = 1; i < 4; i++) patch(b, cell(nose, i, 1), [0, 0.02, 1, 0.14], lit);
  patch(b, cell(nose, 0, 1), [0.1, 0.04, 0.95, 0.18], accent);
  mark(b, '62', cell(nose, 0, 0), [0.5, 0.05], v(-1, 0, 0), 0.85, white, [1]);
  seam(b, cell(nose, 2, 2), [0.18, 0.2, 0.9, 0.8], 0.28, hullLight);
  mark(b, '62', cell(nose, 2, 2), [0.58, 0.5], v(0, 0, -1), 0.78, accent);

  // 2. Cabina amplia y adelantada.
  glazing(b, [
    [-31.0, [0, 8.2], [1.6, 8.1], [2.8, 7.5]],
    [-21.5, [0, 12.2], [2.5, 11.9], [6.0, 8.4]],
    [-11.5, [0, 15.1], [3.4, 14.7], [8.2, 9.2]],
    [-2.0, [0, 14.6], [4.8, 14.1], [8.6, 9.6]],
    [7.0, [0, 13.2], [5.2, 12.8], [6.2, 12.4]],
  ], { tint: 0x3f86b8, frame: 0x20232e, posts: [1, 2, 3] });

  // 3. Fuselaje con cintura estrecha y barquillas ajustadas al ancho original (x <= 23.6).
  // El suelo central se recorta desde z = 26.5 para abrir el túnel real del difusor Venturi.
  const back = body(b, [
    [-8.0, [0, 11.6], [5.6, 11.2], [11.2, 8.8], [15.4, 7.0], [16.0, 3.6], [15.2, 0.2], [11.0, -0.5], [0, -0.5]],
    [2.0, [0, 12.8], [5.8, 12.2], [12.6, 9.4], [18.8, 7.6], [20.6, 3.8], [19.8, -0.4], [13.6, -2.4], [0, -2.4]],
    [16.0, [0, 13.0], [4.8, 12.4], [13.2, 9.6], [21.4, 7.8], [23.6, 3.6], [22.6, -0.9], [15.4, -3.6], [0, -3.6]],
    [26.5, [0, 12.3], [4.7, 11.5], [12.8, 9.2], [20.8, 7.2], [22.9, 2.9], [21.9, -1.0], [15.0, -3.7], [11.4, -3.7]],
    [30.0, [0, 12.0], [4.6, 11.2], [12.6, 9.0], [20.6, 7.0], [22.6, 2.6], [21.6, -1.1], [14.8, -3.8], [11.3, -3.8]],
    [38.6, [0, 10.0], [6.0, 8.6], [11.8, 7.8], [19.2, 5.6], [20.6, 1.6], [19.8, -0.9], [14.2, -3.4], [11.2, -3.5]],
  ], (i, k) => (
    k === 0 ? (i > 1 ? lit : hull)
      : k === 1 ? (i > 1 ? hull : lit)
        : k === 2 ? hull
          : k === 3 ? (i % 2 ? hull : hullDeep)
            : k === 4 ? hullDeep
              : k === 5 ? low
                : hullDark
  ), dark);
  // Cierre ventral hasta el arranque del difusor (z = 26.5) y mamparo trasero sellado por encima del túnel.
  b.both(v(0, -3.6, 16.0), v(11.4, -3.7, 26.5), v(0, -3.7, 26.5), v(0, -3.7, 26.5), hullDark);
  b.both(v(0, 10.0, 38.6), v(6.0, 8.6, 38.6), v(11.8, 7.8, 38.6), v(0, 7.8, 38.6), 0x20242f);
  b.both(v(0, 7.8, 38.6), v(11.8, 7.8, 38.6), v(11.2, -1.35, 38.6), v(0, -1.2, 38.6), 0x20242f);
  b.both(v(11.8, 7.8, 38.6), v(19.2, 5.6, 38.6), v(20.6, 1.6, 38.6), v(11.4, 1.6, 38.6), 0x20242f);
  b.both(v(11.4, 1.6, 38.6), v(20.6, 1.6, 38.6), v(19.8, -0.9, 38.6), v(14.2, -3.4, 38.6), 0x20242f);
  b.both(v(11.4, 1.6, 38.6), v(14.2, -3.4, 38.6), v(11.2, -3.5, 38.6), v(11.2, -1.35, 38.6), 0x20242f);

  // Collar de cobre y banda en azul original tras las tomas de aire.
  for (let k = 1; k < 5; k++) {
    stripe(b, back, k, 0, 1, accent, 0, 1);
    stripe(b, back, k, 0, 1, k % 2 ? lit : hull, 1, 2);
  }

  // 4. Rejillas encajadas directamente en la boca frontal oscura existente de cada barquilla (z = -8.0).
  for (const [i, [y, cx, w]] of ([
    [1.0, 13.6, 3.4],
    [2.2, 13.8, 3.6],
    [3.4, 14.1, 3.7],
    [4.6, 14.1, 3.3],
    [5.8, 14.1, 2.9],
  ] as const).entries()) {
    b.boxes(cx, y, -8.1, w, 0.24, 0.5, i % 2 ? metal : metalDark);
  }
  b.boxes(14.0, 3.4, -8.12, 0.22, 5.8, 0.45, accent);
  b.lamp(18.8, 3.7, -2.0, 0.5, 0.9, 1.5, 0xffc94a);

  // Rejillas de refrigeración y piloto trasero horizontal.
  const aft = cell(back, 2, 2, 3, 3), roof = cell(back, 1, 1, 2, 2);
  seam(b, roof, [0.08, 0.1, 0.94, 0.88], 0.28, hullLight);
  for (let i = 0; i < 7; i++) patch(b, roof, [0.16 + i * 0.1, 0.45, 0.22 + i * 0.1, 0.82], dark, 0.16);
  seam(b, aft, [0.1, 0.12, 0.9, 0.88], 0.28, hullLight);
  patch(b, aft, [0.24, 0.28, 0.76, 0.72], hullDeep, 0.16);
  b.lamp(0, 8.6, 38.8, 4.4, 0.85, 0.4, 0xff3a2a);

  // Pequeña aleta dorsal integrada en el lomo trasero.
  body(b, [
    [17.0, [0, 12.9], [0.25, 12.8], [0.9, 12.4], [0, 11.8]],
    [25.5, [0, 15.9], [0.22, 15.7], [0.8, 12.1], [0, 11.4]],
    [35.0, [0, 15.3], [0.2, 15.1], [0.65, 11.0], [0, 10.4]],
    [38.2, [0, 11.6], [0.18, 11.4], [0.5, 9.9], [0, 9.5]],
  ], (_, k) => (k === 0 ? lit : k === 1 ? hull : hullDeep), undefined, hullDeep);

  // 5. Estabilizadores de cola en V recogidos a la envergadura original (x <= 27.6, z <= 44.8).
  slab(
    b,
    [v(20.6, 1.4, 17.0), v(26.6, 16.4, 30.8), v(27.6, 19.4, 42.4), v(26.8, 15.8, 44.8), v(19.8, 0.8, 38.6)],
    v(-1.1, 0.32, 0),
    [hull, hullDeep, hullLight],
  );
  const vFin: Panel = [v(21.2, 1.4, 21.5), v(20.4, 1.0, 38.8), v(26.8, 15.8, 44.6), v(26.4, 16.2, 31.0)];
  const vTail: Panel = [v(22.6, 3.6, 37.2), v(20.4, 1.0, 38.8), v(26.8, 15.8, 44.8), v(27.4, 18.8, 39.8)];
  for (let i = 0; i < 7; i++) patchThrough(b, vTail, [0, i / 7, 1, (i + 1) / 7], i % 2 ? white : STRIPE, 1.2);
  for (let i = 0; i < 5; i++) patch(b, vFin, [0.16 + i * 0.03, 0.18 + i * 0.13, 0.34 + i * 0.03, 0.24 + i * 0.13], accent, 0.14);
  mark(b, '62', vFin, [0.54, 0.52], v(0, 0, -1), 1.35, white);

  // 6. Difusor trasero Venturi en U invertida bajo los reactores centrales y entre los exteriores.
  body(b, [
    [26.5, [0, -3.7], [11.4, -3.7], [12.0, -3.95], [11.4, -3.95], [10.8, -3.85], [0, -3.85]],
    [34.0, [0, -2.2], [11.3, -2.3], [11.9, -3.8], [11.3, -3.8], [10.7, -2.7], [0, -2.6]],
    [38.6, [0, -1.2], [11.2, -1.35], [11.8, -3.6], [11.2, -3.6], [10.6, -1.75], [0, -1.6]],
    [40.8, [0, -0.95, 0.0], [10.8, -1.1, -0.6], [11.4, -3.3, -1.6], [10.8, -3.3, -1.6], [10.2, -1.5, -0.6], [0, -1.35, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0c0e15));
  // Borde trasero biselado del canal para dar grosor sólido al labio del difusor.
  b.both(v(0, -0.95, 40.8), v(10.8, -1.1, 40.2), v(10.2, -1.5, 40.2), v(0, -1.35, 40.8), 0x222630);
  b.both(v(10.8, -1.1, 40.2), v(11.4, -3.3, 39.2), v(10.8, -3.3, 39.2), v(10.2, -1.5, 40.2), 0x222630);

  // Cinco aletas verticales dentro del túnel Venturi siguiendo la rampa ascendente.
  slab(
    b,
    [v(0.24, -3.9, 27.5), v(0.24, -3.3, 39.4), v(0.24, -1.35, 40.6), v(0.24, -3.75, 27.5)],
    v(-0.48, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[3.8, -1.4], [7.6, -1.46]] as const) {
    slab(
      b,
      [v(x, -3.9, 27.5), v(x, -3.3, 39.3), v(x, topY, 40.3), v(x, -3.75, 27.5)],
      v(-0.36, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, -1.15, 40.9, 2.4, 0.4, 0.35, 0xff3a2a, false);

  // 7. Maquinaria central por encima del difusor y 4 toberas en disposición ancha y baja.
  machinery(b, [v(0, -0.8, 38.8), v(11.6, -0.8, 38.8), v(11.6, 2.4, 38.8), v(0, 2.4, 38.8)], 5, 2);
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const MARLIN: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };