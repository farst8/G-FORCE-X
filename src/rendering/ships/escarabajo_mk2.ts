import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, machinery, slab } from './forms';
import type { Panel } from './parts';
import { darkNozzle, frame, mark, patch, seam, shade, tongue } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos reactores principales en popa y el cohete superior sobre el doble pilón (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -4.8, y: 1.5, z: 43.8, radius: 3.4 },
  { x: 4.8, y: 1.5, z: 43.8, radius: 3.4 },
  { x: 0, y: 16.6, z: 47.4, radius: 2.8 },
];

/** Verde esmeralda y oro, con llamas granate en el lomo (paleta original). */
const PAINT: Paint = { hull: 0x138a48, hullDeep: 0x0b5a2e, hullLight: 0x5fd08c, accent: 0xf0b40e };

/**
 * Escarabajo Mk.II: modernización deportiva respetando las cotas exactas del original
 * (Z: -47.0..47.4, X: ±30.0, Y: -4.0..26.4). Mantiene el caparazón verde ancho, el cuerpo
 * dorado con llamas granate y rampa de láminas, y el cohete superior; evoluciona la silueta
 * con tomas de aire 3D en los hombros, splitter frontal dorado, cabina más tendida, doble
 * pilón en A invertida con túnel abierto bajo el cohete, deriva blanca más barrida, aletas
 * traseras en los flancos y difusor inferior en popa.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const gold = accent, bronze = shade(accent, 0.74), red = 0xb8241a, lit = shade(hull, 1.16);

  // 1. Caparazón verde esmeralda ancho y esculpido (x <= 30.0, z: -37.0..42.6).
  const shell = body(b, [
    [-37.0, [0, 2.8], [10.4, 2.9], [11.2, 2.7], [11.0, 2.2], [0, 2.2]],
    [-31.0, [0, 3.6], [12.8, 3.8], [17.4, 2.2], [13.2, -3.9], [0, -4.0]],
    [-23.4, [0, 6.0], [15.4, 6.2], [23.6, 5.7], [24.6, -3.9], [0, -4.0]],
    [-11.0, [0, 7.2], [16.4, 7.2], [26.2, 7.2], [27.4, -3.9], [0, -4.0]],
    [1.0, [0, 8.2], [16.6, 8.2], [28.8, 8.4], [30.0, -3.9], [0, -4.0]],
    [3.4, [0, 11.2], [22.6, 11.1], [28.4, 8.2], [29.4, -3.9], [0, -4.0]],
    [16.0, [0, 9.3], [20.8, 9.2], [25.0, 7.4], [25.8, -3.9], [0, -4.0]],
    [29.0, [0, 7.3], [18.4, 7.2], [21.2, 6.4], [21.8, -3.9], [0, -4.0]],
    [42.6, [0, 5.7], [10.6, 5.7], [11.2, 5.4], [11.2, -2.8], [0, -2.9]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i === 4 && k === 0 ? 0x14161b
        : k === 2 ? (i === 0 ? hullDeep : i % 2 ? hullDeep : shade(hullDeep, 1.18))
          : k === 1 ? (i % 2 ? hull : lit)
            : i > 4 ? (i % 2 ? hull : lit) : i % 2 ? lit : hull
  ), hullDeep, 0x202228);

  // Estrías claras en la cubierta de popa, rejillas laterales, juntas y dorsal '44'.
  slats(b, cell(shell, 6, 2), [0.02, 0.24, 0.98, 0.86], 7, false, 0x2c5a3c);
  mark(b, '44', cell(shell, 3, 2), [0.5, 0.5], v(0, 0, -1), 1.55, white);
  for (const i of [2, 3]) seam(b, cell(shell, i, 1), [0.08, 0.12, 0.92, 0.88], 0.3, hullDeep);
  seam(b, cell(shell, 5, 1), [0.06, 0.14, 0.94, 0.86], 0.3, hullDeep);

  // 2. Cuerpo dorado encajado en el caparazón con proa más perfilada y mandíbulas de escarabajo.
  const flank = body(b, [
    [-47.0, [2.8, 3.2], [3.2, 2.8]],
    [-44.0, [2.9, 6.8], [5.4, 3.0]],
    [-34.6, [8.2, 9.5], [12.2, 4.0]],
    [-22.6, [9.5, 12.9], [16.6, 6.9]],
    [-17.0, [5.7, 15.7], [16.7, 7.4]],
    [2.6, [7.0, 14.6], [16.7, 8.5]],
    [4.4, [7.0, 14.4], [11.8, 11.4]],
    [27.6, [10.2, 7.6], [10.5, 7.4]],
  ], (i) => (i === 3 ? shade(gold, 1.1) : i % 2 ? gold : i > 4 ? bronze : shade(gold, 0.94)));
  b.both(v(0, 3.2, -47.0), v(2.8, 3.2, -47.0), v(2.9, 6.8, -44.0), v(0, 7.1, -44.0), 0x15171c);
  b.both(v(0, 3.2, -47.0), v(3.2, 2.8, -47.0), v(10.4, 2.6, -37.0), v(0, 2.6, -37.0), bronze);

  // Rejilla frontal reforzada en el morro oscuro con divisor central.
  for (const [y, z] of [[4.0, -46.2], [4.9, -45.4], [5.8, -44.6]] as const) {
    b.boxes(0, y, z, 5.2, 0.24, 0.4, gold);
  }
  b.boxes(0, 4.9, -45.4, 0.34, 2.6, 0.5, bronze);

  // Mandíbulas frontales de escarabajo saliendo de los hombros del caparazón verde (z >= -46.2).
  const mandible = body(b, [
    [-46.2, [7.0, 1.4], [9.2, 1.2], [9.8, -0.4], [8.8, -1.6], [6.8, -1.5], [7.0, 1.4]],
    [-38.0, [9.6, 2.9], [13.6, 2.5], [15.4, 0.2], [13.0, -3.4], [9.4, -3.2], [9.6, 2.9]],
    [-29.0, [12.6, 4.4], [18.4, 3.4], [20.4, 0.6], [16.8, -3.9], [12.0, -3.9], [12.6, 4.4]],
  ], (_, k) => (
    k === 0 ? lit
      : k === 1 ? hull
        : k === 2 ? hullDeep
          : k === 3 ? hullDark
            : 0x16191f
  ), bronze, hullDeep);
  patch(b, cell(mandible, 0, 0), [0.14, 0.16, 0.88, 0.48], gold, 0.16);
  patch(b, cell(mandible, 1, 0), [0.08, 0.18, 0.72, 0.42], hullLight, 0.16);
  b.lamp(8.1, 0.35, -46.3, 1.5, 0.55, 0.45, 0xffe48a);

  // Alerón-puente delantero suspendido entre las mandíbulas y anclado a la nariz dorada.
  slab(
    b,
    [v(0, -0.7, -46.4), v(7.4, -0.9, -45.6), v(9.8, -1.6, -39.2), v(0, -1.4, -39.2)],
    v(0, -0.55, 0),
    [0x15171c, dark, gold],
  );
  b.boxes(3.2, 0.8, -43.2, 0.65, 4.0, 4.2, bronze);

  const roof = body(b, [
    [-17.0, [0, 15.9], [5.8, 15.7]],
    [-6.0, [0, 15.5], [6.4, 15.2]],
    [4.4, [0, 14.7], [7.1, 14.4]],
  ], (i) => (i ? gold : shade(gold, 1.08)));
  const grate = body(b, [
    [4.4, [0, 14.7], [7.1, 14.4]],
    [27.6, [0, 7.8], [10.3, 7.6]],
  ], () => dark);
  slats(b, cell(grate, 0, 0), [0, 0, 1, 0.98], 8, false, shade(gold, 0.86));

  // Llamas granate sobre el lomo y los flancos dorados.
  for (const [u, w, s] of [[0.1, 0.2, 0.34], [0.3, 0.62, 0.3], [-0.1, 0.9, 0.2]] as const) {
    tongue(b, cell(roof, 1, 0), [1, w], [u, w * 0.9], s, red);
  }
  tongue(b, cell(flank, 4, 0), [0.96, 0.2], [0.2, 0.42], 0.24, red);
  tongue(b, cell(flank, 4, 0), [0.9, 0.52], [0.4, 0.66], 0.2, red);
  frame(b, [v(3.2, 3.4, -47.0), v(5.4, 3.1, -44.0), v(12.2, 4.2, -34.6), v(16.7, 7.1, -22.6), v(16.8, 8.6, 2.6)], 0.5, bronze);

  // 3. Cabina en gota más tendida y envolvente.
  glazing(b, [
    [-44.0, [0, 7.2], [2.0, 7.1], [2.9, 6.8]],
    [-34.6, [0, 13.4], [4.9, 13.0], [8.3, 9.6]],
    [-29.0, [0, 14.8], [5.7, 14.4], [8.9, 11.2]],
    [-22.6, [0, 15.7], [5.9, 15.4], [9.6, 13.0]],
    [-17.0, [0, 16.1], [5.7, 15.9], [5.9, 15.7]],
  ], { tint: 0x26489c, frame: 0x20232a, posts: [1, 3] });

  // 4. Doble pilón en A invertida (túnel central abierto) sosteniendo el cohete superior y deriva barrida.
  const pylon: Panel = [
    v(6.2, 7.6, 26.8),
    v(6.6, 5.8, 41.8),
    v(2.6, 14.4, 43.0),
    v(2.4, 14.4, 31.8),
  ];
  slab(b, pylon, v(-1.1, 0.2, 0), [hull, hullDeep, hullLight]);
  patch(b, pylon, [0.22, 0.16, 0.78, 0.34], gold, 0.16);

  // Cohete superior modernizado con aro de admisión frontal biselado y morro de latón.
  b.turned(
    0,
    16.6,
    [[26.4, 2.4], [26.8, 4.4], [29.8, 4.5], [30.2, 4.1], [38.0, 4.1], [38.4, 4.3], [40.0, 4.3], [40.4, 4.1], [46.6, 3.6]],
    8,
    (seg, face) => (
      seg === 0 ? dark
        : seg === 1 ? (face % 2 ? bronze : gold)
          : seg === 2 || seg === 4 || seg === 5 || seg === 6 ? bronze
            : face === 0 || face === 7 ? white
              : face % 2 ? hull : lit
    ),
    false,
  );
  b.boxes(0, 16.6, 26.9, 4.8, 4.8, 0.5, 0x15171c);

  // Deriva dorsal blanca más barrida hacia atrás (y <= 26.4) con franja verde y piloto rojo.
  slab(
    b,
    [v(0.4, 20.0, 34.4), v(0.4, 24.6, 38.8), v(0.4, 26.4, 45.6), v(0.4, 20.0, 44.6)],
    v(-0.8, 0, 0),
    [0xe6ebe8, 0xe6ebe8, hullLight],
    true,
  );
  for (const lift of [0.62, -0.62]) {
    b.quad(v(lift, 21.5, 36.8), v(lift, 22.8, 38.2), v(lift, 23.0, 44.8), v(lift, 21.5, 44.5), hull);
  }
  b.lamp(0, 26.2, 45.4, 0.8, 0.6, 1.2, 0xff3a2a);

  // 5. Aletas estabilizadoras traseras en los flancos del caparazón (x <= 29.4) para equilibrar la popa.
  const rearFin: Panel = [
    v(21.6, 5.8, 22.8),
    v(14.8, 5.2, 39.2),
    v(29.0, 11.4, 41.6),
    v(29.4, 11.0, 32.8),
  ];
  slab(b, rearFin, v(0, -0.82, 0), [hull, hullDeep, hullLight]);
  patch(b, rearFin, [0.18, 0.64, 0.88, 0.82], gold, 0.16);
  b.lamp(29.1, 11.2, 41.4, 0.6, 0.55, 0.8, 0xff3a2a);

  // 6. Popa con maquinaria lateral, difusor inferior con aletas y los tres reactores.
  machinery(b, [v(9.4, -2.4, 42.8), v(10.6, -2.4, 42.8), v(10.6, 5.2, 42.8), v(9.4, 5.2, 42.8)], 1, 0);
  b.boxes(0, 1.6, 43.0, 1.0, 7.0, 0.8, metalDark);
  // Difusor inferior bajo los dos reactores traseros.
  b.boxes(0, -3.1, 41.8, 18.8, 0.55, 2.8, 0x181a20);
  for (const x of [0, 4.6, 9.0]) {
    b.boxes(x, -2.4, 42.2, 0.42, 1.7, 2.2, x === 0 ? metal : metalDark);
  }

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const ESCARABAJO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
