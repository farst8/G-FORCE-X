import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, mark, onPanel, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';
import { CANID_PAINT } from './zorro';

/** Dos reactores centrales apilados en la torre y dos exteriores en las vainas (cotas originales). */
const NOZZLES: readonly Nozzle[] = [
  { x: -18.0, y: 1.8, z: 41.6, radius: 3.2 },
  { x: 18.0, y: 1.8, z: 41.6, radius: 3.2 },
  { x: 0, y: 1.0, z: 42.6, radius: 3.4 },
  { x: 0, y: 11.2, z: 42.0, radius: 3.4 },
];

/** Los colores del Zorro, un punto más oscuros (paleta original del Chacal). */
const PAINT: Paint = { ...CANID_PAINT, hull: 0x90101f };

/**
 * Chacal Mk.II: evolución más felina y depredadora ajustada a las cotas exactas del original
 * (largo 92.5, ancho 47.0 y alto <= 25.7). Conserva el morro largo carmesí con banda turquesa,
 * cabina retrasada, torre central con dos reactores apilados y vainas exteriores; añade hocico
 * partido en dos colmillos con toma de aire frontal, canards de mejilla, puentes musculares con
 * difusor inferior, tomas profundas en las vainas con collar hexagonal en popa, pequeñas garras
 * enrasadas al flanco y dos derivas en forma de orejas de chacal.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.2), low = shade(hullDeep, 0.72), sea = shade(accent, 0.72);

  // 1. Morro largo retraído en proa para que los colmillos rematen exactamente en z = -49.9.
  const nose = body(b, [
    [-45.4, [0, 3.2], [3.4, 3.1], [5.1, 1.3], [6.6, -0.4], [6.4, -1.0], [0, -1.0]],
    [-31.5, [0, 5.0], [3.6, 4.9], [6.5, 2.7], [8.8, 0.3], [8.5, -1.6], [0, -1.7]],
    [-15.0, [0, 7.2], [3.8, 7.1], [7.6, 4.6], [11.1, 1.6], [10.7, -2.4], [0, -2.5]],
    [-1.5, [0, 9.0], [3.8, 8.9], [8.2, 5.7], [12.3, 2.3], [11.9, -3.2], [0, -3.3]],
    [8.5, [0, 9.6], [5.5, 9.4], [8.8, 6.2], [13.2, 2.9], [13.0, -4.0], [0, -4.0]],
    [20.4, [0, 9.6], [7.8, 9.0], [9.6, 6.6], [12.9, 3.0], [13.0, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 4 ? hullDark
      : k === 3 ? hullDeep
        : k === 0 ? (i % 2 ? lit : hull)
          : k === 1 ? (i % 2 ? hull : lit)
            : i % 2 ? shade(hull, 0.86) : hull
  ), 0x0b0d12);

  // Banda turquesa / verde mar a lo largo de la parte baja de los costados.
  for (let i = 0; i < 4; i++) {
    patch(b, cell(nose, i, 3), [i ? 0 : 0.4, 0.04, 1, 0.24], accent, 0.14);
    patch(b, cell(nose, i, 3), [0, 0.52, 1, 1], sea, 0.14);
  }

  // Hocico partido: dos colmillos delanteros integrados en los flancos hasta z = -49.9.
  body(b, [
    [-49.9, [3.8, 1.05], [4.5, 1.0], [5.1, -0.25], [4.9, -0.95], [3.8, -0.95], [3.8, 1.05]],
    [-45.0, [3.4, 2.8], [5.0, 2.55], [6.6, 0.25], [6.4, -1.0], [3.4, -1.0], [3.4, 2.8]],
    [-38.5, [4.0, 3.4], [5.7, 3.1], [7.8, 0.55], [7.5, -1.3], [4.0, -1.3], [4.0, 3.4]],
  ], (_, k) => (
    k === 0 ? lit
      : k === 1 ? hull
        : k === 2 ? accent
          : k === 3 ? hullDark
            : hullDeep
  ), hullLight, hullDeep);

  // Visera superior adelantada, lamas 3D dentro de la boca y splitter inferior del mentón.
  body(b, [
    [-47.6, [0, 2.45], [3.65, 2.25], [3.65, 1.85], [0, 2.05]],
    [-45.0, [0, 3.2], [3.65, 3.0], [3.65, 2.35], [0, 2.55]],
  ], (_, k) => (k === 0 ? lit : dark), metalDark);
  for (const [y, w] of [[-0.15, 7.2], [0.65, 7.0], [1.45, 6.6]] as const) {
    b.boxes(0, y, -45.95, w, 0.24, 1.0, y === 0.65 ? metalDark : dark);
  }
  b.boxes(0, 0.65, -46.0, 0.34, 3.15, 1.05, accent);
  slab(
    b,
    [v(0, -1.0, -48.6), v(4.7, -1.0, -47.2), v(4.9, -1.0, -44.0), v(0, -1.0, -44.0)],
    v(0, -0.42, 0),
    [metalDark, dark, accent],
  );
  b.lamp(4.45, 0.05, -49.75, 0.72, 0.38, 0.3, 0xffe6a0);

  // Flechas gemelas características del lomo, juntas y dorsal numérico.
  const arrow = (panel: Panel, at: number, way: number): void => {
    const notch = onPanel(panel, at + way * 0.13, 0, 0.16);
    b.both(onPanel(panel, at, 0, 0.16), onPanel(panel, at + way * 0.3, 0.74, 0.16), notch, notch, hullLight);
  };
  for (const i of [0, 1]) {
    arrow(cell(nose, i, 0), 0.42, -1);
    arrow(cell(nose, i, 0), 0.58, 1);
  }
  mark(b, '82', cell(nose, 2, 0), [0.55, 0], v(-1, 0, 0), 1.0, hullLight, [1]);
  for (const k of [1, 2]) seam(b, cell(nose, 2, k), [0.08, 0.12, 0.94, 0.88], 0.3, hullDeep);
  for (const k of [1, 2]) patch(b, cell(nose, 4, k), [0.02, 0, 0.24, 1], hullLight, 0.16);

  // Canards delanteros («bigotes») empotrados en los flancos del morro.
  const canard: Panel = [
    v(7.6, 1.6, -24.5),
    v(16.4, 0.7, -14.5),
    v(16.0, 0.6, -10.2),
    v(9.6, 2.0, -9.8),
  ];
  slab(b, canard, v(0, -0.75, 0), [hull, hullDeep, accent]);
  patch(b, canard, [0.58, 0.08, 0.92, 0.38], hullLight, 0.14);

  // 2. Cabina acristalada más estilizada y ligeramente alargada hacia delante.
  glazing(b, [
    [-1.5, [0, 9.2], [3.6, 9.1], [3.9, 8.85]],
    [8.5, [0, 13.8], [4.5, 13.5], [6.2, 9.3]],
    [18.4, [0, 14.7], [5.0, 14.4], [8.0, 9.0]],
    [20.6, [0, 14.8], [5.3, 14.5], [6.2, 13.4]],
  ], { tint: 0x26409c, frame: 0x1e1a22, posts: [1, 2, 3] });

  // 3. Torre central ajustada a la altura original (<= 21.7) con toma frontal y espina articulada.
  const tower = body(b, [
    [20.3, [0, 21.0], [2.2, 20.8], [5.3, 14.5], [7.9, 9.0], [12.9, 3.0], [13.0, -4.0], [0, -4.0]],
    [35.8, [0, 16.9], [3.6, 16.7], [5.6, 13.0], [7.5, 8.0], [12.8, 2.8], [12.9, -4.0], [0, -4.0]],
    [39.0, [0, 16.3, -1.0], [3.6, 16.2, -1.0], [5.0, 10.7], [5.7, 6.6, 0.8], [5.0, 1.2, 0.8], [4.4, -4.0, 0.8], [0, -4.0, 0.8]],
  ], (i, k) => (
    k === 5 ? hullDark
      : k === 4 ? low
        : i ? hullDeep
          : k === 0 ? lit
            : k === 3 ? hull
              : k % 2 ? hull : shade(hull, 0.9)
  ), undefined, 0x1c1e24);

  // Frente a plomo de la torre: boca oscura con visera superior, lamas carmesí y divisor turquesa.
  b.both(v(0, 21.0, 20.15), v(2.2, 20.8, 20.15), v(5.3, 14.5, 20.15), v(0, 14.5, 20.15), 0x121318);
  for (let i = 0; i < 4; i++) {
    b.boxes(0, 19.7 - i * 1.4, 19.92, 4.2 + i * 1.35, 0.62, 0.55, i % 2 ? hull : lit);
  }
  b.boxes(0, 17.7, 19.86, 0.34, 6.2, 0.6, accent);
  b.beam(v(0, 21.0, 20.05), v(2.3, 20.8, 20.05), 0.45, 0.42, hullLight);

  // Espina dorsal articulada: 4 placas de ventilación dentro del tope y <= 21.7.
  for (let i = 0; i < 4; i++) {
    const z0 = 22.2 + i * 3.1;
    const z1 = z0 + 2.0;
    const y0 = 21.0 - (z0 - 20.3) * 0.2645;
    const y1 = 21.0 - (z1 - 20.3) * 0.2645;
    body(b, [
      [z0, [0, y0 - 0.1], [0.55, y0 - 0.2], [1.1, y0 - 0.4], [0, y0 - 0.4]],
      [z1, [0, y1 + 1.45], [0.42, y1 + 1.25], [0.95, y1 - 0.3], [0, y1 - 0.35]],
    ], (_, k) => (k === 0 ? (i % 2 ? accent : lit) : hullDeep), undefined, dark);
  }

  mark(b, '82', cell(tower, 0, 1), [0.5, 0.5], v(0, 0, -1), 1.15, hullLight);
  mark(b, '82', cell(tower, 0, 3), [0.5, 0.31], v(0, 0, -1), 0.8, hullLight);
  seam(b, cell(tower, 0, 0), [0.1, 0.14, 0.92, 0.84], 0.3, hullDeep);
  b.lamp(0, 15.6, 38.45, 5.0, 0.72, 0.5, 0xff3a2a);

  // 4. Puentes musculares (haunch) ajustados a las vainas en ancho original (x <= 23.5).
  const haunch = body(b, [
    [8.5, [12.0, 3.0], [14.5, 3.2], [14.5, 0.2], [12.0, 0.6], [12.0, 3.0]],
    [20.5, [12.0, 4.8], [15.0, 4.8], [15.0, 1.4], [12.0, 1.4], [12.0, 4.8]],
    [34.0, [12.0, 4.6], [15.0, 4.6], [15.0, 1.2], [12.0, 1.2], [12.0, 4.6]],
    [38.4, [5.0, 3.2], [15.2, 3.2], [15.2, 1.0], [5.0, 1.0], [5.0, 3.2]],
  ], (i, k) => (k === 0 ? (i % 2 ? hull : lit) : k === 2 ? 0x15181e : hullDeep), hullDeep, 0x1c1e24);
  slats(b, cell(haunch, 1, 0), [0.16, 0.14, 0.84, 0.86], 5, false, dark);

  // Aletas verticales del difusor inferior bajo la salida trasera de cada puente.
  for (const x of [9.0, 12.0]) {
    slab(
      b,
      [v(x, 1.4, 36.0), v(x, 1.4, 39.0), v(x, -0.8, 39.0), v(x, -3.2, 36.0)],
      v(-0.34, 0, 0),
      [metalDark, 0x16181e, metal],
    );
  }

  // 5. Vainas exteriores en cota original (x <= 23.5) con toma profunda y collar hexagonal centrado en (18.0, 1.8).
  const pod = body(b, [
    [7.6, [14.2, 5.0], [19.2, 5.0], [21.6, 2.4], [20.2, -1.2], [14.2, -1.2], [13.4, 2.2], [14.2, 5.0]],
    [14.2, [14.0, 6.2], [20.0, 6.3], [23.2, 2.8], [21.2, -3.6], [13.8, -3.8], [13.0, 2.2], [14.0, 6.2]],
    [25.0, [14.0, 7.9], [20.2, 7.9], [23.5, 2.8], [21.2, -3.8], [13.8, -3.8], [13.0, 2.2], [14.0, 7.9]],
    [34.4, [14.4, 7.8], [20.3, 7.8], [23.2, 2.6], [21.0, -3.6], [14.0, -3.6], [13.2, 2.2], [14.4, 7.8]],
    [37.6, [15.86, 5.5], [20.14, 5.5], [22.27, 1.8], [20.14, -1.9], [15.86, -1.9], [13.73, 1.8], [15.86, 5.5]],
    [39.4, [16.07, 5.15], [19.93, 5.15], [21.87, 1.8], [19.93, -1.55], [16.07, -1.55], [14.13, 1.8], [16.07, 5.15]],
  ], (i, k) => (
    i === 4 ? metal
      : k === 3 ? hullDark
        : k === 2 ? hullDeep
          : k === 1 ? (i % 2 ? hull : lit)
            : k === 0 ? lit
              : low
  ), undefined, 0x1c1e24);

  // Conducto interior hueco y rejilla negra en 3D en la entrada frontal de cada vaina.
  body(b, [
    [7.6, [14.2, 5.0], [19.2, 5.0], [21.6, 2.4], [20.2, -1.2], [14.2, -1.2], [13.4, 2.2], [14.2, 5.0]],
    [8.2, [14.7, 4.4], [18.7, 4.4], [20.7, 2.4], [19.5, -0.6], [14.7, -0.6], [14.1, 2.2], [14.7, 4.4]],
    [12.6, [15.1, 4.0], [18.2, 4.0], [19.9, 2.4], [18.9, -0.2], [15.1, -0.2], [14.6, 2.2], [15.1, 4.0]],
  ], (i) => (i === 0 ? metalDark : 0x0d1016), undefined, 0x07080c);
  b.beam(v(14.2, 5.0, 7.6), v(19.2, 5.0, 7.6), 0.35, 0.35, hullLight);
  b.beam(v(19.2, 5.0, 7.6), v(21.6, 2.4, 7.6), 0.35, 0.35, accent);
  for (const [y, cx, w] of [[0.45, 17.0, 4.9], [1.45, 17.2, 5.6], [2.45, 17.2, 5.8], [3.45, 17.0, 5.0]] as const) {
    b.boxes(cx, y, 8.9, w, 0.24, 1.4, dark);
  }
  b.boxes(17.1, 1.95, 8.85, 0.32, 4.0, 1.35, 0x161920);

  // Franjas turquesa, colmillos laterales y juntas (sin el texto del nombre).
  for (const i of [0, 1, 2, 3]) {
    patch(b, cell(pod, i, 2), [0, 0.18, 1, 0.34], accent, 0.14);
    patch(b, cell(pod, i, 2), [0, 0.56, 1, 1], sea, 0.14);
  }
  fang(b, cell(pod, 1, 1), [0.1, 0.12], [0.98, 0.9], 0.6, hullLight);
  fang(b, cell(pod, 2, 1), [0.06, 0.16], [0.76, 0.88], 0.45, hullLight);
  seam(b, cell(pod, 2, 0), [0.12, 0.16, 0.9, 0.84], 0.3, hullDeep);
  b.lamp(23.0, 2.7, 12.8, 0.55, 0.55, 1.7, 0xffb03a);

  // 6. «Orejas de chacal» recogidas dentro de las cotas originales (x <= 23.1, y <= 21.4, z <= 41.6).
  const ear: Panel = [
    v(19.0, 6.2, 15.8),
    v(19.6, 5.4, 36.2),
    v(23.1, 21.4, 41.6),
    v(22.5, 20.6, 33.4),
  ];
  slab(b, ear, v(-1.05, 0.2, 0), [hull, hullDeep, hullLight]);
  b.beam(v(18.48, 6.3, 15.8), v(21.98, 20.7, 33.4), 1.24, 0.62, accent);
  patch(b, ear, [0.24, 0.66, 0.88, 0.8], hullLight, 0.16);
  mark(b, '82', ear, [0.58, 0.4], v(0, 0, -1), 1.15, hullLight);
  b.lamp(22.6, 21.1, 41.6, 0.65, 0.6, 0.8, 0xff3a2a);

  // Pequeñas «garras» estabilizadoras enrasadas al ancho exterior original (x <= 23.5).
  const paw: Panel = [
    v(20.6, -1.2, 20.0),
    v(23.5, -2.9, 28.8),
    v(23.3, -3.1, 35.6),
    v(19.6, -1.5, 34.8),
  ];
  slab(b, paw, v(0, -0.62, 0), [hullDeep, low, accent]);
  patch(b, paw, [0.42, 0.14, 0.88, 0.42], hullLight, 0.14);

  // Rejilla central entre las dos toberas apiladas y los cuatro propulsores de tambor.
  for (let i = 0; i < 3; i++) b.boxes(0, 5.6 + i * 0.85, 39.8 - i * 0.15, 8.8, 0.42, 0.55, i % 2 ? metal : dark);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CHACAL: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
