import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, patchThrough, slab } from './forms';
import type { Panel } from './parts';
import { between, darkNozzle, drumNozzle, frame, mark, patch, rivets, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores en popa: uno central grande de tambor y dos auxiliares (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -8.4, y: 3.8, z: 41.4, radius: 2.4 },
  { x: 8.4, y: 3.8, z: 41.4, radius: 2.4 },
  { x: 0, y: 3.6, z: 42, radius: 3.8 },
];

/** Dos azules: ultramar en el morro y el lomo, añil en las alas (paleta original). */
const PAINT: Paint = { hull: 0x4c55b4, hullDeep: 0x1a22b0, hullLight: 0xf0f2fa, accent: 0x8f98e6 };

/**
 * Narval Mk.II: evolución estilizada que sustituye la torre vertical a plomo y la cuña tosca
 * por un perfil delta fastback mucho más deportivo. Afila el morro con toma frontal 3D, splitter
 * y sonda de proa; integra una cabina `glazing` tendida que fluye hacia una admisión dorsal hueca
 * con aleta central baja; remata las alas con winglets cantados y sella la popa sobre un difusor
 * Venturi con cinco aletas bajo los tres reactores.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.16), low = shade(hullDeep, 0.62), sea = shade(hullDeep, 1.2), coal = 0x141720;

  // 1. Casco delta afilado en cuña más tendida y escultórica.
  const wedge = body(b, [
    [-46.8, [0, -1.2], [2.4, -1.3], [3.4, -1.8], [3.2, -2.6], [0, -2.7]],
    [-34.4, [0, 3.2], [4.4, 3.1], [8.6, 0.8], [11.6, -3.8], [0, -3.9]],
    [-21.0, [0, 6.2], [6.6, 6.0], [13.6, 2.8], [19.4, -4.0], [0, -4.0]],
    [-6.0, [0, 8.8], [8.0, 8.6], [17.4, 4.4], [26.2, -4.0], [0, -4.0]],
    [8.0, [0, 9.6], [8.4, 9.5], [18.4, 4.8], [28.2, -4.0], [0, -4.0]],
    [19.4, [0, 10.2], [8.6, 10.0], [18.6, 5.2], [28.4, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i < 2 ? (k === 2 ? hullDeep : k === 1 ? sea : hullDeep)
        : k === 2 ? (i % 2 ? hull : shade(hull, 0.88))
          : i % 2 ? lit : hull
  ), coal);

  // Toma frontal hundida, splitter inferior, sonda de proa («colmillo de narval») y faros LED.
  b.boxes(0, -1.95, -46.85, 5.4, 0.24, 0.45, accent);
  b.boxes(0, -1.95, -46.9, 0.32, 1.25, 0.5, metalDark);
  slab(
    b,
    [v(0, -2.75, -48.0), v(3.6, -2.75, -46.8), v(10.8, -3.85, -35.0), v(0, -3.85, -35.0)],
    v(0, -0.45, 0),
    [coal, dark, accent],
  );
  // Pequeña sonda/espolón central en la punta de la proa.
  b.beam(v(0, -1.5, -46.8), v(0, -1.8, -49.2), 0.32, 0.32, hullLight, accent, false);
  b.lamp(6.4, -1.4, -41.2, 1.3, 0.42, 1.8, 0xfff0c8);
  b.lamp(10.2, -2.2, -35.6, 0.9, 0.36, 1.8, accent);

  // Gráficos deportivos, juntas, remaches y dorsales '18'.
  for (const [u0, u1] of [[0.1, 0.24], [0.4, 0.54]] as const) {
    for (const k of [1, 2]) patch(b, cell(wedge, 2, k), [u0, 0, u1, 1], hullDeep, 0.18);
  }
  patch(b, cell(wedge, 0, 0), [0.34, 0, 0.46, 1], accent, 0.18);
  mark(b, '18', cell(wedge, 0, 0), [0.72, 0], v(-1, 0, 0), 0.9, hullLight, [1]);
  for (const k of [1, 2]) seam(b, cell(wedge, 1, k), [0.1, 0.14, 0.92, 0.86], 0.28, low);
  mark(b, '18', cell(wedge, 4, 2), [0.46, 0.28], v(0, 0, -1), 1.45, hullLight);
  seam(b, cell(wedge, 4, 1), [0.08, 0.14, 0.92, 0.86], 0.3, hullDeep);
  rivets(b, cell(wedge, 3, 1), 6, 1, 0.14, hullDeep);

  // Winglets cantados en las puntas de las alas delta para afilar la planta y el perfil.
  const winglet: Panel = [
    v(26.4, -3.6, -4.0),
    v(28.2, -3.6, 19.2),
    v(29.0, 1.2, 22.0),
    v(28.0, 0.8, 8.0),
  ];
  slab(b, winglet, v(-0.75, 0.18, 0), [hullDeep, low, accent]);
  patch(b, winglet, [0.16, 0.56, 0.88, 0.84], accent, 0.14);
  b.lamp(28.6, 1.0, 21.4, 0.55, 0.5, 1.2, 0xff3a2a);

  // 2. Cabina acristalada tendida y continua fundida sin escalón con el lomo trasero.
  glazing(b, [
    [-34.4, [0, 3.45], [3.6, 3.35], [4.4, 3.1]],
    [-22.0, [0, 10.0], [4.2, 9.7], [6.6, 6.1]],
    [-10.0, [0, 13.0], [4.6, 12.6], [7.9, 8.2]],
    [-1.5, [0, 13.8], [4.8, 13.5], [8.2, 9.2]],
  ], { tint: 0x0f3444, frame: 0x14182c, posts: [1, 2] });

  // 3. Lomo fastback aerodinámico (reemplaza la torre cortada a plomo) + admisión dorsal 3D hueca.
  const tower = body(b, [
    [-1.5, [0, 13.9], [4.8, 13.5], [6.4, 11.4], [8.2, 9.2]],
    [6.5, [0, 17.6], [3.8, 17.3], [6.6, 13.4], [8.5, 9.5]],
    [19.4, [0, 16.4], [4.4, 16.1], [6.8, 13.0], [8.6, 10.0]],
    [30.0, [0, 13.0], [5.4, 12.8], [7.0, 10.8], [8.0, 9.6]],
    [39.2, [0, 9.2], [6.8, 9.0], [7.0, 8.9], [7.0, 8.8]],
  ], (i, k) => (
    k === 0 ? (i ? hullDeep : sea)
      : i % 2 ? shade(hullDeep, 0.84) : hullDeep
  ));

  // Admisión dorsal 3D hueca sobre el arranque del fastback con lamas en `accent` y divisor central.
  body(b, [
    [1.0, [0, 18.8], [2.6, 18.5], [3.8, 15.8], [0, 15.8]],
    [7.5, [0, 19.2], [2.8, 18.9], [4.2, 16.6], [0, 16.6]],
    [18.5, [0, 16.9], [2.0, 16.7], [3.6, 16.1], [0, 16.1]],
  ], (i, k) => (k === 0 ? (i ? hullDeep : sea) : low), 0x0d1018, coal);
  b.both(v(0, 18.4, 0.95), v(2.3, 18.1, 0.95), v(3.4, 16.0, 0.95), v(0, 16.0, 0.95), 0x0a0d14);
  for (const [y, w] of [[16.7, 5.8], [17.6, 4.8]] as const) {
    b.boxes(0, y, 0.88, w, 0.28, 0.5, accent);
  }
  b.boxes(0, 17.2, 0.82, 0.34, 2.3, 0.55, hullLight);

  // Aleta dorsal baja tipo narval recorriendo el lomo trasero hasta la popa.
  body(b, [
    [14.0, [0, 17.6], [0.22, 17.5], [0.65, 16.8], [0, 16.6]],
    [26.5, [0, 20.4], [0.2, 20.2], [0.62, 14.0], [0, 13.8]],
    [36.6, [0, 22.8], [0.18, 22.6], [0.54, 10.2], [0, 10.0]],
    [40.8, [0, 22.0], [0.16, 21.8], [0.4, 18.6], [0, 18.4]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? sea : hullDeep), undefined, coal);

  seam(b, cell(tower, 1, 1), [0.08, 0.16, 0.72, 0.88], 0.3, low);
  mark(b, '18', cell(tower, 2, 0), [0.5, 0], v(-1, 0, 0), 0.75, hullLight, [1]);
  for (const w of [0.2, 0.44, 0.68]) patch(b, cell(tower, 1, 2), [0.44, w, 0.88, w + 0.12], dark, 0.2);
  slats(b, cell(tower, 3, 0), [0.12, 0.12, 0.88, 0.84], 5, false, low);

  // 4. Cola estrechada y cierre hermético de la espalda de las alas en z = 19.4 con rejilla 3D.
  const tail = body(b, [
    [19.4, [8.6, 10.0], [18.6, 5.2], [18.6, 4.6], [9.6, -4.0], [0, -4.0]],
    [25.5, [8.4, 9.9], [17.4, 5.0], [17.4, 4.4], [9.6, -4.0], [0, -4.0]],
    [39.2, [7.0, 9.0], [13.2, 4.4], [13.2, 3.8], [10.4, -2.6], [0, -2.6]],
  ], (i, k) => (k > 2 ? hullDark : k === 2 ? low : i ? hull : lit));

  // Espalda plana de las alas delta sellando el escalón en z = 19.4 con lamas metálicas.
  const back: Panel = [v(18.6, 5.2, 19.4), v(9.6, -4.0, 19.4), v(28.4, -4.0, 19.4), v(18.6, 4.6, 19.4)];
  b.both(v(18.6, 5.2, 19.4), v(28.4, -4.0, 19.4), v(9.6, -4.0, 19.4), v(18.6, 4.6, 19.4), 0x13151c);
  for (let i = 0; i < 4; i++) {
    const t = 0.24 + i * 0.18;
    b.beam(between(back[0], back[1], t), between(back[0], back[2], t), 0.45, 0.65, metalDark, metal);
  }
  for (const u of [0.2, 0.54]) patch(b, cell(tail, 1, 0), [u, 0, u + 0.2, 1], hullDeep, 0.18);

  // 5. Timones en V abiertos, más largos, finos y barridos hacia atrás.
  const rudder: Panel = [
    v(17.2, 5.0, 24.5),
    v(13.2, 4.4, 39.0),
    v(24.2, 17.2, 43.4),
    v(25.2, 16.6, 34.6),
  ];
  slab(b, rudder, v(-0.75, 0.45, 0), [hull, hullDeep, accent]);
  for (const u of [0.22, 0.62]) patchThrough(b, rudder, [u, 0, u + 0.16, 1], hullDeep, 0.9);
  mark(b, '18', rudder, [0.46, 0.52], v(0, 0, -1), 0.95, hullLight);
  b.lamp(24.6, 16.9, 43.2, 0.75, 0.6, 1.0, 0xff3a2a);

  // 6. Mamparo trasero plano y hermético en z = 39.2 + difusor Venturi debajo de los 3 reactores.
  b.both(v(0, 9.2, 39.2), v(7.0, 9.0, 39.2), v(13.2, 4.4, 39.2), v(0, 4.4, 39.2), 0x1a1c24);
  b.both(v(0, 4.4, 39.2), v(13.2, 4.4, 39.2), v(10.4, -2.6, 39.2), v(0, -2.6, 39.2), 0x1a1c24);
  frame(
    b,
    [v(0, 9.2, 39.25), v(7.0, 9.0, 39.25), v(13.2, 4.4, 39.25), v(10.4, -2.6, 39.25), v(0, -2.6, 39.25)],
    0.55,
    metalDark,
  );
  b.boxes(0, 8.2, 39.4, 15.0, 0.55, 0.65, metal);
  b.lamp(0, 9.1, 39.4, 9.0, 0.45, 0.4, 0xff3a2a, false);
  for (let i = 0; i < 3; i++) {
    b.boxes(4.6, 1.6 + i * 2.0, 39.4, 1.6, 0.45, 0.6, i % 2 ? metal : metalDark);
  }

  // Difusor Venturi en U invertida integrado bajo los tres reactores (z = 26.5..40.8).
  body(b, [
    [26.5, [0, -3.7], [8.8, -3.7], [9.4, -4.0], [8.8, -4.0], [8.2, -3.9], [0, -3.9]],
    [34.0, [0, -2.1], [8.6, -2.2], [9.2, -3.6], [8.6, -3.6], [8.0, -2.6], [0, -2.5]],
    [40.6, [0, -0.45, 0.0], [8.2, -0.65, -0.5], [9.0, -2.8, -1.5], [8.3, -2.8, -1.5], [7.6, -1.1, -0.5], [0, -0.9, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0c0e15));
  b.both(v(0, -0.45, 40.6), v(8.2, -0.65, 40.1), v(7.6, -1.1, 40.1), v(0, -0.9, 40.6), 0x222630);
  b.both(v(8.2, -0.65, 40.1), v(9.0, -2.8, 39.1), v(8.3, -2.8, 39.1), v(7.6, -1.1, 40.1), 0x222630);

  // Cinco aletas verticales dentro del difusor siguiendo la rampa ascendente.
  slab(
    b,
    [v(0.22, -3.95, 27.5), v(0.22, -2.8, 39.4), v(0.22, -0.9, 40.5), v(0.22, -3.75, 27.5)],
    v(-0.44, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[3.0, -0.96], [6.0, -1.04]] as const) {
    slab(
      b,
      [v(x, -3.95, 27.5), v(x, -2.8, 39.3), v(x, topY, 40.2), v(x, -3.75, 27.5)],
      v(-0.34, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, -0.68, 40.7, 2.4, 0.4, 0.35, 0xff3a2a, false);

  for (const { x, y, z, radius } of NOZZLES) {
    if (x) darkNozzle(b, x, y, z, radius);
    else drumNozzle(b, x, y, z, radius);
  }
  return b.finish();
}

export const NARVAL: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };