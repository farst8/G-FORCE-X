import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { between, drumNozzle, frame, mark, onPanel, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores de tambor en triángulo (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -7, y: 1.6, z: 40.4, radius: 3.7 },
  { x: 7, y: 1.6, z: 40.4, radius: 3.7 },
  { x: 0, y: 14.6, z: 40.4, radius: 3.7 },
];

/** Granate con las bandas del costado en celeste. La comparte el Chacal. */
export const CANID_PAINT: Paint = { hull: 0x9c1226, hullDeep: 0x5c0a16, hullLight: 0xf2ecea, accent: 0x5cdcf6 };

/**
 * Zorro Mk.II: corrige el hueco de unión entre la proa (`nose`) y el bloque trasero (`rump`)
 * haciendo coincidir ambas secciones exactamente en z = 6.0 con la espalda de las aletas sellada
 * a ras. Moderniza la silueta con un hocico más afilado, splitter inferior, canards delanteros,
 * tomas de aire 3D en las aletas de la cintura, torre con admisión dorsal hueca, derivas en V
 * («orejas de zorro») y un difusor Venturi compacto entre los dos reactores inferiores.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.18), low = shade(hullDeep, 0.72), sea = shade(accent, 0.72), coal = 0x16171b;

  // 1. Morro afilado («hocico de zorro») que termina exactamente en z = 6.0 para enlazar con `rump`.
  const nose = body(b, [
    [-51.5, [0, 1.6], [2.2, 1.5], [3.6, 1.1], [4.6, 0.3], [4.4, -1.0], [0, -1.0]],
    [-34.0, [0, 5.8], [3.3, 5.7], [5.8, 4.2], [8.5, 3.0], [8.2, -1.0], [0, -1.0]],
    [-16.0, [0, 9.8], [3.6, 9.7], [6.9, 7.0], [11.0, 4.4], [10.6, -1.1], [0, -1.1]],
    [-1.0, [0, 12.6], [3.8, 12.5], [8.4, 8.6], [16.4, 5.6], [15.6, -1.2], [0, -1.2]],
    [6.0, [0, 12.8], [5.4, 12.5], [9.2, 9.2], [19.6, 6.2], [18.4, -1.2], [0, -1.2]],
  ], (i, k) => (
    k === 4 ? hullDark
      : k === 3 ? hull
        : k === 0 ? (i === 2 ? accent : i % 2 ? lit : hull)
          : k === 1 ? (i % 2 ? hull : lit)
            : i % 2 ? hull : shade(hull, 0.88)
  ), coal);

  // Bandas celestes / verde mar en los costados del morro.
  for (let i = 0; i < 4; i++) {
    patch(b, cell(nose, i, 3), [0, 0, 1, 0.18], accent, 0.14);
    patch(b, cell(nose, i, 3), [0, 0.52, 1, 1], sea, 0.14);
  }

  // Parrilla frontal hundida con lamas, splitter inferior oscuro y faros rasgados.
  for (let i = 0; i < 3; i++) {
    b.boxes(0, 1.0 - i * 0.72, -51.45 + i * 0.15, 6.6 + i * 0.6, 0.26, 0.45, i === 1 ? accent : metalDark);
  }
  b.boxes(0, 0.3, -51.5, 0.34, 1.9, 0.5, metalDark);
  slab(
    b,
    [v(0, -1.05, -52.2), v(4.8, -1.05, -51.2), v(7.2, -1.05, -42.5), v(0, -1.05, -42.5)],
    v(0, -0.45, 0),
    [coal, dark, accent],
  );
  b.lamp(4.3, 0.35, -50.2, 0.7, 0.48, 1.3, 0xffe6a0);

  // Canards delanteros bajos empotrados en los flancos del morro.
  const canard: Panel = [
    v(7.6, 0.4, -31.5),
    v(13.8, -0.4, -22.0),
    v(13.4, -0.4, -18.0),
    v(9.8, 0.6, -17.5),
  ];
  slab(b, canard, v(0, -0.6, 0), [hull, hullDeep, accent]);
  patch(b, canard, [0.46, 0.12, 0.88, 0.36], hullLight, 0.14);

  // Garabatos blancos característicos (flechas gemelas, colmillos), juntas y dorsal '81'.
  fang(b, cell(nose, 1, 1), [0.62, 0.02], [0.98, 0.98], 0.36, accent);
  const arrow = (panel: Panel, at: number, way: number): void => {
    const notch = onPanel(panel, at + way * 0.13, 0, 0.16);
    b.both(onPanel(panel, at, 0, 0.16), onPanel(panel, at + way * 0.3, 0.74, 0.16), notch, notch, hullLight);
  };
  arrow(cell(nose, 1, 0), 0.44, -1);
  arrow(cell(nose, 1, 0), 0.6, 1);
  fang(b, cell(nose, 2, 2), [0.5, 0.02], [0.96, 0.96], 0.5, hullLight);
  fang(b, cell(nose, 1, 2), [0.9, 0.06], [0.3, 0.7], 0.3, hullLight);
  fang(b, cell(nose, 3, 2), [0.62, 0.02], [0.3, 0.94], 0.5, hullLight);
  mark(b, '81', cell(nose, 0, 0), [0.64, 0], v(-1, 0, 0), 0.8, hullLight, [1]);
  seam(b, cell(nose, 1, 1), [0.08, 0.16, 0.56, 0.86], 0.28, hullDeep);

  // Tomas de aire 3D integradas sobre las aletas laterales de la cintura (z = -3.0..6.0).
  body(b, [
    [-3.0, [11.2, 6.2], [15.4, 5.2], [15.0, 2.0], [11.0, 2.6], [11.2, 6.2]],
    [6.0, [11.8, 8.2], [18.8, 6.2], [18.0, 2.2], [11.6, 3.2], [11.8, 8.2]],
  ], (_, k) => (k === 0 ? lit : k === 1 ? hull : hullDeep), 0x0d1016, coal);
  for (const y of [3.2, 4.3, 5.2]) {
    b.boxes(13.2, y, -3.05, 3.6, 0.22, 0.55, y === 4.3 ? accent : metalDark);
  }

  // 2. Cabina acristalada tendida y sellada sobre la transición z = -1.0..20.6.
  glazing(b, [
    [-1.0, [0, 12.8], [3.6, 12.7], [3.9, 12.5]],
    [6.0, [0, 16.8], [4.4, 16.5], [5.4, 12.5]],
    [14.0, [0, 17.5], [4.8, 17.2], [7.6, 11.2]],
    [20.6, [0, 17.9], [5.1, 17.7], [5.6, 17.2]],
  ], { tint: 0x26409c, frame: 0x1e1a22, posts: [1, 2] });

  // 3. Bloque de popa (`rump`): arranca exactamente en z = 6.0 con la misma sección central que `nose`.
  const rump = body(b, [
    [6.0, [5.4, 12.5], [9.2, 9.2], [11.0, 4.8], [10.8, 1.6], [9.2, -1.2], [0, -1.2]],
    [14.0, [7.6, 11.2], [8.4, 10.6], [11.7, 4.9], [11.2, 1.2], [9.0, -2.8], [0, -2.0]],
    [20.6, [5.3, 17.6], [8.0, 10.8], [12.4, 5.0], [11.6, 1.0], [9.2, -3.6], [0, -2.4]],
    [36.0, [4.6, 16.0], [7.5, 10.7, 1.5], [13.8, 3.8], [12.6, 0.6, 0.6], [9.6, -4.2], [0, -2.7, 0.6]],
  ], (i, k) => (k === 4 ? hullDark : k > 1 ? low : k ? (i % 2 ? hull : lit) : i % 2 ? hull : lit));

  for (let i = 0; i < 3; i++) {
    patch(b, cell(rump, i, 2), [0, 0.3, 1, 0.62], accent, 0.14);
    patch(b, cell(rump, i, 3), [0, 0.24, 1, 1], sea, 0.14);
  }

  // Espalda de las aletas en z = 6.0: sella herméticamente el salto de ancho entre `nose` y `rump`.
  const back: Panel = [v(9.2, 9.2, 6.0), v(19.6, 6.2, 6.0), v(18.4, -1.2, 6.0), v(9.2, -1.2, 6.0)];
  b.both(...back, coal);
  for (let i = 0; i < 4; i++) {
    b.beam(between(back[0], back[3], (i + 0.5) / 4), between(back[1], back[2], (i + 0.5) / 4), 0.72, 0.55, hull, hullDeep);
  }
  b.lamp(19.2, 5.2, 5.4, 0.6, 0.6, 1.2, 0xffb03a);

  // 4. Torre superior con admisión dorsal 3D hueca y cresta baja sobre el reactor elevado.
  const tower = body(b, [
    [20.3, [0, 24.4], [2.2, 24.2], [5.3, 17.6]],
    [36.0, [0, 19.8], [3.5, 19.7], [4.6, 16.0]],
  ], (_, k) => (k ? hull : lit));
  b.both(v(0, 24.4, 20.3), v(2.2, 24.2, 20.3), v(5.3, 17.6, 20.3), v(0, 17.6, 20.3), 0x101218);
  for (let i = 0; i < 4; i++) b.boxes(0, 23.1 - i * 1.5, 20.05, 4.2 + i * 1.25, 0.62, 0.55, i % 2 ? hull : lit);
  b.boxes(0, 20.8, 19.95, 0.34, 6.0, 0.6, accent);
  b.beam(v(0, 24.4, 20.15), v(2.3, 24.2, 20.15), 0.42, 0.42, hullLight);
  seam(b, cell(tower, 0, 0), [0.1, 0.14, 0.92, 0.84], 0.3, hullDeep);
  mark(b, '81', [rump[2][0], rump[3][0], rump[3][1], rump[2][1]], [0.5, 0.46], v(0, 0, -1), 1.2, hullLight);
  mark(b, '81', cell(rump, 2, 1), [0.5, 0.52], v(0, 0, -1), 1.3, hullLight);
  b.lamp(0, 19.7, 36.2, 4.6, 0.6, 0.45, 0xff3a2a, false);

  // 5. «Orejas de zorro»: dos derivas inclinadas hacia fuera naciendo de los hombros de `rump`.
  const ear: Panel = [
    v(8.2, 10.6, 20.6),
    v(7.8, 10.4, 35.8),
    v(15.2, 21.8, 39.2),
    v(14.6, 21.4, 31.6),
  ];
  slab(b, ear, v(-0.95, 0.2, 0), [hull, hullDeep, accent]);
  patch(b, ear, [0.24, 0.64, 0.88, 0.84], hullLight, 0.16);
  patch(b, ear, [0.2, 0.18, 0.82, 0.34], accent, 0.16);
  b.lamp(14.8, 21.5, 39.2, 0.65, 0.6, 0.7, 0xff3a2a);

  // Estabilizadores traseros bajos acompañando el perfil triangular de la popa.
  const rearFin: Panel = [
    v(12.2, 3.6, 22.0),
    v(13.4, 3.4, 35.6),
    v(19.0, 2.2, 37.8),
    v(18.6, 2.2, 30.8),
  ];
  slab(b, rearFin, v(0, -0.68, 0), [hullDeep, low, accent]);
  patch(b, rearFin, [0.35, 0.14, 0.86, 0.38], accent, 0.14);

  // 6. Popa triangular negra con marco metálico, difusor central entre reactores y 3 toberas.
  b.both(v(0, 19.7, 36.2), v(3.5, 19.6, 36.2), v(7.4, 10.6, 37.6), v(0, 10.0, 37.6), 0x1c1e24);
  b.both(v(0, 10.0, 37.6), v(7.4, 10.6, 37.6), v(13.7, 3.8, 36.2), v(9.6, -4.1, 36.2), 0x1c1e24);
  b.both(v(0, 10.0, 37.6), v(9.6, -4.1, 36.2), v(0, -2.7, 36.6), v(0, -2.7, 36.6), 0x111216);
  frame(b, [v(3.5, 19.6, 36.4), v(7.4, 10.6, 37.8), v(13.7, 3.8, 36.4), v(9.6, -4.1, 36.4), v(0, -2.7, 36.8)], 0.7, metal);
  b.boxes(0, 7.0, 37.8, 3.0, 3.0, 1.0, dark);

  // Difusor Venturi compacto encajado en el vano central bajo y entre los dos reactores inferiores.
  body(b, [
    [26.0, [0, -2.6], [3.2, -3.0], [3.6, -3.6], [3.0, -3.6], [2.6, -3.2], [0, -2.9]],
    [36.4, [0, -0.8], [3.2, -1.2], [3.6, -3.8], [3.0, -3.8], [2.6, -1.6], [0, -1.2]],
    [39.8, [0, 0.2, 0.0], [3.0, -0.2, -0.4], [3.4, -3.4, -1.4], [2.8, -3.4, -1.4], [2.4, -0.6, -0.4], [0, -0.2, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0d1016));
  for (const x of [0, 1.4]) {
    slab(
      b,
      [v(x, -3.4, 27.5), v(x, -3.2, 38.6), v(x, x === 0 ? -0.2 : -0.4, 39.4), v(x, -2.9, 27.5)],
      v(-0.24, 0, 0),
      [x === 0 ? metal : metalDark, 0x14171f, accent],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const ZORRO: ShipDesign = { nozzles: NOZZLES, paint: CANID_PAINT, build };