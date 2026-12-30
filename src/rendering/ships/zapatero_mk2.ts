import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos reactores de tambor en la popa del casco elevado (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -4.7, y: 11, z: 29, radius: 3.6 },
  { x: 4.7, y: 11, z: 29, radius: 3.6 },
];

/** Azul celeste con bandas blancas y el marco de la cabina amarillo (paleta original). */
const PAINT: Paint = { hull: 0x188ed6, hullDeep: 0x0c5584, hullLight: 0xeef2f6, accent: 0xf6ea12 };

/**
 * Zapatero Mk.II: evolución estética en hidroala trimarán de competición. Sustituye los esquís
 * planos y el casco alto en voladizo por dos flotadores esculpidos con derivas traseras, unidos
 * al fuselaje central mediante un doble par de alas-hidroala en flecha (delanteras y traseras).
 * Afila el fuselaje y la cabina manteniendo el característico cuello amarillo, integra la toma
 * dorsal en el lomo y añade un difusor ventral bajo los dos reactores de tambor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.16), low = shade(hullDeep, 0.74), gold = shade(accent, 0.86);

  // 1. Flotadores laterales esculpidos tipo hidroala (más finos, afilados y equilibrados).
  const float = body(b, [
    [-54.6, [17.6, -1.6], [18.4, -1.6], [19.0, -2.0], [18.6, -2.4], [17.4, -2.4], [17.6, -1.6]],
    [-42.4, [16.6, -1.8], [18.2, 0.2], [22.6, 0.2], [25.6, -2.4], [16.6, -2.4], [16.6, -1.8]],
    [-16.0, [15.8, -1.8], [18.2, 1.4], [24.0, 1.4], [27.4, -2.4], [15.8, -2.4], [15.8, -1.8]],
    [10.0, [15.4, -1.8], [18.0, 2.0], [25.2, 2.0], [28.8, -2.4], [15.4, -2.4], [15.4, -1.8]],
    [26.5, [15.6, -1.8], [18.2, 1.8], [25.0, 1.8], [28.2, -2.4], [15.6, -2.4], [15.6, -1.8]],
    [31.5, [16.8, -1.4], [18.6, 0.6], [23.2, 0.6], [25.0, -2.0], [16.8, -2.0], [16.8, -1.4]],
  ], (i, k) => (
    k > 2 ? hullDark
      : k === 1 ? (i % 2 ? hull : lit)
        : k === 0 ? low : hullDeep
  ), hullDeep, 0x161920);

  // Gráficos deportivos, respiraderos laterales y luces en los flotadores.
  patch(b, cell(float, 1, 1), [0.3, 0.14, 1, 0.86], hullLight, 0.14);
  patch(b, cell(float, 2, 1), [0, 0.14, 0.94, 0.86], hullLight, 0.14);
  patch(b, cell(float, 3, 1), [0.06, 0.14, 0.82, 0.42], accent, 0.14);
  mark(b, '38', cell(float, 2, 1), [0.5, 0.5], v(0, 0, -1), 1.35, hullDeep);
  for (let i = 0; i < 4; i++) {
    for (const seg of [2, 3]) patch(b, cell(float, seg, 2), [0.08 + i * 0.22, 0.1, 0.18 + i * 0.22, 0.9], dark, 0.16);
  }
  b.lamp(19.8, -0.7, -48.4, 1.1, 0.45, 1.6, 0xffe6a0);
  b.lamp(20.4, 0.0, 31.6, 2.2, 0.55, 0.4, 0xff3a2a);

  // Derivas traseras cantadas naciendo limpiamente del lomo de cada flotador.
  const floatFin: Panel = [
    v(24.4, 1.4, 14.0),
    v(24.2, 1.2, 27.5),
    v(28.5, 10.4, 31.2),
    v(28.1, 10.2, 23.8),
  ];
  slab(b, floatFin, v(-0.85, 0.15, 0), [hull, hullDeep, accent]);
  patch(b, floatFin, [0.22, 0.62, 0.86, 0.84], hullLight, 0.16);
  patch(b, floatFin, [0.16, 0.18, 0.78, 0.34], accent, 0.16);
  b.lamp(28.3, 10.2, 31.3, 0.65, 0.6, 0.6, 0xff3a2a);

  // 2. Fuselaje central elevado, estilizado y continuo con el característico cuello amarillo en proa.
  const rows = body(b, [
    [-43.0, [0, 7.6], [1.8, 7.5], [2.4, 7.0], [2.2, 5.6], [0, 5.5]],
    [-31.0, [0, 9.8], [4.0, 9.6], [5.8, 8.6], [5.4, 4.6], [0, 4.5]],
    [-20.0, [0, 12.6], [6.2, 12.4], [9.4, 10.6], [8.6, 4.4], [0, 4.3]],
    [-8.0, [0, 16.0], [7.2, 15.6], [11.2, 12.8], [10.4, 4.6], [0, 4.5]],
    [4.0, [0, 18.2], [6.6, 17.8], [12.4, 13.4], [11.4, 5.0], [0, 4.9]],
    [16.0, [0, 17.6], [6.8, 17.2], [12.2, 12.8], [11.0, 5.6], [0, 5.5]],
    [26.8, [0, 16.2], [6.6, 15.9], [10.6, 11.2], [9.6, 6.4], [0, 6.3]],
  ], (i, k) => (
    k === 3 ? hullDark
      : i < 3 ? (k === 0 ? accent : k === 1 ? gold : i % 2 ? hull : lit)
        : k === 0 ? (i % 2 ? lit : hull)
          : k === 1 ? (i % 2 ? hull : lit)
            : i % 2 ? hullDeep : hull
  ), 0x15161a, 0x1e2028);

  // Toma frontal hundida en el morro elevado con lamas y faros integrados.
  for (let i = 0; i < 3; i++) {
    b.boxes(0, 7.1 - i * 0.65, -43.05 + i * 0.12, 3.6 + i * 0.3, 0.24, 0.4, i === 1 ? accent : metalDark);
  }
  b.lamp(4.8, 7.4, -33.6, 0.9, 0.45, 1.4, 0xffe6a0);

  // Pinceladas blancas, colmillos, juntas y dorsales '38'.
  patch(b, cell(rows, 0, 2), [0.24, 0.12, 0.94, 0.64], hullLight, 0.16);
  patch(b, cell(rows, 1, 2), [0.76, 0.04, 0.98, 0.96], hullLight, 0.16);
  fang(b, cell(rows, 2, 2), [0.64, 0.98], [0.2, 0.04], 0.42, hullLight);
  patch(b, cell(rows, 4, 2), [0.08, 0.62, 0.92, 0.8], hullLight, 0.16);
  patch(b, cell(rows, 5, 2), [0.16, 0.08, 0.42, 0.92], hullLight, 0.16);
  patch(b, cell(rows, 5, 2), [0.54, 0.08, 0.9, 0.48], hullLight, 0.16);
  mark(b, '38', cell(rows, 3, 2), [0.52, 0.5], v(0, 0, -1), 1.8, hullLight);
  mark(b, '38', cell(rows, 0, 0), [0.56, 0], v(-1, 0, 0), 0.72, hullDeep, [1]);
  seam(b, cell(rows, 3, 1), [0.1, 0.14, 0.9, 0.86], 0.28, hullDeep);
  seam(b, cell(rows, 4, 1), [0.1, 0.14, 0.9, 0.86], 0.28, hullDeep);

  // 3. Doble par de alas-hidroala en flecha empotradas entre el fuselaje elevado y los flotadores.
  const frontStrut: Panel = [
    v(6.2, 5.6, -25.0),
    v(8.6, 5.6, -13.5),
    v(19.6, 0.6, -5.5),
    v(19.6, 0.6, -17.0),
  ];
  slab(b, frontStrut, v(0, -1.1, 0), [hull, hullDeep, accent]);
  patch(b, frontStrut, [0.14, 0.1, 0.86, 0.28], hullLight, 0.14);
  patch(b, frontStrut, [0.14, 0.7, 0.86, 0.88], accent, 0.14);

  const rearStrut: Panel = [
    v(9.8, 6.8, 3.0),
    v(9.8, 6.8, 16.0),
    v(20.0, 1.0, 24.0),
    v(20.0, 1.0, 11.0),
  ];
  slab(b, rearStrut, v(0, -1.2, 0), [hull, hullDeep, hullLight]);
  patch(b, rearStrut, [0.16, 0.12, 0.84, 0.3], hullLight, 0.14);
  b.beam(v(9.6, 5.4, 12.0), v(18.6, 0.8, 18.0), 0.75, 0.75, metalDark, metal);

  // 4. Cabina acristalada tendida y continua apoyada sobre el cuello amarillo.
  glazing(b, [
    [-29.0, [0, 10.5], [2.4, 10.4], [3.8, 10.0]],
    [-19.0, [0, 15.8], [3.4, 15.5], [6.4, 12.6]],
    [-8.0, [0, 18.4], [4.0, 18.0], [7.2, 15.7]],
    [2.5, [0, 18.3], [4.2, 18.0], [6.6, 17.6]],
  ], { tint: 0x26409c, frame: 0x1c1d2a, posts: [1, 2] });

  // 5. Toma dorsal aerodinámica integrada en el lomo (sustituye la góndola cuadrada).
  const pod = body(b, [
    [2.5, [0, 22.8], [3.4, 22.6], [4.6, 18.0], [0, 18.0]],
    [12.0, [0, 24.2], [3.8, 24.0], [5.8, 17.6], [0, 17.6]],
    [22.0, [0, 22.6], [4.2, 22.4], [6.4, 16.6], [0, 16.6]],
    [26.8, [0, 20.6], [4.4, 20.4], [6.2, 15.8], [0, 15.8]],
  ], (i, k) => (k === 0 ? (i ? lit : hull) : k === 1 ? (i % 2 ? hullDeep : hull) : low), 0x101218, 0x161820);

  // Boca frontal 3D de la admisión dorsal con lamas y divisor amarillo.
  b.both(v(0, 22.4, 2.45), v(3.0, 22.2, 2.45), v(4.1, 18.1, 2.45), v(0, 18.1, 2.45), 0x0c0e14);
  for (const y of [19.2, 20.3, 21.4]) b.boxes(0, y, 2.35, 6.2, 0.24, 0.5, y === 20.3 ? accent : metalDark);
  b.boxes(0, 20.25, 2.3, 0.34, 4.2, 0.55, accent);

  // Detalles y ventilación sobre la toma dorsal + piloto trasero.
  slats(b, cell(pod, 1, 0), [0.16, 0.08, 0.84, 0.88], 5, false, hullDeep);
  for (const k of [0, 1]) patch(b, cell(pod, 2, k), [0.18, 0.04, 0.52, 0.96], hullLight, 0.16);
  mark(b, '38', cell(pod, 0, 0), [0.5, 0], v(-1, 0, 0), 0.7, hullLight, [1]);
  b.lamp(0, 18.6, 26.95, 5.4, 0.65, 0.45, 0xff3a2a, false);

  // 6. Difusor ventral compacto bajo el cierre de popa y los dos reactores de tambor.
  body(b, [
    [15.0, [0, 5.5], [7.2, 5.6], [7.6, 4.4], [6.8, 4.4], [6.4, 5.2], [0, 5.1]],
    [22.0, [0, 6.0], [7.2, 6.1], [7.6, 4.6], [6.8, 4.6], [6.4, 5.6], [0, 5.6]],
    [27.4, [0, 6.8], [7.0, 6.8], [7.4, 5.0], [6.6, 5.0], [6.2, 6.3], [0, 6.3]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0e1118));
  for (const x of [0, 3.2]) {
    slab(
      b,
      [v(x, 4.5, 16.0), v(x, 5.1, 27.2), v(x, x === 0 ? 6.3 : 6.2, 27.2), v(x, 5.2, 16.0)],
      v(-0.26, 0, 0),
      [x === 0 ? metal : metalDark, 0x14171f, accent],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const ZAPATERO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };