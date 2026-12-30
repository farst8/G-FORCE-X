import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { body, cell, slab } from './forms';
import type { Panel } from './parts';
import { between, darkNozzle, frame, mark, onPanel, patch, rivets, seam, shade, tongue } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores en fila (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -9.0, y: 0.6, z: 43.6, radius: 3.3 },
  { x: 9.0, y: 0.6, z: 43.6, radius: 3.3 },
  { x: 0, y: 0.6, z: 43.6, radius: 3.3 },
];

/** Negro con llamas rojas en las alas, cubierta blanca y testigos rojos en los brazos (paleta original). */
const PAINT: Paint = { hull: 0x2c2d33, hullDeep: 0x15161a, hullLight: 0xe2e2e4, accent: 0xf0161a };

/**
 * Cuervo Mk.II: rediseño estructural respetando las cotas exactas del original
 * (Z: -59.0..43.6, X: ±34.9, Y: -4.0..30.8). Cambia la popa en anillos por una cola
 * facetada en cuña con carenado y difusor inferior, rediseña el perfil de las alas
 * (borde de ataque más barrido y salida estrechada), integra la torre en rampa continua
 * y afila el puente de mando con cresta dorsal.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.32), low = shade(hullDeep, 0.8), pale = shade(hullLight, 0.8), blood = shade(accent, 0.7);

  // 1. Brazos delanteros afilados con bisel interior más marcado hacia la cubierta blanca.
  const arm = body(b, [
    [-59.0, [9.7, 1.8], [10.0, 1.8], [10.2, 1.65], [10.0, 1.45], [9.7, 1.45], [9.7, 1.8]],
    [-41.0, [8.6, 5.8], [13.2, 7.1], [21.4, 2.2], [18.2, -4.0], [8.6, -4.0], [8.6, 5.8]],
    [-20.0, [8.5, 7.8], [13.4, 9.4], [24.2, 2.5], [19.4, -4.0], [8.5, -4.0], [8.5, 7.8]],
    [-1.0, [8.4, 9.6], [13.0, 10.9], [26.4, 2.8], [20.4, -4.0], [8.4, -4.0], [8.4, 9.6]],
  ], (i, k) => (k === 4 ? hullDeep : k === 3 ? hullDark : k === 2 ? low : k ? (i % 2 ? hull : lit) : pale));
  for (const [i, u] of [[1, 0.22], [1, 0.62], [2, 0.32], [2, 0.78]] as const) {
    const p = onPanel(cell(arm, i, 1), u, 0.42, 0.2);
    b.lamp(p.x, p.y, p.z, 2.0, 0.9, 2.2, accent);
  }
  for (const i of [1, 2]) seam(b, cell(arm, i, 1), [0.06, 0.14, 0.94, 0.88], 0.3, hullDeep);
  patch(b, cell(arm, 1, 2), [0.1, 0, 0.9, 0.3], pale, 0.16);

  // Splitter frontal bajo la cubierta blanca.
  slab(
    b,
    [v(0, -3.9, -45.2), v(8.6, -3.9, -41.5), v(8.6, -3.9, -38.5), v(0, -3.9, -38.5)],
    v(0, -0.1, 0),
    [hullDeep, dark, accent],
  );

  // 2. Cubierta blanca entre los brazos con cara superior plana para que el dorsal '93' no se corte.
  const deck = body(b, [
    [-41.0, [0, 2.6], [8.7, 2.6], [8.7, -4.0], [0, -4.0]],
    [-28.0, [0, 5.4], [8.6, 5.4], [8.6, -4.0], [0, -4.0]],
    [-14.0, [0, 8.6], [8.5, 8.6], [8.5, -4.0], [0, -4.0]],
    [-1.0, [0, 10.6], [8.4, 10.6], [8.4, -4.0], [0, -4.0]],
  ], (i, k) => (k ? hullDark : i === 1 ? hullLight : i ? pale : hull), hullDeep);
  patch(b, cell(deck, 0, 0), [0.24, 0.28, 0.86, 1], hullLight, 0.16);
  mark(b, '93', cell(deck, 1, 0), [0.52, 0], v(-1, 0, 0), 1.7, hullDeep, [1]);
  for (const u of [0.1, 0.42, 0.74]) patch(b, cell(deck, 2, 0), [u, 0, u + 0.16, 1], hull, 0.16);
  rivets(b, cell(deck, 0, 0), 2, 3, 0.16, hullDeep);
  // Pequeñas aletillas interiores (garras) en los flancos internos de los brazos delanteros.
  const innerClaw: Panel = [
    v(8.5, 3.8, -32.0),
    v(4.2, 4.6, -24.5),
    v(4.5, 4.5, -20.8),
    v(8.5, 5.2, -19.5),
  ];
  slab(b, innerClaw, v(0, -0.5, 0), [hull, hullDeep, accent]);
  patch(b, innerClaw, [0.45, 0.1, 0.9, 0.32], accent, 0.14);
  // Toma de aire oscura integrada en la cubierta blanca delante de la torre.
  b.boxes(0, 9.8, -8.5, 5.4, 1.0, 2.2, 0x111216);
  b.boxes(0, 10.0, -9.4, 4.8, 0.22, 0.45, accent);
  b.boxes(0, 9.65, -9.4, 4.6, 0.2, 0.45, metalDark);

  // 3. Alas gruesas con borde de ataque barrido, salida estrechada y boca de admisión negra profunda.
  const wing = body(b, [
    [-1.0, [0, 10.8], [20.6, 10.8], [34.9, 2.6], [28.8, -4.0], [0, -4.0]],
    [16.0, [0, 9.2], [21.2, 9.0], [33.8, 2.0], [27.8, -4.0], [0, -4.0]],
    [32.0, [0, 7.6], [19.4, 7.4], [26.8, 1.0], [21.8, -4.0], [0, -4.0]],
  ], (i, k) => (k === 3 ? hullDark : k === 2 ? low : k ? (i ? hull : lit) : hull), undefined, 0x17181c);
  const mouth: Panel = [v(11.4, 10.6, -1.1), v(20.6, 10.7, -1.1), v(34.8, 2.6, -1.1), v(25.8, 2.8, -1.1)];
  b.both(...mouth, 0x0d0e11);
  b.both(v(25.8, 2.8, -1.1), v(34.8, 2.6, -1.1), v(28.8, -4.0, -1.1), v(20.0, -4.0, -1.1), 0x0d0e11);
  for (let i = 0; i < 4; i++) b.beam(between(mouth[0], mouth[3], (i + 0.5) / 4), between(mouth[1], mouth[2], (i + 0.5) / 4), 0.6, 0.7, metalDark, metal);
  for (let i = 0; i < 2; i++) b.beam(v(24.8 - i * 2.4, 1.0 - i * 2.4, -1.3), v(32.8 - i * 2.2, 1.0 - i * 2.4, -1.3), 0.6, 0.85, metalDark, metal);
  b.beam(v(22.0, 8.2, -1.35), v(25.6, -3.2, -1.35), 0.55, 0.9, accent, blood);

  // Llamas rojas sobre el nuevo tramo trasero estrechado.
  for (const k of [0, 1, 2]) {
    const p = cell(wing, 1, k), from = k ? 0 : 0.36, n = k ? 3 : 2;
    patch(b, p, [0.58, from, 1, 1], k > 1 ? blood : accent, 0.16);
    for (let i = 0; i < n; i++) {
      const w = from + ((i + 0.5) / n) * (1 - from);
      tongue(b, p, [0.6, w], [i % 2 ? 0.3 : 0.16, w + (i % 2 ? 0.06 : -0.04)], (1 - from) / n, k > 1 ? blood : accent);
    }
  }
  seam(b, cell(wing, 0, 1), [0.06, 0.12, 0.72, 0.88], 0.34, hullDeep);
  mark(b, '93', cell(wing, 0, 2), [0.34, 0.5], v(0, 0, -1), 1.1, hullLight);

  // 4. Nueva popa facetada en cuña (sustituye los anillos grises) con carenado lateral y difusor inferior.
  const stern = body(b, [
    [29.5, [0, 7.8], [18.8, 7.2], [26.2, 1.0], [21.4, -4.0], [0, -4.0]],
    [36.5, [0, 6.8], [15.8, 6.2], [20.8, 0.8], [16.8, -4.0], [0, -4.0]],
    [41.4, [0, 5.8], [12.4, 5.4], [15.2, 0.6], [12.8, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i ? 0x1a1c22 : low)
        : k === 1 ? (i ? 0x2c2e34 : 0x3b3d46)
          : i % 2 ? 0x262830 : 0x454852
  ), undefined, 0x14161b);
  // Franja roja limpia y proporcionada en el costado de la popa (sin estirar).
  patch(b, cell(stern, 1, 1), [0.22, 0.18, 0.78, 0.36], accent, 0.16);
  b.lamp(0, 5.5, 41.55, 16.0, 0.55, 0.45, 0xff2a2a);
  // Alerones laterales inclinados en la nueva popa facetada (x <= 34.9, z <= 43.6).
  const rearFin: Panel = [
    v(15.2, 5.6, 30.2),
    v(12.2, 5.2, 41.0),
    v(24.6, 12.6, 43.2),
    v(25.6, 12.2, 35.6),
  ];
  slab(b, rearFin, v(0, -0.78, 0), [hull, hullDeep, accent]);
  patch(b, rearFin, [0.18, 0.62, 0.88, 0.84], accent, 0.16);
  b.lamp(25.0, 12.3, 42.6, 0.6, 0.55, 0.8, 0xff3a2a);

  // Alerón puente trasero compacto sobre los tres escapes (y <= 30.8).
  const rearBridge: Panel = [
    v(0, 8.6, 35.4),
    v(0, 8.2, 41.6),
    v(11.6, 7.6, 41.2),
    v(11.2, 8.0, 36.2),
  ];
  slab(b, rearBridge, v(0, -0.68, 0), [0x2c2e34, hullDeep, accent]);
  patch(b, rearBridge, [0.58, 0.08, 0.86, 0.92], accent, 0.16);

  body(b, [
    [32.4, [0, -2.0], [8.2, -2.0], [9.4, -4.0], [8.6, -4.0], [7.6, -2.35], [0, -2.35]],
    [40.2, [0, -1.0], [7.6, -1.0], [8.8, -4.0], [8.0, -4.0], [7.0, -1.45], [0, -1.45]],
    [43.0, [0, -0.6, 0.0], [7.2, -0.7, -0.6], [8.2, -4.0, -1.8], [7.5, -4.0, -1.8], [6.6, -1.15, -0.6], [0, -1.05, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x101218));
  for (const x of [0, 3.6]) {
    slab(
      b,
      [v(x, -3.9, 33.4), v(x, -3.9, 41.4), v(x, -1.25, 42.6), v(x, -2.15, 33.4)],
      v(-0.28, 0, 0),
      [metalDark, 0x14161c, metal],
    );
  }

  // 5. Torre integrada en rampa continua hacia la nueva popa facetada.
  const front: Panel = [v(0, 10.6, -1.2), v(0, 20.0, 2.8), v(4.6, 19.8, 2.8), v(8.3, 10.6, -1.2)];
  const flank: Panel = [v(8.3, 10.6, -1.2), v(7.4, 6.2, 36.5), v(4.7, 19.6, 20.8), v(4.6, 19.8, 2.8)];
  b.both(...front, pale);
  b.both(...flank, hull);
  b.both(v(0, 19.8, 20.8), v(4.7, 19.6, 20.8), v(7.4, 6.2, 36.5), v(0, 6.2, 36.5), hullDeep);
  for (const u of [0.12, 0.42, 0.72]) patch(b, front, [u, 0, u + 0.14, 1], hull, 0.16);
  // Toma de aire frontal sutil en el arranque de la torre.
  b.boxes(0, 12.2, -1.0, 6.2, 1.4, 0.9, 0x111216);
  b.boxes(0, 12.2, -1.25, 5.6, 0.28, 0.5, metalDark);
  mark(b, '93', [flank[0], flank[1], flank[2], v(5.4, 23.0, -14.2)], [0.64, 0.42], v(0, 0, -1), 1.5, hullLight);
  for (let i = 0; i < 4; i++) b.boxes(0, 17.6 - i * 2.4, 23.4 + i * 2.8, 8 + i * 1, 0.6, 0.6, i % 2 ? metal : metalDark);

  // 6. Puente de mando («cabeza de cuervo») más adelantado, bajo y con cresta dorsal continua (y <= 30.8).
  const head = body(b, [
    [-15.2, [0, 22.8], [4.6, 22.7], [5.0, 22.5], [4.6, 22.3], [0, 22.3]],
    [1.8, [0, 28.8], [4.8, 28.6], [9.6, 23.0], [4.7, 20.0], [0, 20.0]],
    [11.5, [0, 30.4], [5.0, 30.2], [10.6, 23.0], [4.7, 20.0], [0, 20.0]],
    [20.8, [0, 30.2], [5.2, 30.0], [11.0, 22.9, 3.0], [4.7, 19.8], [0, 19.8]],
  ], (i, k) => (k > 1 ? hullDeep : k ? (i ? hull : hullLight) : i ? lit : hullLight));
  b.both(v(0, 30.2, 20.8), v(5.2, 30.0, 20.8), v(11.0, 22.9, 23.8), v(0, 22.9, 23.8), hullDeep);
  b.both(v(0, 22.9, 23.8), v(11.0, 22.9, 23.8), v(4.7, 19.8, 20.8), v(0, 19.8, 20.8), low);

  // Cresta dorsal continua y dos pequeños cuernos/antenas barridos hacia atrás (y <= 30.8).
  body(b, [
    [2.5, [0, 29.0], [0.45, 28.9], [1.2, 28.6], [0, 28.5]],
    [12.0, [0, 30.8], [0.42, 30.7], [1.1, 30.1], [0, 30.0]],
    [21.0, [0, 30.6], [0.4, 30.5], [1.0, 29.9], [0, 29.8]],
    [27.5, [0, 28.0], [0.3, 27.9], [0.8, 24.4], [0, 24.2]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hull : hullDeep), undefined, dark);
  slab(
    b,
    [v(4.8, 29.2, 13.5), v(5.0, 29.0, 20.5), v(6.6, 30.4, 24.2), v(6.2, 30.6, 18.8)],
    v(-0.55, 0.1, 0),
    [hull, hullDeep, accent],
  );

  // Visor panorámico oscuro con marco más agresivo y ribete rojo sutil en la base.
  const pane = cell(head, 0, 0), wingPane = cell(head, 0, 1);
  patch(b, pane, [0.2, 0.08, 0.92, 0.96], 0x0c1b2a, 0.22);
  patch(b, wingPane, [0.22, 0.08, 0.94, 0.72], 0x0a1622, 0.22);
  patch(b, pane, [0.52, 0.08, 0.6, 0.96], hull, 0.28);
  patch(b, pane, [0.88, 0.08, 0.94, 0.96], accent, 0.26);
  frame(b, [head[0][1], head[1][1]], 0.6, hullDeep);
  patch(b, pane, [0.08, 0, 0.18, 1], hull, 0.18);
  seam(b, cell(head, 1, 0), [0.14, 0.12, 0.9, 0.84], 0.3, hullDeep);
  seam(b, cell(head, 2, 1), [0.1, 0.12, 0.8, 0.84], 0.3, hullDeep);
  b.lamp(0, 26.8, 22.4, 5.0, 1.0, 0.6, 0xff3a2a, false);
  b.lamp(10.8, 23.0, 21.2, 0.6, 0.6, 1.4, 0xff3a2a);

  b.boxes(4.5, 0.6, 41.2, 0.7, 7.0, 0.6, dark);
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CUERVO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
