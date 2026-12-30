import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, machinery, slab } from './forms';
import type { Panel } from './parts';
import { between, drumNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos reactores de tambor en la popa (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -5.2, y: 1.6, z: 41.6, radius: 3.6 },
  { x: 5.2, y: 1.6, z: 41.6, radius: 3.6 },
];

/** Azul añil con las aletas y las franjas amarillas (paleta original). */
const PAINT: Paint = { hull: 0x4552b4, hullDeep: 0x2a3070, hullLight: 0xf0f2f8, accent: 0xffe20e };

/**
 * Tejón Mk.II: evolución estética que abandona la silueta de sedán de tres volúmenes y el alerón
 * desproporcionado por un prototipo aerodinámico fastback. Afila el morro en cuña con splitter
 * inferior, tiende la cabina en una cúpula continua que cae suavemente hasta la popa con cresta
 * dorsal, estiliza las aletas amarillas en pontones barridos con winglets y remata la zaga con
 * dos derivas cantadas sosteniendo un alerón proporcionado sobre un difusor ventral.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.18), low = shade(hullDeep, 0.74), amber = shade(accent, 0.82), coal = 0x15171e;

  // 1. Morro afilado en cuña (más bajo y estrecho en punta que el capó original).
  const nose = body(b, [
    [-52.5, [0, 0.4], [2.8, 0.3], [4.2, -0.2], [3.8, -1.2], [0, -1.3]],
    [-45.0, [0, 2.8], [4.4, 2.7], [7.8, 0.6], [7.4, -2.0], [0, -2.1]],
    [-34.0, [0, 5.4], [7.2, 5.2], [11.2, 3.0], [11.0, -3.4], [0, -3.5]],
    [-24.0, [0, 7.6], [9.4, 7.4], [13.8, 5.4], [13.8, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? hullDeep
        : k === 1 ? (i ? hull : hullDeep)
          : i ? lit : hull
  ), coal);

  // Franjas amarillas clásicas sobre el morro, juntas, dorsal '72' y faros LED rasgados.
  for (const [w0, w1] of [[0, 0.2], [0.34, 0.42], [0.6, 0.68]] as const) {
    for (const i of [0, 1, 2]) patch(b, cell(nose, i, 0), [0, w0, 1, w1], accent, 0.16);
  }
  seam(b, cell(nose, 1, 1), [0.1, 0.16, 0.9, 0.84], 0.28, hullDeep);
  seam(b, cell(nose, 2, 1), [0.1, 0.14, 0.9, 0.84], 0.28, hullDeep);
  mark(b, '72', cell(nose, 2, 2), [0.54, 0.48], v(0, 0, -1), 0.95, hullLight);

  // Toma frontal hundida con lamas horizontales y splitter inferior oscuro con canto amarillo.
  for (const [y, w] of [[-0.75, 6.8], [-0.25, 6.4]] as const) {
    b.boxes(0, y, -52.55, w, 0.2, 0.4, y === -0.25 ? accent : metalDark);
  }
  slab(
    b,
    [v(0, -1.35, -53.2), v(4.4, -1.35, -52.0), v(8.2, -2.1, -44.2), v(0, -2.1, -44.2)],
    v(0, -0.42, 0),
    [coal, dark, accent],
  );
  b.lamp(3.9, -0.35, -51.4, 1.3, 0.38, 1.4, 0xfff0c0);
  b.lamp(6.8, 0.1, -46.2, 0.9, 0.35, 1.8, accent);

  // 2. Cabina acristalada tendida y continua con mayor volumen vertical.
  glazing(b, [
    [-24.0, [0, 7.8], [5.8, 7.65], [9.2, 7.4]],
    [-15.0, [0, 13.4], [5.2, 13.0], [9.6, 8.2]],
    [-4.0, [0, 15.0], [5.4, 14.6], [10.0, 8.6]],
    [4.0, [0, 14.6], [5.2, 14.2], [9.4, 8.8]],
  ], { tint: 0x2476b8, frame: 0x1a1d32, posts: [1, 2] });
  b.beam(v(0, 7.9, -23.9), v(0, 13.45, -15.0), 0.52, 0.42, 0x1a1d32, 0x1a1d32, false);

  // 3. Lomo fastback continuo hasta la popa con rejilla de motor y cresta dorsal deportiva.
  const roof = body(b, [
    [4.0, [0, 14.6], [5.2, 14.2], [9.4, 8.8]],
    [16.0, [0, 12.2], [5.8, 11.8], [10.0, 8.0]],
    [28.0, [0, 9.4], [6.8, 9.1], [10.2, 7.2]],
    [39.8, [0, 6.8], [7.8, 6.6], [9.6, 6.0]],
  ], (i, k) => (k ? (i === 1 ? hull : hullDeep) : i === 1 ? hull : lit));

  mark(b, '72', cell(roof, 0, 0), [0.46, 0], v(-1, 0, 0), 1.55, hullLight, [1]);
  slats(b, cell(roof, 1, 0), [0.1, 0.08, 0.9, 0.78], 6, false, hullDeep);
  patch(b, cell(roof, 0, 1), [0.18, 0, 0.4, 1], hullLight, 0.16);
  patch(b, cell(roof, 1, 1), [0.3, 0, 0.58, 1], hullLight, 0.16);
  for (const [w0, w1] of [[0, 0.18], [0.34, 0.46], [0.64, 0.76]] as const) {
    patch(b, cell(roof, 2, 0), [0.14, w0, 0.96, w1], accent, 0.16);
  }
  seam(b, cell(roof, 0, 0), [0.06, 0.1, 0.94, 0.88], 0.28, hullDeep);

  // Cresta dorsal estilizada sobre la caída del fastback.
  body(b, [
    [6.0, [0, 14.4], [0.24, 14.3], [0.7, 13.9], [0, 13.8]],
    [20.0, [0, 14.6], [0.22, 14.4], [0.65, 11.0], [0, 10.8]],
    [32.0, [0, 11.8], [0.2, 11.6], [0.55, 8.5], [0, 8.3]],
    [39.8, [0, 8.4], [0.18, 8.2], [0.45, 6.7], [0, 6.6]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hull : hullDeep), undefined, coal);

  // 4. Pontones/aletas laterales amarillas en flecha (alineados con `nose`, `glazing` y `roof`).
  const wing = body(b, [
    [-24.0, [9.4, 7.4], [13.8, 5.4], [14.0, 5.0], [13.8, -4.0], [0, -4.0]],
    [-15.0, [9.6, 8.2], [19.4, 6.2], [25.6, 1.4], [17.6, -4.0], [0, -4.0]],
    [-4.0, [10.0, 8.6], [20.6, 6.4], [27.8, 1.2], [18.4, -4.0], [0, -4.0]],
    [4.0, [9.4, 8.8], [20.4, 6.2], [27.6, 1.2], [18.2, -4.0], [0, -4.0]],
    [16.0, [10.0, 8.0], [17.6, 5.8], [21.6, 1.4], [16.8, -4.0], [0, -4.0]],
    [28.0, [10.2, 7.2], [14.2, 5.6], [16.6, 1.6], [14.4, -3.6], [0, -3.6]],
    [39.8, [9.6, 6.0], [10.6, 5.6], [12.4, 1.2], [11.6, -2.8], [0, -2.8]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i === 0 ? (k === 2 ? 0x111319 : k ? amber : accent)
        : i < 3 ? (k === 2 ? hullDeep : k ? amber : accent)
          : i === 3 ? (k === 2 ? hullDeep : k ? hull : lit)
            : k === 0 ? hull
              : k === 1 ? (i === 4 ? lit : hull)
                : hullDeep
  ), undefined, 0x1c1f28);

  // Lamas metálicas 3D en la boca de admisión delantera de los pontones amarillos.
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.65) / 4.3, p = cell(wing, 0, 2);
    b.beam(between(p[0], p[3], t), between(p[1], p[2], t), 0.48, 0.62, metalDark, metal);
  }
  // Gráficos deportivos sobre las aletas amarillas y los hombros traseros.
  for (const [w0, w1] of [[0.48, 0.62], [0.76, 0.9]] as const) {
    patch(b, cell(wing, 1, 1), [0.18 + w0 * 0.2, w0, 0.98, w1], hullDeep, 0.16);
    patch(b, cell(wing, 2, 1), [0.02, w0, 0.96, w1], hullDeep, 0.16);
  }
  seam(b, cell(wing, 1, 0), [0.08, 0.14, 0.92, 0.88], 0.3, amber);
  seam(b, cell(wing, 2, 0), [0.08, 0.14, 0.92, 0.88], 0.3, amber);
  patch(b, cell(wing, 3, 1), [0.22, 0, 0.54, 1], hullLight, 0.16);
  patch(b, cell(wing, 4, 1), [0.14, 0, 0.48, 1], hullLight, 0.16);
  patch(b, cell(wing, 5, 1), [0.16, 0.04, 0.46, 0.96], hullLight, 0.16);
  seam(b, cell(wing, 5, 1), [0.54, 0.12, 0.92, 0.86], 0.28, hullDeep);

  // Pequeños winglets inclinados en las puntas de las alas amarillas para afilar la planta.
  const winglet: Panel = [
    v(25.4, 1.4, -14.2),
    v(27.6, 1.2, 4.4),
    v(29.0, 5.4, 7.6),
    v(27.8, 5.0, -4.6),
  ];
  slab(b, winglet, v(-0.72, 0.16, 0), [hull, hullDeep, accent]);
  patch(b, winglet, [0.18, 0.56, 0.88, 0.84], accent, 0.14);
  b.lamp(28.4, 5.2, 6.8, 0.55, 0.5, 1.2, 0xff3a2a);

  // 5. Derivas traseras cantadas (más bajas y dinámicas) + alerón barrido proporcionado.
  const deriva: Panel = [
    v(9.8, 6.8, 23.0),
    v(9.6, 5.8, 39.4),
    v(13.6, 23.2, 41.4),
    v(13.0, 23.0, 34.0),
  ];
  slab(b, deriva, v(-0.85, 0.18, 0), [hull, hullDeep, accent]);
  patch(b, deriva, [0.18, 0.68, 0.86, 0.86], hullLight, 0.16);
  mark(b, '72', deriva, [0.54, 0.42], v(0, 0, -1), 1.05, hullLight);
  b.lamp(13.3, 23.0, 41.5, 0.6, 0.6, 0.5, 0xff3a2a);

  const rearWing: Panel = [
    v(0, 22.7, 34.4),
    v(0, 22.7, 40.8),
    v(13.4, 22.3, 41.2),
    v(12.8, 22.3, 34.8),
  ];
  slab(b, rearWing, v(0, -0.75, 0), [hull, hullDeep, hullLight]);
  for (const [w0, w1] of [[0, 0.16], [0.34, 0.46], [0.64, 0.78]] as const) {
    patch(b, rearWing, [0, w0, 1, w1], accent, 0.15);
  }
  b.lamp(0, 22.35, 41.0, 8.6, 0.48, 0.45, 0xff3a2a, false);

  // 6. Cierre trasero sellado, difusor ventral con cinco aletas y las dos toberas de tambor.
  b.both(v(0, 6.8, 39.8), v(7.8, 6.6, 39.8), v(9.6, 6.0, 39.8), v(0, 6.0, 39.8), 0x1c1f28);
  b.boxes(0, 5.6, 39.9, 16.4, 0.65, 0.8, hullLight);
  b.boxes(0, 1.8, 40.0, 0.85, 6.4, 0.7, metalDark);
  machinery(b, [v(9.6, -2.4, 39.9), v(11.4, -2.4, 39.9), v(11.6, 1.2, 39.9), v(9.6, 4.4, 39.9)], 1, 3);

  // Difusor ventral bajo los dos reactores con cinco aletas verticales.
  body(b, [
    [27.0, [0, -3.5], [10.4, -3.5], [11.0, -4.0], [10.2, -4.0], [9.6, -3.7], [0, -3.7]],
    [35.0, [0, -2.8], [10.2, -2.8], [10.8, -3.6], [10.0, -3.6], [9.4, -3.1], [0, -3.1]],
    [40.6, [0, -2.1], [9.8, -2.2], [10.4, -3.1], [9.6, -3.1], [9.0, -2.5], [0, -2.4]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0e1017));
  slab(
    b,
    [v(0.22, -3.9, 28.0), v(0.22, -3.2, 40.4), v(0.22, -2.4, 40.4), v(0.22, -3.6, 28.0)],
    v(-0.44, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const x of [3.4, 6.8]) {
    slab(
      b,
      [v(x, -3.9, 28.0), v(x, -3.2, 40.4), v(x, -2.45, 40.4), v(x, -3.6, 28.0)],
      v(-0.34, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const TEJON: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };