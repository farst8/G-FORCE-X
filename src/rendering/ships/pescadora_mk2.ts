import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, patchThrough, slab } from './forms';
import type { Panel } from './parts';
import { between, drumNozzle, frame, mark, patch, rivets, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores de tambor en fila en la popa, ligeramente más salientes. */
const NOZZLES: readonly Nozzle[] = [
  { x: -14, y: 1, z: 46.2, radius: 3.8 },
  { x: 14, y: 1, z: 46.2, radius: 3.8 },
  { x: 0, y: 1.2, z: 46.2, radius: 3.8 },
];

/** Azul petróleo con el lomo naranja y dorsales dorados (paleta original). */
const PAINT: Paint = { hull: 0x1c5674, hullDeep: 0x0e3046, hullLight: 0xf4c21c, accent: 0xf08a1c };

/**
 * Águila Pescadora Mk.II: evolución estética de ave rapaz. Conserva el morro en pico con garras
 * pintadas, el lomo naranja, las tomas laterales y los tres reactores en fila; añade canards y
 * splitter frontal, suaviza el lomo en un fastback continuo, esculpe los pontones con bocas 3D y
 * alas laterales en flecha, diferencia la triple cola en dos derivas exteriores cantadas más una
 * aleta dorsal central baja y remata la popa con difusores ventrales entre los escapes.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.2), low = shade(hullDeep, 0.72), rust = shade(accent, 0.72);
  const white = 0xf2f0e8, coal = 0x14171e;

  // 1. Morro afilado en pico de águila, alineado exactamente en z = -15.5 con los pontones.
  const nose = body(b, [
    [-55.0, [0, 1.5], [0.35, 1.45], [0.45, 1.2], [0.35, 0.95], [0, 0.95]],
    [-43.2, [0, 5.6], [1.9, 5.3], [4.8, 1.8], [4.0, -2.4], [0, -2.5]],
    [-26.0, [0, 8.8], [3.0, 8.4], [8.0, 3.2], [7.5, -3.2], [0, -3.3]],
    [-15.5, [0, 9.6], [5.4, 9.0], [10.2, 5.4], [9.9, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i % 2 ? hullDeep : low)
        : k === 1 ? (i % 2 ? hull : lit)
          : i % 2 ? lit : hull
  ), low);

  seam(b, cell(nose, 1, 1), [0.14, 0.16, 0.94, 0.86], 0.28, hullDeep);
  // Garras pintadas a los lados del morro y dorsal '61'.
  for (let i = 0; i < 4; i++) {
    fang(
      b,
      cell(nose, i < 2 ? 1 : 2, 2),
      [i < 2 ? 0.94 - i * 0.24 : 0.86 - (i - 2) * 0.4, 0.96],
      [i < 2 ? 0.7 - i * 0.24 : 0.5 - (i - 2) * 0.4, 0.12],
      i < 2 ? 0.14 : 0.22,
      i % 2 ? white : 0xd8222a,
    );
  }
  mark(b, '61', cell(nose, 1, 0), [0.6, 0], v(-1, 0, 0), 0.62, hullLight, [1]);
  b.lamp(3.5, 2.9, -45.2, 0.55, 0.48, 1.6, 0xffe6a0);

  // Splitter frontal bajo la barbilla del pico y canards barridos en los flancos del morro.
  slab(
    b,
    [v(0, -2.55, -45.0), v(4.2, -2.55, -43.0), v(7.2, -3.3, -30.0), v(0, -3.3, -30.0)],
    v(0, -0.42, 0),
    [coal, dark, accent],
  );
  const canard: Panel = [
    v(5.4, 0.2, -37.5),
    v(12.2, -0.8, -26.5),
    v(11.8, -0.9, -22.0),
    v(8.2, 0.6, -21.5),
  ];
  slab(b, canard, v(0, -0.58, 0), [hull, hullDeep, accent]);
  patch(b, canard, [0.48, 0.1, 0.9, 0.34], accent, 0.14);

  // 2. Lomo naranja en fastback continuo (sin corte cuadrado trasero) + foso central con rejilla.
  const cowl = body(b, [
    [-26.0, [0, 8.85], [3.0, 8.5], [3.2, 8.2]],
    [-15.5, [0, 9.65], [5.4, 9.05], [10.2, 5.45]],
    [-8.0, [0, 10.2], [6.6, 9.8], [11.0, 6.2]],
    [3.5, [0, 15.6], [4.6, 15.4], [11.6, 7.6]],
    [18.5, [0, 14.4], [6.6, 14.1], [12.2, 9.2]],
    [30.5, [0, 10.8], [7.4, 10.5], [10.4, 8.4]],
    [42.2, [0, 7.4], [7.8, 7.2], [8.6, 6.8]],
  ], (i, k) => (
    i >= 4 && k === 0 ? (i === 4 ? 0x161a22 : hullDeep)
      : k ? (i % 2 ? shade(accent, 0.86) : accent)
        : i === 3 ? shade(accent, 1.08) : accent
  ));

  slats(b, cell(cowl, 4, 0), [0.1, 0.06, 0.9, 0.84], 6, false, rust);
  seam(b, cell(cowl, 3, 0), [0.12, 0.12, 0.92, 0.84], 0.3, rust);
  seam(b, cell(cowl, 3, 1), [0.1, 0.14, 0.92, 0.8], 0.3, rust);
  seam(b, cell(cowl, 5, 0), [0.12, 0.16, 0.88, 0.82], 0.26, low);
  mark(b, '61', cell(cowl, 3, 0), [0.5, 0], v(-1, 0, 0), 1.2, hullDeep, [1]);

  // 3. Cabina acristalada tendida y envolvente fundida con el lomo naranja.
  glazing(b, [
    [-26.0, [0, 9.15], [1.9, 9.0], [3.0, 8.6]],
    [-15.5, [0, 13.6], [2.9, 13.2], [5.4, 9.1]],
    [-8.0, [0, 15.2], [3.6, 14.8], [6.7, 9.85]],
    [3.5, [0, 15.85], [4.55, 15.65], [5.0, 15.2]],
  ], { tint: 0x0d2c44, frame: 0x14161c, posts: [1, 2] });

  // 4. Pontones laterales esculpidos y afinados hacia popa, sellando el vientre hasta x = 0.
  const pod = body(b, [
    [-15.5, [10.2, 5.4], [22.6, 4.8, 5.5], [25.0, -3.6, 5.5], [9.9, -4.0], [0, -4.0]],
    [3.5, [11.6, 7.6], [23.8, 6.4], [26.8, -3.6], [10.0, -4.0], [0, -4.0]],
    [22.0, [12.0, 9.0], [23.0, 7.2], [25.6, -3.6], [10.0, -4.0], [0, -4.0]],
    [34.5, [9.8, 8.0], [20.4, 6.6], [22.2, -3.4], [10.0, -4.0], [0, -4.0]],
    [42.2, [8.6, 6.8], [18.4, 5.8], [20.2, -3.2], [10.0, -3.6], [0, -3.6]],
  ], (i, k) => (
    k > 1 ? hullDark
      : k ? (i % 2 ? hullDeep : shade(hullDeep, 1.2))
        : i % 2 ? lit : hull
  ));

  // Bocas de admisión 3D hundidas en los pontones con lamas metálicas y divisor naranja.
  const mouth: Panel = [v(10.2, 5.4, -15.5), v(9.9, -4.0, -15.5), v(25.0, -3.6, -10.0), v(22.6, 4.8, -10.0)];
  b.both(...mouth, 0x0b0d12);
  for (let i = 0; i < 4; i++) {
    b.beam(between(mouth[0], mouth[1], (i + 0.5) / 4), between(mouth[3], mouth[2], (i + 0.5) / 4), 0.45, 0.72, i === 1 ? accent : metalDark, metal);
  }
  b.beam(between(mouth[0], mouth[3], 0.45), between(mouth[1], mouth[2], 0.45), 0.42, 0.85, accent, rust);
  frame(b, [mouth[0], mouth[3], mouth[2]], 0.52, hullLight);

  // Respiraderos superiores, juntas, dorsal '61' y remaches en los pontones.
  for (const w of [0.34, 0.68]) {
    for (let i = 0; i < 6; i++) {
      patch(
        b,
        cell(pod, i < 3 ? 0 : 1, 0),
        i < 3 ? [0.36 + i * 0.18, w, 0.46 + i * 0.18, w + 0.2] : [0.08 + (i - 3) * 0.16, w, 0.17 + (i - 3) * 0.16, w + 0.2],
        dark,
        0.18,
      );
    }
  }
  seam(b, cell(pod, 1, 0), [0.54, 0.14, 0.94, 0.86], 0.3, hullDeep);
  seam(b, cell(pod, 2, 0), [0.08, 0.18, 0.92, 0.84], 0.3, hullDeep);
  mark(b, '61', cell(pod, 1, 1), [0.46, 0.33], v(0, 0, -1), 1.3, hullLight);
  patch(b, cell(pod, 2, 1), [0.16, 0.36, 0.84, 0.54], accent, 0.16);
  rivets(b, cell(pod, 0, 1), 5, 1, 0.16, low);

  // Alas cortas en flecha («plumas de rapaz») empotradas en el costado exterior de los pontones.
  const sideWing: Panel = [
    v(24.6, 0.4, 4.0),
    v(28.1, -1.0, 20.5),
    v(27.7, -1.2, 29.0),
    v(22.4, 0.2, 28.5),
  ];
  slab(b, sideWing, v(0, -0.78, 0), [hull, low, accent]);
  patch(b, sideWing, [0.16, 0.12, 0.86, 0.32], accent, 0.14);
  patch(b, sideWing, [0.22, 0.62, 0.84, 0.8], hullLight, 0.14);
  b.lamp(27.7, -1.2, 28.6, 0.55, 0.5, 1.0, 0xff3a2a);

  // 5. Triple cola moderna diferenciada: dos derivas exteriores cantadas + aleta dorsal central baja.
  const outerFin: Panel = [
    v(13.6, 7.6, 23.0),
    v(13.6, 6.0, 41.8),
    v(20.4, 25.4, 48.8),
    v(19.8, 25.0, 40.6),
  ];
  slab(b, outerFin, v(-0.92, 0.22, 0), [accent, rust, hullDeep]);
  patchThrough(b, outerFin, [0.46, 0, 0.8, 1], hullDeep, 0.92);
  mark(b, '61', outerFin, [0.64, 0.36], v(0, 0, -1), 0.95, hullLight);
  b.lamp(20.0, 25.0, 48.8, 0.7, 0.9, 0.55, 0xff3a2a);

  // Aleta dorsal central baja tipo tiburón naciendo del lomo naranja hasta la popa.
  const centerFin = [
    v(0.42, 14.0, 17.5),
    v(0.42, 16.4, 28.5),
    v(0.42, 18.4, 44.8),
    v(0.42, 12.6, 44.2),
    v(0.42, 7.2, 42.2),
  ];
  slab(b, centerFin, v(-0.84, 0, 0), [accent, accent, hullDeep], true);
  for (const x of [0.54, -0.54]) {
    b.quad(v(x, 12.2, 31.0), v(x, 15.8, 34.0), v(x, 17.4, 43.2), v(x, 11.4, 42.2), hullDeep);
  }
  b.lamp(0, 17.8, 44.8, 0.75, 0.85, 0.5, 0xff3a2a, false);

  // 6. Mamparo trasero plano y hermético en z = 42.2 (corrige el hueco triangular del original),
  // barra de freno y difusores ventrales entre los tres reactores.
  b.both(v(0, 7.4, 42.2), v(7.8, 7.2, 42.2), v(8.6, 6.8, 42.2), v(0, 6.8, 42.2), 0x181b22);
  b.both(v(0, 6.8, 42.2), v(8.6, 6.8, 42.2), v(10.0, -3.6, 42.2), v(0, -3.6, 42.2), 0x181b22);
  b.both(v(8.6, 6.8, 42.2), v(18.4, 5.8, 42.2), v(20.2, -3.2, 42.2), v(10.0, -3.6, 42.2), 0x181b22);
  frame(
    b,
    [v(0, 7.4, 42.25), v(7.8, 7.2, 42.25), v(8.6, 6.8, 42.25), v(18.4, 5.8, 42.25), v(20.2, -3.2, 42.25), v(10.0, -3.6, 42.25), v(0, -3.6, 42.25)],
    0.55,
    metalDark,
  );
  b.boxes(0, 6.6, 42.4, 34.0, 0.65, 0.7, metal);
  b.lamp(0, 7.3, 42.4, 10.4, 0.45, 0.4, 0xff3a2a, false);
  for (let i = 0; i < 4; i++) {
    b.boxes(7.0, -1.8 + i * 1.65, 42.4, 5.2, 0.42, 0.6, i % 2 ? metal : metalDark);
  }

  // Difusor inferior bajo los tres escapes con aletas verticales en los vanos entre reactores.
  b.boxes(0, -3.7, 42.2, 36.0, 0.55, 2.6, coal);
  for (const x of [4.8, 7.0, 9.2, 18.8]) {
    slab(
      b,
      [v(x, -4.0, 32.0), v(x, -3.6, 43.4), v(x, -2.0, 43.4), v(x, -3.6, 32.0)],
      v(-0.32, 0, 0),
      [x === 7.0 ? metal : metalDark, 0x14171f, accent],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const PESCADORA: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };