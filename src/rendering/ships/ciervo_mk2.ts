import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { blend, darkNozzle, drumNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores en triángulo (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -12.2, y: 1.8, z: 42.0, radius: 4.0 },
  { x: 12.2, y: 1.8, z: 42.0, radius: 4.0 },
  { x: 0, y: 12.0, z: 41.6, radius: 3.1 },
];

/** Verde oliva oscuro, colmillos de marfil y rotulación amarilla (paleta original). */
const PAINT: Paint = { hull: 0x56502a, hullDeep: 0x2e2b14, hullLight: 0xe6e2d6, accent: 0xffe60a };

/**
 * Ciervo Mk.II: conserva las cotas exactas del original (Z: -45.0..42.0, X: ±24.4, Y: -4.0..17.4).
 * Pinzas curvadas con dentículo interior, lomo central en un único plano inclinado, astas limpias
 * sin apéndices en las alas, collar hexagonal limpio en los motores laterales y un difusor trasero
 * en canal de U invertida que nace desde el suelo en z = 16.0 con remate achaflanado en diagonal.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.2), low = shade(hullDeep, 0.76);

  // 1. Pinzas de marfil curvadas hacia fuera (x <= 24.4) con dentículo interior.
  const at = (t: number, x: number, y: number): readonly [number, number] => {
    const bow = Math.sin(t * Math.PI) * 1.4;
    return [6.6 + (x - 6.6) * t + bow, -0.6 + (y + 0.6) * t];
  };
  const steps = [0.004, 0.2, 0.42, 0.64, 0.82, 1];
  body(
    b,
    steps.map((t) => [-45.0 + 41.5 * t, at(t, 13.6, 6.4), at(t, 23.0, 6.2), at(t, 24.4, -4.0), at(t, 11.0, -4.0), at(t, 13.6, 6.4)]),
    (i, k) => shade(blend(hullLight, hull, [0, 0.12, 0.34, 0.62, 0.86][i]), [1, 0.82, 0.5, 0.7][k]),
  );
  // Dentículos interiores en las pinzas mirando al hueco de la cabina.
  slab(
    b,
    [v(10.8, 0.8, -28.0), v(6.6, 0.1, -24.8), v(11.4, -0.8, -22.2)],
    v(0, -1.1, 0),
    [hullLight, blend(hullLight, hull, 0.3), accent],
  );

  // 2. Espina central, cabina colgada entre las mandíbulas y lomo trasero en un único plano continuo (y <= 17.1).
  // Se recorta el suelo central desde z = 16.0 para abrir el canal real del difusor sin partes colgantes.
  const spine = body(b, [
    [-22.8, [0, 8.0], [5.1, 7.9], [5.2, 7.4], [0, 6.4]],
    [-16.0, [0, 9.5], [5.1, 9.4], [8.5, 5.2], [0, 3.6]],
    [-3.5, [0, 10.8], [5.1, 10.7], [13.2, 6.7], [0, -4.0]],
    [8.2, [0, 15.6], [3.7, 15.5], [11.8, 7.8], [0, -4.0]],
    [16.0, [0, 15.9], [3.65, 15.75], [11.2, 7.85], [6.4, 0.2]],
    [28.0, [0, 16.5], [3.55, 16.35], [10.4, 7.95], [6.2, 2.2]],
    [38.8, [0, 17.1, 0.8], [3.5, 16.9, 0.8], [9.6, 8.0, -0.4], [6.0, 3.6, 0.6]],
  ], (i, k) => (k === 2 ? (i < 2 ? low : hullDark) : k === 0 ? (i % 2 ? hull : lit) : i % 2 ? hullDeep : hull), hullDeep);
  // Cierre ventral entre el suelo de la cabina (z = 8.2) y el arranque del canal (z = 16.0).
  b.both(v(0, -4.0, 8.2), v(6.8, -4.0, 8.2), v(6.4, 0.2, 16.0), v(0, 0.2, 16.0), hullDark);
  b.both(v(6.8, -4.0, 8.2), v(6.8, -4.0, 16.0), v(6.4, 0.2, 16.0), v(6.4, 0.2, 16.0), low);
  // Suelo de la panza y mamparo entre la cabina y las mandíbulas: faltaban y se veía el interior.
  b.both(v(0, -4.0, -3.5), v(6.8, -4.0, -3.5), v(6.8, -4.0, 8.2), v(0, -4.0, 8.2), hullDark);
  b.both(v(13.4, 6.7, -3.5), v(0, -4.0, -3.5), v(11.0, -4.0, -3.5), v(13.6, 6.4, -3.5), hullDeep);

  // V amarilla bajo la cabina, toma sutil, juntas y dorsal numérico.
  patch(b, cell(spine, 0, 1), [0.1, 0.06, 0.98, 0.98], accent, 0.18);
  fang(b, cell(spine, 1, 1), [0.16, 0.02], [0.5, 0.96], 0.3, accent);
  patch(b, cell(spine, 1, 1), [0, 0.5, 0.42, 0.98], accent, 0.18);
  patch(b, cell(spine, 2, 1), [0.62, 0.04, 0.96, 0.16], accent, 0.18);
  for (const i of [3, 4]) seam(b, cell(spine, i, 0), [0.08, 0.14, 0.92, 0.84], 0.3, hullDeep);
  seam(b, cell(spine, 5, 1), [0.1, 0.1, 0.9, 0.84], 0.3, low);
  mark(b, '23', cell(spine, 4, 0), [0.5, 0], v(-1, 0, 0), 0.85, accent, [1]);

  // Cabina colgada entre los colmillos.
  glazing(b, [
    [-23.0, [0, 8.1], [5.0, 8.0], [5.2, 7.7]],
    [-11.0, [0, 16.7], [2.0, 16.6], [5.2, 9.9]],
    [-1.8, [0, 16.3], [2.8, 16.1], [5.1, 11.0]],
    [8.2, [0, 15.7], [3.6, 15.6], [3.7, 15.3]],
  ], { tint: 0x2476b8, frame: 0x24210f, posts: [1, 2] });

  // 3. Jorobas laterales sobre las mandíbulas (x <= 24.4) con toma frontal 3D y remate limpio hacia los motores.
  const pod = body(b, [
    [-3.5, [13.2, 6.7], [13.4, 6.8], [17.0, 6.6], [23.0, 6.2], [24.4, -4.0], [6.8, -4.0]],
    [8.0, [11.8, 7.8], [11.9, 9.8], [17.2, 9.8], [23.1, 6.2], [24.4, -4.0], [6.8, -4.0]],
    [15.6, [11.4, 7.8], [11.7, 12.0], [17.3, 12.0], [23.1, 6.2], [24.4, -4.0], [6.8, -4.0]],
    [23.6, [10.8, 7.9], [11.5, 14.0], [17.0, 14.0], [22.4, 6.2], [23.7, -4.0], [7.2, -4.0]],
    [28.0, [10.6, 8.0], [10.8, 8.2], [17.4, 7.7], [21.6, 6.2], [22.8, -4.0], [7.4, -4.0]],
    [35.2, [10.0, 8.0], [10.2, 8.0], [16.8, 7.0], [19.0, 5.8], [19.8, -3.2], [7.6, -3.2]],
  ], (i, k) => (
    k === 4 ? hullDark
      : k === 3 ? (i % 2 ? hullDeep : shade(hullDeep, 1.14))
        : i === 2 && k < 3 ? (k === 0 ? shade(accent, 0.7) : k === 1 ? accent : shade(accent, 0.86))
          : i === 3 && k === 1 ? 0x17181c
            : k === 2 ? hull
              : i % 2 ? hull : lit
  ), undefined, 0x191a1e);

  slats(b, cell(pod, 3, 1), [0.06, 0.06, 0.94, 0.94], 4, false, metalDark);
  patch(b, cell(pod, 2, 1), [0.3, 0.24, 0.72, 0.76], hull, 0.2);
  for (const i of [0, 1]) seam(b, cell(pod, i, 1), [0.12, 0.14, 0.94, 0.86], 0.3, hullDeep);
  seam(b, cell(pod, 4, 2), [0.1, 0.12, 0.9, 0.88], 0.3, hullDeep);
  mark(b, '23', cell(pod, 2, 3), [0.2, 0.5], v(0, 0, -1), 1.7, accent);
  for (const [u0, u1] of [[0.4, 0.56], [0.7, 0.8]] as const) {
    for (const k of [2, 3]) patch(b, cell(pod, 4, k), [u0, 0, u1, 1], hullDeep, 0.18);
  }
  b.lamp(24.4, 4.6, 0.0, 0.6, 0.6, 2.0, 0xffd070);

  // Toma de aire frontal integrada en cada joroba con láminas 3D.
  b.boxes(16.6, 8.6, 7.6, 4.6, 1.4, 0.9, 0x12141a);
  for (const y of [8.25, 8.9]) b.boxes(16.6, y, 7.25, 4.2, 0.18, 0.45, metalDark);

  // Astas estabilizadoras limpias en la popa (sin apéndices en las alas).
  const antler: Panel = [
    v(17.8, 7.8, 28.0),
    v(18.6, 6.2, 37.8),
    v(23.8, 16.6, 40.4),
    v(23.2, 16.8, 34.4),
  ];
  slab(b, antler, v(-0.95, 0.15, 0), [hull, low, accent]);
  patch(b, antler, [0.22, 0.66, 0.84, 0.84], hullLight, 0.16);
  b.lamp(23.5, 16.5, 40.5, 0.6, 0.55, 0.6, 0xff3a2a);

  // Collar hexagonal limpio centrado en cada drumNozzle inferior (±12.2, 1.8, r = 4.0), sin tapa trasera que genere triángulos.
  body(b, [
    [35.2, [9.5, 6.45], [14.9, 6.45], [17.55, 1.8], [14.9, -2.85], [9.5, -2.85], [6.85, 1.8], [9.5, 6.45]],
    [38.2, [9.7, 6.15], [14.7, 6.15], [17.2, 1.8], [14.7, -2.55], [9.7, -2.55], [7.2, 1.8], [9.7, 6.15]],
    [40.2, [9.8, 6.0], [14.6, 6.0], [17.0, 1.8], [14.6, -2.4], [9.8, -2.4], [7.4, 1.8], [9.8, 6.0]],
  ], (i, k) => (i === 1 ? metal : k === 3 ? low : k % 2 ? hullDeep : metalDark));

  // 4. Popa acanalada sellada encima del canal y difusor exagerado en canal de U invertida.
  b.both(v(0, 17.0, 39.6), v(3.5, 16.9, 39.6), v(9.6, 8.0, 38.4), v(0, 8.0, 38.4), 0x191a1e);
  b.both(v(0, 8.0, 38.4), v(9.6, 8.0, 38.4), v(6.0, 3.6, 39.4), v(0, 3.6, 39.4), 0x191a1e);
  for (let i = 0; i < 4; i++) b.boxes(0, 9.6 + i * 1.8, 38.9 + i * 0.2, 13.6 - i * 2.4, 0.4, 0.6, i % 2 ? metal : metalDark);
  b.beam(v(3.5, 17.1, 39.6), v(-3.5, 17.1, 39.6), 0.8, 0.6, dark, metal, false);

  // Difusor trasero cortado y encajado en canal de U invertida (paredes hasta y = -4.0 para sellar el suelo).
  body(b, [
    [16.0, [0, 0.2], [6.4, 0.2], [7.4, -4.0], [6.6, -4.0], [5.8, 0.2], [0, 0.2]],
    [28.0, [0, 2.2], [6.2, 2.1], [7.4, -4.0], [6.5, -4.0], [5.6, 1.8], [0, 1.8]],
    [35.8, [0, 3.6], [6.1, 3.4], [7.6, -3.2], [6.3, -3.2], [5.4, 3.0], [0, 3.0]],
    [41.4, [0, 4.3, 0.0], [5.9, 4.1, -0.5], [7.0, -1.6, -2.4], [6.2, -1.6, -2.4], [5.2, 3.55, -0.5], [0, 3.7, 0.0]],
  ], (_, k) => (
    k === 0 ? hullDeep
      : k === 1 ? low
        : k === 2 ? metalDark
          : k === 3 ? 0x16181e
            : 0x0c0e13
  ));
  // Sellado lateral interior del canal para que las paredes lleguen exactas hasta el suelo del casco.
  for (const [z0, y0, x0, z1, y1, x1] of [
    [16.0, -4.0, 6.6, 28.0, -4.0, 6.5],
    [28.0, -4.0, 6.5, 35.8, -3.2, 6.3],
    [35.8, -3.2, 6.3, 39.0, -1.6, 6.2],
  ] as const) {
    b.both(v(x0, y0, z0), v(x1, y1, z1), v(x1, y1 + 4.8, z1), v(x0, y0 + 4.2, z0), 0x12141a);
  }
  // Aletas verticales internas dentro del canal en U invertida.
  for (const x of [2.1, 4.2]) {
    slab(
      b,
      [v(x, -3.9, 20.0), v(x, -3.9, 38.6), v(x, 3.3, 41.0), v(x, 0.2, 20.0)],
      v(-0.28, 0, 0),
      [metalDark, 0x14161c, metal],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) {
    if (x) drumNozzle(b, x, y, z, radius);
    else darkNozzle(b, x, y, z, radius);
  }
  return b.finish();
}

export const CIERVO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
