import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos reactores principales apilados en la torre central y dos auxiliares en los brazos exteriores. */
const NOZZLES: readonly Nozzle[] = [
  { x: 0, y: 15.8, z: 38.6, radius: 3.7 },
  { x: 0, y: 4.8, z: 39.4, radius: 3.7 },
  { x: -22.6, y: 5.0, z: 40.2, radius: 2.4 },
  { x: 22.6, y: 5.0, z: 40.2, radius: 2.4 },
];

/** Verde militar a bandas, con galones amarillos en las puntas (esquema original). */
const PAINT: Paint = { hull: 0x4c6b10, hullDeep: 0x2c420a, hullLight: 0x7c9a2c, accent: 0xf4ae1c };

/**
 * Bogavante Mk.II: mantiene la proa partida en dos pinzas, la cabina en gota, la torre de motores
 * y los dos brazos exteriores unidos por alas en delta; abre ligeramente las pinzas con canards
 * delanteros blindados, enlaza la torre con las derivas exteriores mediante un alerón puente
 * elevado y reparte la propulsión entre la torre central (dos bocas grandes en vertical) y los
 * extremos traseros de los brazos.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const lit = shade(hull, 1.16), low = shade(hullDeep, 0.72);

  // 1. Pinzas delanteras más largas y abiertas en V con canards blindados.
  const claw = body(b, [
    [-53.2, [3.8, 0.7], [5.2, 0.6], [6.0, -0.6], [5.8, -4.0], [3.8, -4.0], [3.8, 0.7]],
    [-41.5, [3.3, 2.9], [5.4, 2.3], [7.8, 0.5], [7.0, -4.0], [3.2, -4.0], [3.3, 2.9]],
    [-29.6, [2.8, 5.2], [6.0, 4.1], [8.8, 2.3], [8.0, -4.0], [2.8, -4.0], [2.8, 5.2]],
    [-18.0, [4.8, 6.9], [7.6, 5.6], [10.0, 3.8], [8.9, -4.0], [0, -4.0], [4.8, 6.9]],
    [-7.4, [7.0, 8.6], [9.2, 7.6], [11.0, 5.6], [9.7, -4.0], [0, -4.0], [7.0, 8.6]],
    [3.0, [8.9, 9.2], [10.8, 8.2], [14.8, 4.4], [10.0, -4.0], [0, -4.0], [8.9, 9.2]],
  ], (i, k) => (k === 3 ? hullDark : k === 4 ? hullDeep : k === 2 ? (i % 2 ? hullDeep : low) : i % 2 ? hull : lit), 0x1c2410);

  for (let i = 0; i < 5; i++) for (const k of [0, 1, 2]) patch(b, cell(claw, i, k), [0.2, 0, 0.42, 1], k === 2 ? hull : hullLight, 0.16);
  for (const u of [0.48, 0.68]) for (const k of [0, 1, 2]) patch(b, cell(claw, 0, k), [u, 0, u + 0.1, 1], accent, 0.24);
  for (let i = 0; i < 4; i++) b.boxes(4.8, -3.2 + i * 1.1, -53.3, 1.6, 0.6, 0.5, i % 2 ? metalDark : dark);

  // Pequeños canards blindados en el exterior de las pinzas.
  const canard: Panel = [
    v(7.4, -0.4, -42.2),
    v(13.6, -1.6, -34.2),
    v(13.2, -1.7, -30.2),
    v(8.5, 0.4, -30.6),
  ];
  slab(b, canard, v(0, -0.8, 0), [hull, low, hullLight]);
  patch(b, canard, [0.55, 0.12, 0.85, 0.88], accent, 0.18);

  // Toma central de láminas entre las pinzas, bajo el cristal.
  b.quad(v(-2.8, 5.1, -29.4), v(-2.8, -4.0, -29.4), v(2.8, -4.0, -29.4), v(2.8, 5.1, -29.4), dark);
  for (let i = 0; i < 5; i++) b.boxes(0, -2.6 + i * 1.7, -29.8, 4.8, 0.8, 1.0, i % 2 ? metalDark : metal);

  // 2. Cabina en gota bien asentada entre las pinzas y la torre.
  glazing(b, [
    [-29.6, [0, 5.5], [2.3, 5.4], [2.7, 5.2]],
    [-20.0, [0, 9.8], [2.7, 9.5], [4.6, 6.8]],
    [-10.6, [0, 14.0], [3.1, 13.6], [6.5, 8.2]],
    [-5.0, [0, 14.9], [3.7, 14.5], [7.4, 8.9]],
    [3.0, [0, 16.0], [4.2, 15.6], [4.7, 15.2]],
  ], { tint: 0x2c4a66, frame: 0x22261a, posts: [1, 2, 3] });

  // 3. Torre central de motores: algo más estilizada y rematada por una cresta blindada.
  const tower = body(b, [
    [-5.0, [7.3, 8.9], [7.4, 8.9], [7.6, 8.8], [8.0, 8.4]],
    [3.0, [0, 16.1], [4.3, 15.7], [7.0, 12.0], [8.9, 9.2]],
    [15.0, [0, 20.0], [4.6, 19.6], [7.4, 13.8], [8.9, 9.6]],
    [27.0, [0, 21.8], [4.5, 21.5], [7.2, 14.6], [8.6, 9.4]],
    [37.2, [0, 22.8], [4.4, 22.5], [6.8, 14.6], [8.0, 8.0]],
  ], (i, k) => (i === 0 ? hull : k === 0 ? (i % 2 ? hullLight : lit) : k === 1 ? (i % 2 ? hull : lit) : i % 2 ? hullDeep : hull));

  for (let i = 1; i < 4; i++) patch(b, cell(tower, i, 0), [0.36, 0, 0.6, 1], hullDeep, 0.16);
  for (const u of [0.72, 0.84]) for (const k of [0, 1]) patch(b, cell(tower, 3, k), [u, 0, u + 0.06, 1], accent, 0.24);
  mark(b, '77', cell(tower, 2, 1, 4, 2), [0.46, 0.42], v(0, 0, -1), 1.5, white);
  seam(b, cell(tower, 1, 1), [0.14, 0.14, 0.9, 0.84], 0.3, hullDeep);

  // Pequeña cresta/visera dorsal sobre la popa de la torre.
  body(b, [
    [16.0, [0, 20.1], [0.45, 20.0], [1.2, 19.4], [0, 19.2]],
    [28.5, [0, 24.4], [0.4, 24.2], [1.0, 21.6], [0, 21.2]],
    [39.4, [0, 25.0], [0.35, 24.8], [0.85, 22.6], [0, 22.4]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hull : hullDeep), undefined, dark);
  b.lamp(0, 24.4, 39.6, 1.8, 0.6, 0.5, 0xff3a2a);

  // Placa negra de popa para los dos reactores centrales.
  const stern = body(b, [[37.2, [0, 22.8], [4.4, 22.5]], [38.0, [0, 8.0], [8.0, 8.0]], [39.0, [0, -4.0], [5.4, -4.0]]], () => 0x25272d);
  for (const [i, w] of [[0, 0.5], [1, 0.6]] as const) {
    for (const u of [0.12, 0.9]) patch(b, cell(stern, i, 0), [u - 0.04, 0.1, u + 0.02, 0.1 + w], metalDark, 0.24);
  }

  // 4. Alas en delta algo más anchas y barridas, conectando la torre con los brazos.
  const wing = body(b, [
    [1.0, [8.9, 9.2], [14.8, 4.4], [14.8, 3.9], [12.0, 0.0], [9.8, -4.0]],
    [15.5, [8.9, 9.6], [19.8, 3.6], [19.8, 2.7], [14.6, -0.2], [9.8, -4.0]],
    [32.4, [8.4, 8.8], [19.8, 3.0], [19.8, 2.2], [14.0, 0.4], [8.4, -3.0]],
    [38.2, [8.0, 7.9], [8.8, 7.0], [8.6, 6.0], [6.8, 1.0], [5.4, -4.0]],
  ], (i, k) => (k === 0 ? (i === 1 ? hull : i ? hullDeep : lit) : k === 1 ? hullLight : k === 2 ? hullDeep : low));
  for (const w of [0.2, 0.5]) patch(b, cell(wing, 1, 0), [0, w, 1, w + 0.12], hullLight, 0.18);
  seam(b, cell(wing, 1, 0), [0.1, 0.68, 0.9, 0.94], 0.3, hullDeep);

  // Panza entre los cascos: faltaba y se veía el interior desde abajo.
  b.both(v(0, -4.0, -29.4), v(2.8, -4.0, -29.6), v(0, -4.0, -18.0), v(0, -4.0, -18.0), hullDark);
  const keel = [[3.0, 9.8, -4.0], [15.5, 9.8, -4.0], [32.4, 8.4, -3.0], [39.0, 5.4, -4.0]] as const;
  for (let i = 0; i < 3; i++) {
    const [z0, x0, y0] = keel[i], [z1, x1, y1] = keel[i + 1];
    b.both(v(0, y0, z0), v(x0, y0, z0), v(x1, y1, z1), v(0, y1, z1), i % 2 ? hullDark : low);
  }

  // 5. Brazos exteriores adelantados, con rampa de láminas y alojamiento trasero para toberas auxiliares.
  const arm = body(b, [
    [-27.2, [19.6, 1.2], [21.0, 1.0], [21.3, -0.2], [20.8, -4.0], [19.6, -4.0], [19.6, 1.2]],
    [-4.0, [19.6, 5.8], [22.8, 5.5], [23.2, 1.4], [22.4, -4.0], [19.6, -4.0], [19.6, 5.8]],
    [18.5, [19.6, 9.6], [24.6, 9.3], [24.8, 2.8], [23.8, -4.0], [19.6, -4.0], [19.6, 9.6]],
    [27.5, [19.6, 14.4], [25.6, 14.2], [25.8, 2.8], [24.8, -1.6], [19.6, -1.6], [19.6, 14.4]],
    [39.8, [19.6, 8.6], [25.4, 8.4], [25.6, 1.8], [24.8, 1.4], [19.6, 1.4], [19.6, 8.6]],
  ], (i, k) => (
    k === 0 ? (i === 3 ? 0x1c1e22 : i % 2 ? hullLight : lit)
      : k === 1 ? (i % 2 ? hull : lit)
        : k === 2 ? hullDeep
          : k === 3 ? low : hullDeep
  ), 0x1c2410, 0x202227);

  slats(b, cell(arm, 3, 0), [0.06, 0.08, 0.96, 0.92], 5, false, hull);
  for (let i = 0; i < 3; i++) for (const k of [0, 1]) patch(b, cell(arm, i, k), [0.3, 0, 0.5, 1], hullDeep, 0.16);
  for (const u of [0.1, 0.24]) for (const k of [0, 1, 2]) patch(b, cell(arm, 0, k), [u, 0, u + 0.07, 1], accent, 0.24);
  for (let i = 0; i < 3; i++) b.boxes(20.4, -2.8 + i * 1.4, -27.3, 1.2, 0.65, 0.5, dark);
  b.lamp(20.4, 0.3, -27.3, 1.1, 0.55, 0.5, 0xffc94a);
  mark(b, '77', cell(arm, 3, 1), [0.16, 0.34], v(0, 0, -1), 0.8, white);

  // Derivas cortas inclinadas hacia fuera sobre los hombros de los brazos exteriores.
  slab(
    b,
    [
      v(24.8, 11.4, 21.5),
      v(26.3, 18.8, 30.2),
      v(26.1, 18.4, 38.6),
      v(25.2, 11.8, 34.4),
    ],
    v(-1.1, 0.1, 0),
    [hull, hullDeep, hullLight],
  );
  const finOut: Panel = [v(24.8, 11.4, 21.5), v(25.2, 11.8, 34.4), v(26.1, 18.4, 38.6), v(26.3, 18.8, 30.2)];
  patch(b, finOut, [0.58, 0.14, 0.86, 0.84], accent, 0.18);

  // Alerón puente trasero en ligero ángulo descendente entre la torre central y las derivas.
  const bridge: Panel = [
    v(4.2, 21.6, 29.0),
    v(4.2, 22.2, 37.4),
    v(25.4, 18.4, 38.6),
    v(25.5, 18.7, 31.0),
  ];
  slab(b, bridge, v(0, -1.0, 0), [lit, hullDeep, hullLight]);
  patch(b, bridge, [0.14, 0.12, 0.86, 0.36], hullDeep, 0.18);
  patch(b, bridge, [0.14, 0.66, 0.86, 0.84], accent, 0.18);

  b.lamp(22.6, 14.8, 27.3, 3.0, 0.6, 0.8, 0xff3a2a);
  b.lamp(26.0, 18.2, 38.8, 0.65, 0.6, 0.6, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const BOGAVANTE: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
