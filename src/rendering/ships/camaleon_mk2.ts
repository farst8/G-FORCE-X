import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { blotches, slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, frame, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos reactores centrales principales escoltados por dos toberas auxiliares exteriores. */
const NOZZLES: readonly Nozzle[] = [
  { x: -5.4, y: 2.2, z: 41.4, radius: 3.6 },
  { x: 5.4, y: 2.2, z: 41.4, radius: 3.6 },
  { x: -13.2, y: 0.9, z: 40.6, radius: 2.0 },
  { x: 13.2, y: 0.9, z: 40.6, radius: 2.0 },
];

/** Camuflaje de selva, con la espina y las aletas en verde botella (esquema original). */
const PAINT: Paint = { hull: 0x73801a, hullDeep: 0x3a450e, hullLight: 0xe9e6d6, accent: 0x124a30 };

/**
 * Camaleón Mk.II: mantiene el caparazón ancho y bajo de camuflaje selvático partido por la espina
 * verde botella; añade dos entradas de aire frontales con profundidad, aletillas anfibias en los
 * costados, cabina estilizada con cresta dorsal, aletas en V, alerón trasero levantado y una popa
 * completamente rematada con cuatro reactores de tambor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.1);
  const leaf = [shade(hull, 1.56), shade(hullDeep, 0.92), shade(hull, 0.72)] as const;
  const moss = shade(accent, 0.74);

  // 1. Caparazón ancho y bajo con proa perfilada y popa alineada para un cierre hermético.
  const shell = body(b, [
    [-45.0, [5.1, -2.5], [5.4, -2.6], [5.6, -2.9], [0, -2.9]],
    [-41.0, [5.2, -1.0], [9.4, -2.0], [14.6, -2.9], [0, -3.0]],
    [-29.2, [5.3, 5.6], [12.4, 3.2], [18.0, -2.9], [0, -3.0]],
    [-17.2, [6.4, 9.2], [16.0, 5.2], [21.8, -2.9], [0, -3.0]],
    [-10.8, [6.5, 9.6], [17.4, 5.7], [23.0, -2.9], [0, -3.0]],
    [2.0, [6.5, 9.7], [18.2, 5.9], [23.2, -2.9], [0, -3.0]],
    [15.4, [6.6, 9.8], [19.0, 6.0], [23.2, -2.9], [0, -3.0]],
    [27.8, [8.1, 8.0], [19.2, 5.6], [22.8, -2.9], [0, -3.0]],
    [38.4, [9.3, 6.4], [18.0, 3.8], [16.2, -2.8], [0, -2.9]],
  ], (i, k) => (
    k === 2 ? hullDark
      : k === 1 ? (i % 2 ? shade(hull, 0.86) : hull)
        : i % 2 ? hull : lit
  ), undefined, 0x24262c);

  // Camuflaje selvático en placas superiores y costados.
  for (let i = 1; i < 8; i++) {
    blotches(b, cell(shell, i, 0), i === 1 || i > 2 ? 3 : 2, 11 + i, 3, leaf);
    blotches(b, cell(shell, i, 1), i === 4 ? 2 : 3, 37 + i, 2.8, leaf);
  }

  // Remate frontal: cierre del morro bajo la rejilla y labio inferior limpio por debajo del suelo del casco.
  b.both(v(0, -2.4, -45.1), v(5.4, -2.4, -45.1), v(5.6, -2.9, -45.0), v(0, -2.9, -45.0), moss);
  slab(
    b,
    [
      v(0, -3.02, -45.7),
      v(6.2, -3.02, -45.5),
      v(14.6, -3.02, -41.0),
      v(13.2, -3.02, -39.6),
      v(0, -3.02, -42.8),
    ],
    v(0, -0.45, 0),
    [moss, dark, accent],
  );

  // Par de entradas de aire frontales integradas y bien asentadas en los hombros delanteros.
  body(b, [
    [-35.0, [7.4, 3.8], [12.4, 2.0], [13.4, -1.2], [7.4, 0.2], [7.4, 3.8]],
    [-25.5, [7.4, 7.2], [13.8, 4.8], [16.2, 0.2], [7.8, 3.4], [7.4, 7.2]],
    [-16.5, [7.8, 8.2], [14.8, 5.2], [17.0, 2.2], [9.2, 5.6], [7.8, 8.2]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? moss : hullDeep), undefined, moss);
  // Conducto interior hueco metido hacia dentro y rejilla negra en 3D.
  body(b, [
    [-35.0, [7.4, 3.8], [12.4, 2.0], [13.4, -1.2], [7.4, 0.2], [7.4, 3.8]],
    [-34.4, [7.9, 3.3], [12.0, 1.8], [12.8, -0.7], [7.9, 0.6], [7.9, 3.3]],
    [-30.4, [8.2, 3.1], [11.6, 1.7], [12.3, -0.4], [8.2, 0.9], [8.2, 3.1]],
  ], (i) => (i === 0 ? metalDark : 0x101318), undefined, 0x080a0d);
  for (const [y, x0, x1] of [[0.2, 8.2, 12.6], [1.05, 8.1, 12.3], [1.9, 8.0, 11.7]] as const) {
    b.boxes((x0 + x1) * 0.5, y, -33.2, x1 - x0, 0.24, 1.3, dark);
  }
  b.boxes(10.2, 1.1, -33.2, 0.26, 2.5, 1.25, 0x161920);

  // Aletillas anfibias laterales con las raíces empotradas dentro del costado inclinado del casco.
  const finFront: Panel = [
    v(17.5, -0.9, -20.5),
    v(25.0, -1.9, -10.8),
    v(24.8, -2.0, -3.2),
    v(21.0, -1.0, -1.5),
  ];
  slab(b, finFront, v(0, -0.65, 0), [accent, moss, hullLight]);
  patch(b, finFront, [0.42, 0.16, 0.88, 0.32], hullLight, 0.14);
  patch(b, finFront, [0.46, 0.56, 0.84, 0.72], dark, 0.14);

  const finMid: Panel = [
    v(21.0, -0.9, 2.5),
    v(25.0, -1.8, 10.6),
    v(24.8, -1.9, 17.6),
    v(21.0, -1.0, 18.8),
  ];
  slab(b, finMid, v(0, -0.6, 0), [accent, moss, hullLight]);
  patch(b, finMid, [0.44, 0.2, 0.86, 0.38], hullLight, 0.14);

  // Respiraderos laterales oscuros y doble faro táctico en los hombros delanteros.
  for (let i = 0; i < 4; i++) {
    patch(b, cell(shell, 4, 1), [0.16 + i * 0.18, 0.34, 0.25 + i * 0.18, 0.72], dark, 0.18);
  }
  seam(b, cell(shell, 5, 1), [0.12, 0.16, 0.88, 0.84], 0.28, hullDeep);
  mark(b, '95', cell(shell, 5, 1), [0.5, 0.54], v(0, 0, -1), 1.35, hullLight);
  b.lamp(13.6, -0.3, -35.2, 1.3, 0.6, 1.8, 0xffe6a0);
  b.lamp(16.6, -1.1, -31.8, 1.0, 0.5, 1.4, 0xffc060);

  // 2. Espina central: rampa de rejilla del morro, cabina más estilizada y tapa trasera del motor.
  b.both(v(0, -2.4, -45.1), v(5.1, -2.4, -45.1), v(5.3, 5.7, -29.2), v(0, 5.8, -29.2), accent);
  const grate: Panel = [v(0, -2.4, -45.1), v(0, 5.8, -29.2), v(5.3, 5.7, -29.2), v(5.1, -2.4, -45.1)];
  slats(b, grate, [0.06, 0, 0.92, 0.68], 7, false, dark);
  frame(b, [v(5.1, -2.4, -45.1), v(5.3, 5.7, -29.2)], 0.42, moss);
  b.beam(v(0, -2.3, -45.1), v(0, 5.8, -29.2), 0.38, 0.38, moss, accent, false);

  glazing(b, [
    [-29.2, [0, 5.9], [5.1, 5.9], [5.4, 5.5]],
    [-17.2, [0, 11.9], [3.9, 11.7], [6.5, 9.3]],
    [-3.0, [0, 12.3], [3.9, 12.1], [6.6, 9.7]],
    [11.4, [0, 12.6], [3.9, 12.4], [6.6, 9.8]],
    [15.4, [0, 10.1], [6.4, 10.0], [6.7, 9.8]],
  ], { tint: 0x2a7cc0, frame: 0x16261c, posts: [1, 2, 3] });

  const deck = body(b, [
    [15.4, [0, 10.0], [6.5, 9.9], [6.7, 9.7]],
    [27.8, [0, 9.8], [6.9, 9.7], [8.2, 8.0]],
    [38.4, [0, 9.6], [7.4, 9.5], [9.3, 6.4]],
  ], (i, k) => (k ? moss : i ? accent : shade(accent, 1.16)), undefined, 0x24262c);
  slats(b, cell(deck, 1, 0), [0.1, 0, 0.92, 0.7], 6, false, moss);
  seam(b, cell(deck, 0, 0), [0.12, 0.14, 0.9, 0.86], 0.3, moss);
  mark(b, '95', cell(deck, 0, 0), [0.5, 0], v(-1, 0, 0), 1.0, hullLight, [1]);
  b.boxes(0, 8.4, 38.6, 13.8, 0.85, 0.6, hullLight);

  // Cresta dorsal baja en verde botella prolongada hasta el remate final de la cola de pato.
  body(b, [
    [22.0, [0, 9.8], [0.24, 9.75], [0.7, 9.6], [0, 9.5]],
    [29.8, [0, 12.0], [0.22, 11.8], [0.65, 9.5], [0, 9.4]],
    [35.8, [0, 12.4], [0.2, 12.2], [0.58, 10.2], [0, 10.0]],
    [38.8, [0, 13.1], [0.18, 12.9], [0.52, 11.9], [0, 11.8]],
  ], (_, k) => (k === 0 ? hullLight : k === 1 ? accent : moss), undefined, dark);

  // 3. Aletas abiertas en V más barridas hacia atrás y hacia fuera, con banda crema y dorsal.
  const fin: Panel = [
    v(12.0, 8.0, 11.5),
    v(12.2, 5.8, 36.4),
    v(18.6, 15.9, 30.8),
    v(18.4, 16.4, 18.2),
  ];
  slab(b, fin, v(-0.78, 0.22, 0), [accent, moss, hullLight]);
  patch(b, fin, [0.12, 0.78, 0.88, 0.9], hullLight, 0.18);
  mark(b, '95', fin, [0.42, 0.48], v(0, 0, -1), 1.3, hullLight);
  b.lamp(18.3, 16.5, 19.6, 0.6, 0.5, 1.5, 0xff3a2a);

  // Alerón integrado estilo cola de pato: recogido a ras de la tapa trasera y la popa, sin sobresalir.
  const ducktail = body(b, [
    [31.0, [0, 9.7], [7.0, 9.6], [8.5, 7.6], [6.8, 7.6], [0, 7.6]],
    [35.8, [0, 10.5], [7.2, 10.3], [9.0, 7.0], [7.8, 6.8], [0, 6.8]],
    [38.8, [0, 12.1], [7.4, 11.8], [9.2, 7.2], [8.8, 6.5], [0, 9.4]],
  ], (i, k) => (k === 0 ? (i ? shade(accent, 1.14) : accent) : k === 1 ? moss : 0x1b1d23), undefined, 0x1b1d23);
  patch(b, cell(ducktail, 1, 0), [0.68, 0.04, 0.98, 0.96], hullLight, 0.14);
  b.lamp(0, 10.7, 38.9, 6.2, 0.55, 0.45, 0xff3a2a);

  // Estabilizadores laterales de popa ligeramente levantados acompañando el remate trasero.
  const stab: Panel = [
    v(19.0, 3.8, 28.0),
    v(24.2, 5.8, 36.2),
    v(23.8, 6.2, 39.8),
    v(16.0, 4.0, 38.2),
  ];
  slab(b, stab, v(0, -0.75, 0), [accent, moss, hullLight]);
  patch(b, stab, [0.55, 0.14, 0.86, 0.86], hullLight, 0.16);

  // 4. Remate trasero sellado del cuerpo: collar perimetral, placa negra, difusor inferior y 4 reactores.
  body(b, [
    [38.4, [0, 9.6], [7.4, 9.5], [9.3, 6.4], [18.0, 3.8], [16.2, -2.8], [0, -2.9]],
    [39.2, [0, 9.1], [7.0, 9.0], [9.0, 6.2], [17.4, 3.5], [15.6, -2.6], [0, -2.7]],
  ], (_, k) => (k < 2 ? moss : k === 2 ? hullDeep : 0x24262c), undefined, 0x1b1d23);
  for (let i = 0; i < 3; i++) {
    b.boxes(10.0, 4.2 + i * 0.75, 39.4, 3.4 - i * 0.5, 0.45, 0.6, i % 2 ? metal : metalDark);
  }
  b.boxes(0, 2.0, 39.4, 0.8, 8.2, 0.7, dark);
  // Pequeño difusor inferior central bajo las toberas para rematar el vientre.
  b.boxes(0, -2.9, 38.4, 24.0, 0.7, 2.4, 0x1b1d23);
  for (const x of [0, 5.4, 10.6]) b.boxes(x, -3.0, 38.8, 0.5, 0.9, 2.2, metalDark);
  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CAMALEON: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
