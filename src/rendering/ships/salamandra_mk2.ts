import type * as THREE from 'three';
import type { Vec3 } from '../../math/vec3';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { darkNozzle, frame, mark, patch, seam, shade, tongue } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores escalonados en popa (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -5.6, y: 4.6, z: 35, radius: 3.1 },
  { x: 5.6, y: 4.6, z: 35, radius: 3.1 },
  { x: -13.2, y: 2.4, z: 37, radius: 2.4 },
  { x: 13.2, y: 2.4, z: 37, radius: 2.4 },
];

/** Rosa encendido que arde en amarillo hacia la popa (paleta original). */
const PAINT: Paint = { hull: 0xdc3c90, hullDeep: 0x96205e, hullLight: 0xf68ac0, accent: 0xf6d21a };

/**
 * Salamandra Mk.II: evolución estilizada que sustituye el casco abultado de lancha y el timón
 * rectangular trasero por un perfil bajo y tenso de competición. Afila la proa con splitter
 * inferior, integra una cabina `glazing` envolvente, esculpe las tomas de aire de los hombros
 * con conductos 3D profundos, reemplaza la aleta vertical por una cola de salamandra barrida
 * hacia atrás acompañada de estabilizadores traseros cantados y remata la popa con un difusor
 * Venturi bajo los cuatro reactores escalonados.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const lit = shade(hull, 1.14), low = shade(hullDeep, 0.78), red = 0xd8231c, coal = 0x1a1c22;

  // 1. Casco ancho y bajo de líneas tensas, con proa afilada y transición cromática rosa -> amarillo.
  const rows = body(b, [
    [-51.5, [0, -1.6], [2.8, -1.7], [3.6, -2.0], [3.8, -2.5], [3.6, -2.9], [0, -3.0]],
    [-41.0, [0, 3.2], [4.2, 3.1], [6.4, 2.2], [10.4, 0.2], [13.2, -3.0], [0, -3.1]],
    [-31.0, [0, 7.6], [4.6, 7.4], [7.2, 5.2], [13.4, 3.0], [18.6, -3.0], [0, -3.2]],
    [-20.0, [0, 10.6], [5.2, 10.2], [8.2, 7.2], [16.4, 4.8], [23.2, -3.0], [0, -3.3]],
    [-8.0, [0, 14.8], [4.8, 14.5], [8.0, 9.8], [17.8, 6.2], [25.6, -3.0], [0, -3.4]],
    [8.0, [0, 14.2], [5.2, 13.9], [8.6, 9.8], [18.8, 6.4], [26.6, -3.0], [0, -3.6]],
    [21.0, [0, 12.6], [5.8, 12.3], [9.2, 9.2], [18.4, 5.8], [25.4, -2.8], [0, -3.8]],
    [28.5, [0, 11.2], [6.2, 11.0], [9.4, 8.6], [17.6, 5.2], [23.6, -2.4], [0, -3.8]],
    [33.4, [0, 9.8], [6.4, 9.6], [9.6, 8.0], [16.8, 5.0], [21.6, -2.0], [0, -3.6]],
  ], (i, k) => {
    if (k === 4) return hullDark;
    if (i > 5) return k === 0 ? accent : k === 3 ? shade(accent, 0.84) : k === 1 ? shade(accent, 0.92) : shade(accent, 1.04);
    return k === 0 ? (i % 2 ? hull : lit) : k === 1 ? hullDeep : k === 2 ? (i % 2 ? lit : hull) : i % 2 ? hull : shade(hull, 0.9);
  }, coal, coal);

  // Splitter frontal inferior con acento amarillo, toma delantera y faros LED rasgados.
  slab(
    b,
    [v(0, -3.05, -52.4), v(4.2, -3.05, -51.4), v(12.2, -3.05, -41.6), v(0, -3.05, -41.6)],
    v(0, -0.45, 0),
    [coal, dark, accent],
  );
  b.boxes(0, -2.3, -51.55, 5.8, 0.24, 0.45, accent);
  b.lamp(6.8, 0.4, -45.6, 1.4, 0.42, 1.8, 0xfff0c8);
  b.lamp(11.4, -0.8, -39.4, 0.9, 0.36, 2.2, accent);

  // Llamas características: lenguas rojas y amarillas avanzando sobre el rosa hacia delante.
  for (const [k, count] of [[0, 2], [2, 3], [3, 5]] as const) {
    for (let j = 0; j < count; j++) {
      const w = (j + 0.5) / count, reach = 0.08 + ((j * 7 + k * 3) % 5) * 0.09, size = 0.86 / count;
      tongue(b, cell(rows, 5, k), [1.04, w], [reach, w + 0.06], size, red, 0.17);
      tongue(b, cell(rows, 5, k), [1.04, w], [reach + 0.34, w + 0.04], size * 0.7, accent, 0.24);
      tongue(b, cell(rows, 6, k), [0.86, w + 0.08], [0.1, w + 0.02], size * 0.36, red, 0.17);
    }
  }

  // Placas, juntas, dorsal '66', rejilla de proa y filete perimetral en el borde del faldón.
  for (let i = 1; i < 5; i++) seam(b, cell(rows, i, 3), [0.06, 0.12, 0.94, 0.88], 0.26, i % 2 ? hullDeep : hullLight);
  seam(b, cell(rows, 1, 2), [0.1, 0.1, 0.9, 0.86], 0.26, hullDeep);
  mark(b, '66', cell(rows, 3, 3), [0.5, 0.5], v(0, 0, -1), 1.4, white);
  mark(b, '66', cell(rows, 0, 0), [0.58, 0], v(-1, 0, 0), 0.92, white, [1]);
  slats(b, cell(rows, 0, 0), [0.12, 0.04, 0.36, 0.72], 3, false, 0x5a1a3c);
  seam(b, cell(rows, 4, 0), [0.08, 0.16, 0.66, 0.82], 0.28, hullDeep);
  patch(b, cell(rows, 4, 0), [0.74, 0.22, 0.88, 0.76], dark, 0.2);
  frame(b, rows.map((r) => r[4]), 0.55, low);

  // Aletillas laterales («branquias») empotradas en la parte baja de los faldones.
  const gillFin: Panel = [
    v(21.2, -1.8, -16.0),
    v(28.4, -2.6, -2.0),
    v(28.2, -2.6, 8.5),
    v(24.6, -1.8, 10.0),
  ];
  slab(b, gillFin, v(0, -0.58, 0), [coal, dark, accent]);
  patch(b, gillFin, [0.46, 0.12, 0.9, 0.34], accent, 0.14);

  // 2. Cabina acristalada envolvente (`glazing`) fundida limpiamente con el morro y el lomo.
  glazing(b, [
    [-35.0, [0, 6.0], [3.6, 5.85], [4.4, 5.65]],
    [-26.0, [0, 11.8], [3.8, 11.4], [6.6, 7.6]],
    [-17.0, [0, 14.8], [4.4, 14.4], [7.6, 9.0]],
    [-8.0, [0, 15.0], [4.75, 14.65], [7.9, 9.95]],
  ], { tint: 0x263a82, frame: 0x241e2c, posts: [1, 2] });
  b.beam(v(0, 6.05, -34.9), v(0, 11.85, -26.0), 0.44, 0.38, 0x241e2c, 0x241e2c, false);

  // 3. Tomas de aire esculpidas en los hombros con conducto 3D hueco y cola fundida en el capó.
  const pod = body(b, [
    [-12.0, [7.8, 9.2], [10.4, 12.4], [15.8, 10.6], [17.6, 5.6], [8.0, 8.2]],
    [2.0, [8.2, 9.8], [10.6, 12.6], [16.4, 10.6], [18.4, 6.2], [8.4, 8.6]],
    [14.0, [8.8, 9.5], [10.8, 11.4], [15.6, 9.6], [18.4, 6.0], [8.9, 8.4]],
    [22.0, [9.2, 9.1], [10.4, 9.3], [14.2, 7.6], [18.0, 5.6], [9.2, 8.4]],
  ], (i, k) => (
    k === 1 ? (i % 2 ? lit : hullLight)
      : k === 0 ? hullDeep
        : k === 2 ? (i === 2 ? accent : hull) : low
  ), undefined, coal);

  // Boca frontal hundida de cada toma con lamas metálicas y reborde claro/amarillo.
  body(b, [
    [-12.0, [7.8, 9.2], [10.4, 12.4], [15.8, 10.6], [17.6, 5.6], [8.0, 8.2]],
    [-11.2, [8.4, 9.3], [10.5, 11.8], [15.2, 10.2], [16.8, 6.1], [8.5, 8.6]],
    [-7.2, [8.8, 9.4], [10.6, 11.3], [14.6, 9.9], [16.0, 6.6], [8.9, 8.9]],
  ], (i) => (i === 0 ? metalDark : 0x0d0f15), undefined, 0x06070a);
  b.beam(v(10.4, 12.4, -12.0), v(15.8, 10.6, -12.0), 0.32, 0.32, hullLight);
  b.beam(v(15.8, 10.6, -12.0), v(17.6, 5.6, -12.0), 0.3, 0.3, accent);
  for (const [y, cx, w] of [[7.6, 12.8, 6.8], [8.9, 12.6, 6.4], [10.2, 12.4, 5.2]] as const) {
    b.boxes(cx, y, -10.8, w, 0.24, 1.3, y === 8.9 ? metal : dark);
  }
  b.boxes(12.6, 8.9, -10.85, 0.28, 3.8, 1.25, 0x161920);
  seam(b, cell(pod, 0, 1), [0.1, 0.14, 0.9, 0.84], 0.26, hullDeep);
  for (let i = 0; i < 3; i++) patch(b, cell(pod, 1, 1), [0.18 + i * 0.2, 0.22, 0.28 + i * 0.2, 0.78], dark, 0.18);

  // 4. Aleta dorsal «cola de salamandra» barrida hacia atrás (sustituye el timón rectangular).
  const finPoly = [
    v(0.5, 13.8, 11.0),
    v(0.5, 21.2, 21.0),
    v(0.5, 33.2, 38.0),
    v(0.5, 31.4, 46.8),
    v(0.5, 13.0, 42.2),
    v(0.5, 9.6, 33.4),
  ];
  slab(b, finPoly, v(-1.0, 0, 0), [hull, hull, accent], true);
  // Llamas rojas y amarillas recorriendo el borde trasero de la cola dorsal.
  for (const side of [1, -1]) {
    const x = 0.5 * side, at = (y: number, z: number, lift: number): Vec3 => v(x + lift * side, y, z);
    b.quad(at(13.0, 42.2, 0.1), at(31.4, 46.8, 0.1), at(32.0, 43.8, 0.1), at(13.6, 39.8, 0.1), accent);
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      const y = 14.0 + t * 16.4, zBack = 40.2 + t * 3.8, tip = zBack - 5.2 - (i % 2) * 1.8;
      b.quad(at(y - 1.1, zBack, 0.12), at(y + 1.2, zBack + 0.4, 0.12), at(y + 0.6, tip + 1.8, 0.12), at(y - 0.1, tip, 0.12), red);
      b.quad(at(y - 0.7, zBack, 0.18), at(y + 0.8, zBack + 0.3, 0.18), at(y + 0.4, tip + 3.0, 0.18), at(y, tip + 2.0, 0.18), accent);
    }
  }
  const finRef: Panel = [v(0.5, 12.2, 24.0), v(0.5, 13.0, 40.0), v(0.5, 30.0, 43.0), v(0.5, 23.0, 26.0)];
  mark(b, '66', finRef, [0.4, 0.4], v(0, 0, -1), 1.75, white);
  b.lamp(0, 31.7, 46.2, 0.85, 0.7, 1.4, 0xff3a2a, false);

  // 5. Estabilizadores traseros cantados sobre los faldones para equilibrar la silueta de popa.
  const rearFin: Panel = [
    v(18.6, 5.2, 18.0),
    v(17.2, 4.6, 33.2),
    v(26.4, 12.4, 37.6),
    v(25.8, 12.0, 29.2),
  ];
  slab(b, rearFin, v(-0.85, 0.2, 0), [hull, low, accent]);
  patch(b, rearFin, [0.18, 0.62, 0.88, 0.84], accent, 0.16);
  patch(b, rearFin, [0.22, 0.18, 0.8, 0.34], red, 0.16);
  b.lamp(26.1, 12.2, 37.5, 0.6, 0.55, 0.8, 0xff3a2a);

  // 6. Carenado de los reactores exteriores, difusor Venturi central y los cuatro escapes.
  body(b, [
    [33.4, [10.4, 5.2], [16.0, 5.2], [17.0, 2.4], [16.0, -0.4], [10.4, -0.4], [9.4, 2.4], [10.4, 5.2]],
    [35.8, [10.9, 4.7], [15.5, 4.7], [16.4, 2.4], [15.5, 0.1], [10.9, 0.1], [10.0, 2.4], [10.9, 4.7]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hullDeep : k === 3 ? coal : metalDark), undefined, coal);

  // Difusor Venturi ventral bajo los dos reactores centrales con cinco aletas verticales.
  body(b, [
    [22.5, [0, -3.6], [8.8, -3.6], [9.4, -4.0], [8.8, -4.0], [8.2, -3.85], [0, -3.85]],
    [30.0, [0, -1.6], [8.6, -1.7], [9.2, -3.8], [8.6, -3.8], [8.0, -2.1], [0, -2.0]],
    [35.0, [0, 0.4, 0.0], [8.2, 0.2, -0.5], [8.8, -3.2, -1.6], [8.2, -3.2, -1.6], [7.6, -0.3, -0.5], [0, -0.1, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0d1016));
  b.both(v(0, 0.4, 35.0), v(8.2, 0.2, 34.5), v(7.6, -0.3, 34.5), v(0, -0.1, 35.0), 0x22252e);
  b.both(v(8.2, 0.2, 34.5), v(8.8, -3.2, 33.4), v(8.2, -3.2, 33.4), v(7.6, -0.3, 34.5), 0x22252e);

  slab(
    b,
    [v(0.22, -3.9, 23.5), v(0.22, -3.1, 33.8), v(0.22, -0.1, 34.8), v(0.22, -3.6, 23.5)],
    v(-0.44, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[2.8, -0.2], [5.6, -0.28]] as const) {
    slab(
      b,
      [v(x, -3.9, 23.5), v(x, -3.1, 33.6), v(x, topY, 34.5), v(x, -3.6, 23.5)],
      v(-0.34, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, 0.15, 35.1, 3.2, 0.45, 0.35, 0xff3a2a, false);

  // Remates metálicos de popa y los cuatro reactores en sus cotas originales.
  b.boxes(0, 4.6, 33.6, 1.0, 6.8, 0.8, metalDark);
  b.boxes(0, 8.6, 33.6, 18.0, 0.6, 0.8, metal);
  for (let i = 0; i < 3; i++) b.boxes(18.6, -0.4 + i * 1.1, 33.5, 3.6 - i * 0.6, 0.42, 0.6, i % 2 ? metal : metalDark);
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const SALAMANDRA: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };