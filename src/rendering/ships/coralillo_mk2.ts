import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { darkNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en fila (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -8.5, y: 1.2, z: 41, radius: 2.4 },
  { x: 8.5, y: 1.2, z: 41, radius: 2.4 },
  { x: -2.9, y: 1.2, z: 41, radius: 2.4 },
  { x: 2.9, y: 1.2, z: 41, radius: 2.4 },
];

/** Rojo oscuro anillado en negro, hombros blancos y alerón amarillo (paleta original). */
const PAINT: Paint = { hull: 0xb01424, hullDeep: 0x6a0a14, hullLight: 0xf1e6e0, accent: 0xf2d61c };

/**
 * Coralillo Mk.II: respeta las cotas exactas del original (Z: -52.0..41.0, X: ±23.4, Y: -4.0..17.0).
 * Añade canards de víbora en la proa, toma dorsal aerodinámica con conducto oscuro, tomas de aire
 * en chaflán cortando ambos colmillos delanteros, pequeñas alas traseras en flecha, deriva central
 * baja y alerón trasero compacto de perfil bajo con difusor inferior bajo los cuatro escapes.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.18), low = shade(hullDeep, 0.7), coal = 0x16171b;

  // 1. Morro en punta con canards de víbora y fino splitter inferior.
  const neck = body(b, [
    [-52.0, [0, 0], [2.0, -0.1], [2.3, -0.3], [2.0, -0.6], [0, -0.7]],
    [-37.6, [0, 4.6], [2.6, 4.4], [5.8, 1.8], [4.2, -1.8], [0, -1.9]],
    [-24.0, [0, 5.6], [5.4, 5.4], [8.2, 3.0], [6.8, -3.0], [0, -3.1]],
    [-9.0, [0, 6.6], [8.7, 6.4], [9.6, 4.0], [9.0, -4.0], [0, -4.0]],
  ], (i, k) => (k === 3 ? hullDark : k === 2 ? hullDeep : k === 0 ? lit : i % 2 ? hull : lit), hullDeep);
  seam(b, cell(neck, 0, 0), [0.3, 0.16, 0.92, 0.84], 0.26, hullDeep);
  mark(b, '17', cell(neck, 0, 0), [0.74, 0], v(-1, 0, 0), 0.8, hullLight, [1]);
  for (let i = 0; i < 3; i++) patch(b, cell(neck, 1, 1), [0.2 + i * 0.16, 0.2, 0.28 + i * 0.16, 0.8], coal, 0.2);

  // Fino splitter inferior bajo el morro con ribete amarillo.
  slab(
    b,
    [v(0, -1.9, -46.0), v(4.0, -1.9, -43.5), v(4.4, -1.9, -36.5), v(0, -1.9, -36.5)],
    v(0, -0.42, 0),
    [coal, dark, accent],
  );

  // Canards delanteros («colmillos de víbora») en los flancos del morro.
  const canard: Panel = [
    v(4.8, 0.6, -37.2),
    v(9.6, 0.1, -29.0),
    v(9.4, 0.1, -24.5),
    v(6.6, 1.1, -24.0),
  ];
  slab(b, canard, v(0, -0.55, 0), [coal, dark, accent]);
  patch(b, canard, [0.42, 0.1, 0.88, 0.28], hullLight, 0.14);

  // 2. Cabina acristalada tendida.
  glazing(b, [
    [-37.6, [0, 4.9], [2.0, 4.8], [2.7, 4.4]],
    [-24.0, [0, 8.6], [2.7, 8.3], [5.5, 5.5]],
    [-14.0, [0, 11.2], [3.2, 10.8], [7.7, 6.3]],
    [-8.8, [0, 12.5], [3.5, 12.1], [8.7, 6.6]],
  ], { tint: 0x33509c, frame: 0x26222a, posts: [1, 2, 3] });

  // 3. Lomo anillado, toma dorsal aerodinámica hueca y caída limpia hacia la popa.
  const back = body(b, [
    [-8.8, [0, 12.4], [3.6, 12.1], [8.7, 6.5]],
    [2.0, [0, 12.4], [3.5, 12.1], [8.7, 7.4]],
    [12.8, [0, 12.4], [3.6, 12.1], [8.6, 8.2]],
    [17.0, [0, 15.1], [3.9, 14.9], [8.6, 8.2]],
    [28.0, [0, 10.9], [5.4, 10.5], [8.6, 7.4]],
    [39.6, [0, 6.6], [8.2, 6.5], [8.7, 6.4]],
  ], (i, k) => (i < 2 ? coal : i === 2 ? (k ? hull : dark) : k ? (i === 3 ? hull : hullDeep) : i === 3 ? lit : hull), undefined);
  for (const i of [0, 1]) for (const k of [0, 1]) for (const u of [0.24, 0.72]) patch(b, cell(back, i, k), [u, 0, u + 0.22, 1], hull, 0.16);
  // Capucha de toma de aire dorsal hueca con divisor central.
  body(b, [
    [11.6, [0, 15.1], [3.2, 14.8], [3.8, 12.3], [0, 12.3]],
    [17.0, [0, 15.4], [3.5, 15.1], [4.0, 12.5], [0, 12.5]],
    [23.0, [0, 13.6], [2.4, 13.3], [3.0, 11.4], [0, 11.4]],
  ], (i, k) => (k === 0 ? (i ? hull : lit) : hullDeep), undefined, dark);
  b.both(v(0, 14.8, 11.65), v(2.9, 14.5, 11.65), v(3.4, 12.4, 11.65), v(0, 12.4, 11.65), 0x0d0e12);
  b.boxes(0, 13.6, 11.55, 0.36, 2.2, 0.5, accent);
  b.boxes(1.5, 13.5, 11.55, 0.26, 2.0, 0.45, metalDark);
  seam(b, cell(back, 3, 0), [0.14, 0.14, 0.9, 0.84], 0.3, hullDeep);
  seam(b, cell(back, 4, 0), [0.1, 0.12, 0.9, 0.86], 0.3, hullDeep);

  // Pequeña deriva/espina dorsal baja sobre la caída del lomo.
  body(b, [
    [22.5, [0, 13.4], [0.22, 13.3], [0.58, 12.6], [0, 12.4]],
    [32.0, [0, 14.9], [0.2, 14.7], [0.52, 9.8], [0, 9.5]],
    [39.2, [0, 11.4], [0.18, 11.2], [0.46, 7.0], [0, 6.8]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? coal : hullDeep), undefined, coal);

  // 4. Hombros bicolores: tramo blanco con admisión lateral profunda y tramo rojo con dorsal '17'.
  const hip = body(b, [
    [-9.6, [8.7, 6.5], [17.8, 4.5], [19.5, -1.0, -2.4], [19.6, -3.9, -5.0], [0, -4.0]],
    [6.6, [8.7, 7.8], [19.0, 5.4], [23.4, 3.2], [23.3, -2.9], [0, -4.0]],
    [11.6, [8.6, 8.2], [19.4, 5.5], [23.4, 3.9], [23.2, -2.9], [0, -4.0]],
    [28.0, [8.6, 7.4], [18.0, 4.6], [19.8, 3.4], [19.0, -3.4], [0, -4.0]],
    [39.6, [8.7, 6.4], [15.8, 3.4, 1.6], [16.7, 3.0, 2.4], [14.0, -4.0, -1.2], [0, -4.0, -1.2]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i < 1 ? (k === 0 ? hullLight : k === 1 ? shade(hullLight, 0.9) : shade(hullLight, 0.76))
        : k === 0 ? (i === 1 ? hullLight : i % 2 ? hull : lit)
          : k === 1 ? hull
            : i === 2 ? hullDeep : low
  ));
  patch(b, cell(hip, 0, 0), [0.3, 0, 0.7, 0.66], hull, 0.18);
  patch(b, cell(hip, 0, 0), [0.42, 0, 0.58, 0.52], hullLight, 0.26);
  patch(b, cell(hip, 1, 0), [0.62, 0, 1, 1], hull, 0.18);
  fang(b, cell(hip, 0, 2), [0.98, 0.98], [0.5, 0.02], 0.6, hull);
  seam(b, cell(hip, 2, 2), [0.06, 0.14, 0.9, 0.86], 0.3, hull);
  // Toma de aire lateral integrada en el hombro con conducto oscuro y lamas.
  b.boxes(16.8, 3.4, -7.2, 4.4, 2.6, 2.2, 0x101218);
  slats(b, [v(14.6, 4.6, -8.35), v(19.0, 4.4, -8.35), v(19.0, 2.2, -8.35), v(14.6, 2.2, -8.35)], [0, 0, 1, 1], 3, false, metalDark);
  mark(b, '17', cell(hip, 2, 0), [0.46, 0.5], v(0, 0, -1), 1.75, hullLight);
  b.lamp(23.6, 3.4, 9.0, 0.5, 0.8, 1.6, 0xffb03a);

  // 5. Colmillos delanteros anillados cortados en chaflán con tomas de aire frontales 3D.
  // Los vértices interiores se incrustan en el flanco de `neck` y se alinean en z = -9.6 con `hip`.
  const claw = body(b, [
    [-35.8, [10.6, 3.6], [15.4, 2.8], [16.8, -1.2], [10.8, -1.4], [10.6, 3.6]],
    [-24.2, [7.6, 5.2], [16.2, 3.6], [17.8, -2.2], [6.4, -2.8], [7.6, 5.2]],
    [-9.6, [8.6, 6.5], [17.8, 4.5], [19.6, -3.9, -5.0], [8.8, -4.0, -5.0], [8.6, 6.5]],
  ], (_, k) => (k === 2 ? low : k === 1 ? hullDeep : k === 0 ? lit : hull), undefined);
  // Tapa de cierre entre el arranque de los colmillos (claw), el hombro (hip) y el cuello (neck).
  b.both(v(8.7, 6.5, -9.6), v(17.8, 4.5, -9.6), v(19.5, -1.0, -12.0), v(8.7, -4.0, -14.6), hullDeep);
  b.both(v(8.7, 6.5, -9.6), v(8.7, -4.0, -14.6), v(8.7, -4.0, -9.0), v(8.7, 6.5, -9.0), hullDeep);
  for (const i of [0, 1]) {
    for (const k of [0, 1, 3]) {
      for (let j = 0; j < 3; j++) patch(b, cell(claw, i, k), [(j + 0.45) / 3, 0, (j + 0.88) / 3, 1], coal, 0.18);
    }
  }
  // Corte en chaflán diagonal, boca oscura profunda y rejilla 3D en cada colmillo delantero.
  body(b, [
    [-35.8, [10.6, 3.6], [15.4, 2.8], [16.8, -1.2], [11.2, -1.4], [10.6, 3.6]],
    [-34.2, [11.1, 3.1], [14.9, 2.4], [16.1, -0.7], [11.6, -0.9], [11.1, 3.1]],
    [-30.4, [11.4, 2.9], [14.5, 2.2], [15.6, -0.4], [11.8, -0.6], [11.4, 2.9]],
  ], (i) => (i === 0 ? accent : 0x0d1016), undefined, 0x06070a);
  b.beam(v(10.6, 3.6, -35.8), v(15.4, 2.8, -35.8), 0.34, 0.34, accent);
  b.beam(v(15.4, 2.8, -35.8), v(16.8, -1.2, -35.8), 0.34, 0.34, hullLight);
  for (const [y, cx, w] of [[0.15, 13.6, 4.4], [1.15, 13.4, 4.5], [2.15, 13.1, 4.2]] as const) {
    b.boxes(cx, y, -34.5, w, 0.22, 1.35, dark);
  }
  b.boxes(13.4, 1.15, -34.55, 0.28, 3.3, 1.3, metalDark);

  // 6. Popa negra inclinada con abertura central para el pequeño difusor (sin mover los 4 motores).
  b.both(v(0, 6.6, 39.6), v(8.7, 6.4, 39.6), v(8.7, -1.0, 38.6), v(0, -1.0, 38.6), 0x24262c);
  b.both(v(5.8, -1.0, 38.6), v(8.7, -1.0, 38.6), v(8.7, -4.0, 38.4), v(5.8, -4.0, 38.4), 0x24262c);
  b.both(v(8.7, 6.4, 39.6), v(16.7, 3.0, 40.8), v(14.0, -4.0, 38.4), v(8.7, -4.0, 38.4), 0x1b1d22);
  for (let i = 0; i < 2; i++) b.boxes(7.2, -3.2 + i * 0.9, 39.0, 2.2, 0.4, 0.5, i % 2 ? metal : metalDark);
  b.beam(v(-8.8, 6.7, 39.8), v(8.8, 6.7, 39.8), 0.7, 0.6, metal, metal, false);

  // Pequeño difusor trasero en canal de U invertida (boca abierta y visible bajo los cuatro escapes).
  body(b, [
    [32.0, [0, -2.0], [5.4, -2.0], [6.4, -4.0], [5.7, -4.0], [4.9, -2.35], [0, -2.35]],
    [38.4, [0, -1.0], [5.3, -1.0], [6.2, -4.0], [5.5, -4.0], [4.7, -1.45], [0, -1.45]],
    [41.0, [0, -0.7, 0.0], [5.0, -0.8, -0.5], [5.8, -4.0, -1.3], [5.1, -4.0, -1.3], [4.4, -1.25, -0.5], [0, -1.15, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x101218));
  // Cierre fino del borde trasero en U invertida para dar grosor real al chaflán.
  b.both(v(0, -0.7, 41.0), v(5.0, -0.8, 40.5), v(4.4, -1.25, 40.5), v(0, -1.15, 41.0), 0x1b1d23);
  b.both(v(5.0, -0.8, 40.5), v(5.8, -4.0, 39.7), v(5.1, -4.0, 39.7), v(4.4, -1.25, 40.5), 0x1b1d23);
  // Aletas verticales internas dentro del pequeño difusor.
  for (const x of [0, 2.5]) {
    slab(
      b,
      [v(x, -3.9, 33.0), v(x, -3.9, 39.8), v(x, -1.25, 40.7), v(x, -2.2, 33.0)],
      v(-0.26, 0, 0),
      [metalDark, 0x14161c, metal],
    );
  }
  // Separadores laterales entre los escapes exteriores (sin tapar la boca central del difusor).
  for (const x of [5.7, 11.4]) b.boxes(x, -2.6, 39.5, 0.45, 2.0, 1.8, metalDark);

  // 7. Pequeñas alas traseras en flecha saliendo de los flancos traseros (x <= 23.4) y alerón compacto.
  const rearWing: Panel = [
    v(15.8, 2.8, 28.6),
    v(23.4, 2.1, 35.8),
    v(23.2, 2.1, 39.8),
    v(15.4, 2.9, 38.8),
  ];
  slab(b, rearWing, v(0, -0.68, 0), [hull, hullDeep, accent]);
  patch(b, rearWing, [0.52, 0.1, 0.9, 0.34], accent, 0.16);
  patch(b, rearWing, [0.58, 0.56, 0.88, 0.78], coal, 0.16);
  b.lamp(23.3, 2.0, 38.6, 0.5, 0.45, 0.8, 0xff3a2a);

  const wingCenter: Panel = [
    v(0, 15.7, 33.2),
    v(0, 15.5, 39.8),
    v(10.1, 14.9, 39.4),
    v(9.7, 15.1, 33.6),
  ];
  slab(b, wingCenter, v(0, -0.72, 0), [accent, hullDeep, coal]);
  patch(b, wingCenter, [0.22, 0.06, 0.42, 0.94], hull, 0.16);
  patch(b, wingCenter, [0.68, 0.06, 0.82, 0.94], coal, 0.16);
  // Quillas laterales inclinadas del nuevo alerón.
  const finRear: Panel = [
    v(8.2, 7.2, 28.4),
    v(9.2, 6.2, 37.8),
    v(11.6, 17.0, 40.6),
    v(10.8, 16.8, 33.2),
  ];
  slab(b, finRear, v(-0.78, 0.18, 0), [coal, hullDeep, accent]);
  patch(b, finRear, [0.2, 0.12, 0.86, 0.28], accent, 0.16);
  b.lamp(11.4, 16.6, 40.5, 0.55, 0.65, 0.6, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CORALILLO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };