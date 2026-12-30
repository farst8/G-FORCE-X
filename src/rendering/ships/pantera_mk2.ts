import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { bolt, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { darkNozzle, frame, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en fila en la popa, elevados para alojar el difusor Venturi debajo. */
const NOZZLES: readonly Nozzle[] = [
  { x: -13.4, y: 2.6, z: 41.4, radius: 2.8 },
  { x: 13.4, y: 2.6, z: 41.4, radius: 2.8 },
  { x: -4.5, y: 2.6, z: 41.4, radius: 2.8 },
  { x: 4.5, y: 2.6, z: 41.4, radius: 2.8 },
];

/** Azul casi negro con rayos amarillos y acentos blancos (paleta original). */
const PAINT: Paint = { hull: 0x20235e, hullDeep: 0x0f1030, hullLight: 0xe8eaf0, accent: 0xffee1c };

/**
 * Pantera Mk.II: evolución felina y aerodinámica que afila el morro con splitter inferior y faros
 * rasgados, añade canales laterales de efecto suelo en la cintura, convierte toda la cúpula en
 * cristal real continuo con toma dorsal baja, esculpe tomas de aire 3D en los cuartos traseros,
 * estiliza las orejas felinas y eleva los cuatro escapes sobre un gran difusor Venturi en U invertida.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.24), low = shade(hullDeep, 0.8), coal = 0x101116;

  // 1. Proa afilada y zarpas delanteras agazapadas con rayos amarillos.
  const front = body(b, [
    [-48.5, [0, -0.4], [4.6, -0.5], [5.4, -0.9], [5.0, -1.6], [0, -1.6]],
    [-34.0, [0, 4.0], [9.6, 3.8], [20.6, 1.5], [18.2, -3.0], [0, -3.0]],
    [-25.4, [0, 6.6], [10.4, 6.2], [22.2, 1.9], [19.4, -4.0], [0, -4.0]],
    [-13.5, [0, 10.4], [8.4, 10.1], [23.4, 2.4], [20.4, -4.0], [0, -4.0]],
    [-9.4, [0, 10.8], [11.8, 8.0], [23.8, 2.5], [20.4, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? low
        : k === 1 ? (i % 2 ? hull : lit)
          : i % 2 ? lit : hull
  ), coal, coal);

  // Toma frontal hundida, splitter inferior con ribete amarillo y faros LED rasgados («ojos de pantera»).
  b.boxes(0, -1.0, -48.55, 8.4, 0.36, 0.45, accent);
  slab(
    b,
    [v(0, -1.65, -49.2), v(5.4, -1.65, -48.2), v(15.6, -3.1, -35.8), v(0, -3.1, -35.8)],
    v(0, -0.45, 0),
    [coal, dark, accent],
  );
  b.lamp(11.6, 0.45, -40.2, 1.9, 0.42, 1.6, 0xfff0c0);
  b.lamp(15.4, 0.85, -36.8, 1.1, 0.38, 1.6, accent);

  // Aletillas delanteras bajas en el borde exterior de las zarpas.
  const frontCanard: Panel = [
    v(20.6, -2.2, -26.0),
    v(24.8, -2.8, -16.5),
    v(24.6, -2.8, -10.5),
    v(21.2, -2.0, -10.0),
  ];
  slab(b, frontCanard, v(0, -0.55, 0), [hullDeep, low, accent]);
  patch(b, frontCanard, [0.42, 0.14, 0.88, 0.36], accent, 0.14);

  // Dorsal '42', rayos amarillos y juntas de chapa en el morro.
  mark(b, '42', cell(front, 0, 0), [0.66, 0], v(-1, 0, 0), 1.4, hullLight, [1]);
  bolt(b, cell(front, 0, 1), [0.48, 0.58], [0.94, 0.62], 1, 0.16, 0.1, accent);
  bolt(b, [front[1][1], front[4][1], front[4][2], front[1][2]], [0.02, 0.76], [0.94, 0.74], 3, 0.18, 0.09, accent);
  seam(b, cell(front, 1, 0), [0.1, 0.12, 0.92, 0.84], 0.3, hullDeep);
  seam(b, cell(front, 2, 0), [0.1, 0.12, 0.92, 0.84], 0.3, hullDeep);
  mark(b, '42', cell(front, 1, 2), [0.44, 0.5], v(0, 0, -1), 0.85, hullLight);

  // 2. Cintura estrecha con canales laterales de efecto suelo (bargeboards) uniendo zarpas y cuartos traseros.
  const waist = body(b, [
    [-9.4, [0, 10.8], [11.8, 8.0], [16.2, 4.7], [13.6, -0.4], [0, -0.4]],
    [13.0, [0, 10.8], [12.0, 8.6], [16.2, 4.8], [13.6, -0.4], [0, -0.4]],
  ], (_, k) => (k === 3 ? hullDark : k === 2 ? low : k ? hull : hullDeep));
  for (let i = 0; i < 4; i++) {
    patch(b, cell(waist, 0, 1), [0.16 + i * 0.18, 0.24, 0.26 + i * 0.18, 0.8], dark, 0.2);
  }
  b.beam(v(16.0, 1.4, -9.0), v(16.0, 1.4, 12.8), 0.95, 0.95, metal, metalDark);
  b.beam(v(15.4, 3.0, -9.0), v(15.4, 3.0, 12.8), 0.55, 0.55, metalDark, metalDark);

  // Canales inferiores de suelo y aletas laterales en la cintura.
  slab(
    b,
    [v(13.2, -3.55, -9.4), v(13.2, -3.55, 13.0), v(20.6, -3.55, 13.0), v(20.6, -3.55, -9.4)],
    v(0, -0.45, 0),
    [coal, hullDark, accent],
  );
  const bargeboard: Panel = [
    v(19.6, -3.4, -7.5),
    v(19.6, -3.4, 11.2),
    v(21.4, 0.8, 11.2),
    v(20.8, 0.4, -3.5),
  ];
  slab(b, bargeboard, v(-0.55, 0, 0), [hullDeep, coal, accent]);

  // 3. Cabina continua en cristal real (elimina el panel lateral opaco del original).
  glazing(b, [
    [-13.5, [0, 10.6], [5.4, 10.5], [8.3, 10.15]],
    [-7.5, [0, 12.4], [6.4, 12.1], [11.6, 8.2]],
    [3.5, [0, 14.0], [6.4, 13.7], [11.9, 8.5]],
    [13.0, [0, 14.1], [6.2, 13.8], [12.0, 8.65]],
  ], { tint: 0x2a4aa0, frame: 0x14162a, posts: [1, 2] });

  // 4. Techo fastback con toma dorsal baja 3D, rejilla inclinada y labio trasero con luz de freno.
  const roof = body(b, [
    [3.5, [0, 13.9], [6.3, 13.7], [11.9, 8.5]],
    [13.0, [0, 14.1], [6.2, 13.8], [12.0, 8.65]],
    [31.5, [0, 14.4], [5.8, 14.2], [12.0, 8.6]],
    [38.6, [0, 8.4], [6.8, 8.3], [12.0, 8.2]],
  ], (i, k) => (i === 2 ? (k ? hullDeep : 0x14151b) : k ? hullLight : i ? hull : lit));

  slats(b, cell(roof, 2, 0), [0.06, 0.04, 0.94, 0.92], 6, false, hullDeep);
  for (const [u0, u1] of [[0.04, 0.22], [0.44, 0.62]] as const) {
    patch(b, cell(roof, 1, 1), [u0, 0, u1, 1], hull, 0.18);
  }
  patch(b, cell(roof, 1, 1), [0.22, 0.62, 0.44, 1], hull, 0.18);
    seam(b, cell(roof, 0, 0), [0.1, 0.12, 0.9, 0.84], 0.3, hullDeep);

  // Toma de aire dorsal baja integrada detrás de la cabina.
  const intake = body(b, [
    [11.8, [0, 15.3], [2.4, 15.1], [3.6, 14.0], [0, 14.0]],
    [18.5, [0, 15.5], [2.6, 15.3], [4.0, 14.1], [0, 14.1]],
    [28.5, [0, 14.5], [1.8, 14.4], [3.2, 14.2], [0, 14.2]],
  ], (i, k) => (k === 0 ? (i ? hull : lit) : hullDeep), 0x0e1018, hullDeep);
  b.both(v(0, 15.1, 11.75), v(2.2, 14.9, 11.75), v(3.1, 14.1, 11.75), v(0, 14.1, 11.75), 0x0a0c12);
  b.boxes(0, 14.6, 11.7, 0.3, 1.0, 0.45, accent);
  b.boxes(0, 14.6, 11.7, 4.4, 0.2, 0.45, metalDark);

  mark(b, '42', cell(intake, 1, 0), [0.36, 0], v(-1, 0, 0), 0.62, hullLight, [1]);

  // Labio trasero sobre la caída del motor con barra de freno continua.
  slab(
    b,
    [v(0, 8.6, 37.6), v(11.6, 8.4, 37.6), v(11.6, 9.4, 39.8), v(0, 9.6, 39.8)],
    v(0, -0.55, 0),
    [hull, hullDeep, accent],
  );
  b.lamp(0, 9.25, 39.9, 14.0, 0.45, 0.4, 0xff3a2a, false);

  // 5. Cuartos traseros musculosos con bocas de admisión 3D hundidas en z = 13.0 y rayos amarillos.
  // Se recorta el suelo central a partir de z = 26.0 para abrir el túnel real del difusor.
  const rear = body(b, [
    [13.0, [12.0, 8.6], [23.6, 5.0], [20.4, -4.0], [15.2, -4.0]],
    [26.0, [12.0, 8.6], [22.0, 4.8], [18.8, -4.0], [15.2, -4.0]],
    [38.6, [12.0, 8.2], [19.4, 4.6], [16.6, -3.8], [15.2, -3.8]],
  ], (i, k) => (k === 2 ? hullDark : k ? (i ? hullDeep : low) : i ? hull : lit), coal);
  b.both(v(0, -4.0, 13.0), v(15.2, -4.0, 13.0), v(15.2, -4.0, 26.0), v(0, -4.0, 26.0), hullDark);

  // Toma de aire frontal 3D en el salto de cada cuarto trasero con marco, divisor amarillo y lamas.
  b.both(v(13.2, 8.1, 12.95), v(23.1, 4.9, 12.95), v(20.1, -3.5, 12.95), v(13.8, -3.5, 12.95), 0x0b0d13);
  for (let i = 0; i < 4; i++) {
    b.beam(v(14.8 - i * 0.2, 6.0 - i * 2.2, 12.85), v(22.4 - i * 0.65, 3.8 - i * 1.9, 12.85), 0.44, 0.55, i === 1 ? accent : metalDark, metal);
  }
  b.beam(v(18.0, 6.6, 12.8), v(17.0, -3.4, 12.8), 0.36, 0.65, accent, hullDeep);
  frame(b, [v(12.2, 8.5, 12.9), v(23.5, 5.0, 12.9), v(20.4, -3.9, 12.9)], 0.45, hullLight);

  bolt(b, [rear[0][0], rear[2][0], rear[2][1], rear[0][1]], [0.02, 0.66], [0.94, 0.56], 3, 0.24, 0.12, accent);
  mark(b, '42', cell(rear, 0, 1), [0.56, 0.5], v(0, 0, -1), 1.6, hullLight);
  b.lamp(23.4, 4.4, 14.8, 0.5, 0.65, 1.8, 0xffb03a);

  // 6. Orejas felinas estilizadas inclinadas hacia fuera sobre los hombros traseros.
  const ear: Panel = [
    v(10.6, 9.8, 25.4),
    v(11.4, 8.4, 38.2),
    v(17.4, 15.6, 40.4),
    v(16.6, 15.4, 33.6),
  ];
  slab(b, ear, v(-0.85, 0.2, 0), [hullLight, hullDeep, accent]);
  patch(b, ear, [0.18, 0.62, 0.88, 0.82], hull, 0.16);
  patch(b, ear, [0.22, 0.16, 0.84, 0.32], accent, 0.16);
  b.lamp(17.0, 15.5, 40.4, 0.6, 0.55, 0.65, 0xff3a2a);

  // 7. Mamparo trasero sellado por encima del túnel Venturi, gran difusor y los cuatro reactores elevados.
  b.both(v(0, 8.4, 38.6), v(12.0, 8.2, 38.6), v(14.6, -0.7, 38.6), v(0, -0.5, 38.6), 0x1a1c24);
  b.both(v(12.0, 8.2, 38.6), v(19.4, 4.6, 38.6), v(16.6, -3.8, 38.6), v(14.6, -0.7, 38.6), 0x1a1c24);
  b.both(v(14.6, -0.7, 38.6), v(16.6, -3.8, 38.6), v(15.2, -3.8, 38.6), v(14.6, -3.8, 38.6), 0x1a1c24);
  frame(b, [v(0, 8.4, 38.65), v(12.0, 8.2, 38.65), v(19.4, 4.6, 38.65), v(16.6, -3.8, 38.65), v(15.2, -3.8, 38.65)], 0.5, metalDark);
  for (let i = 0; i < 2; i++) b.boxes(0, 6.2 + i * 1.15, 38.8, 25.0 - i * 4.0, 0.45, 0.55, i ? metal : metalDark);
  b.boxes(9.0, 2.8, 38.8, 0.75, 5.8, 0.6, metalDark);

  // Gran difusor Venturi abierto en túnel (U invertida) bajo los cuatro escapes elevados.
  body(b, [
    [26.0, [0, -3.7], [14.6, -3.7], [15.4, -4.0], [14.6, -4.0], [14.0, -3.9], [0, -3.9]],
    [33.5, [0, -1.9], [14.5, -2.0], [15.3, -3.9], [14.5, -3.9], [13.9, -2.4], [0, -2.3]],
    [38.6, [0, -0.5], [14.4, -0.7], [15.2, -3.8], [14.4, -3.8], [13.8, -1.1], [0, -0.9]],
    [41.2, [0, 0.0, 0.0], [14.0, -0.25, -0.6], [14.8, -3.4, -1.8], [14.0, -3.4, -1.8], [13.4, -0.7, -0.6], [0, -0.45, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0c0e15));
  // Borde trasero biselado del canal para dar grosor real al labio del difusor.
  b.both(v(0, 0.0, 41.2), v(14.0, -0.25, 40.6), v(13.4, -0.7, 40.6), v(0, -0.45, 41.2), 0x222630);
  b.both(v(14.0, -0.25, 40.6), v(14.8, -3.4, 39.4), v(14.0, -3.4, 39.4), v(13.4, -0.7, 40.6), 0x222630);

  // Cinco aletas verticales profundas dentro del túnel Venturi siguiendo la rampa ascendente.
  slab(
    b,
    [v(0.24, -3.95, 27.0), v(0.24, -3.4, 39.6), v(0.24, -0.45, 41.0), v(0.24, -3.75, 27.0)],
    v(-0.48, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[4.4, -0.52], [8.8, -0.62]] as const) {
    slab(
      b,
      [v(x, -3.95, 27.0), v(x, -3.4, 39.5), v(x, topY, 40.7), v(x, -3.75, 27.0)],
      v(-0.36, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, -0.2, 41.3, 2.8, 0.45, 0.35, 0xff3a2a, false);

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const PANTERA: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };