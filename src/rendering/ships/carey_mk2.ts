import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, slab, stripe } from './forms';
import type { Panel } from './parts';
import { darkNozzle, mark, patch, seam, shade, tongue } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en fila: dos centrales ligeramente mayores y dos exteriores más recogidos. */
const NOZZLES: readonly Nozzle[] = [
  { x: -11.6, y: 0.4, z: 37.6, radius: 2.7 },
  { x: 11.6, y: 0.4, z: 37.6, radius: 2.7 },
  { x: -4.0, y: 0.6, z: 38.2, radius: 2.9 },
  { x: 4.0, y: 0.6, z: 38.2, radius: 2.9 },
];

/** Amarillo dorado con el borde rojo y negro (esquema original). */
const PAINT: Paint = { hull: 0xf5c11a, hullDeep: 0xcf8a10, hullLight: 0xfde27a, accent: 0xdc2a1c };

/**
 * Carey Mk.II: casco bajo en almendra partido en proa en dos puntas largas con toma de aire
 * frontal entre ambos picos, splitter inferior y suelo ventral completamente cerrado; mantiene
 * el perímetro rojo y negro, tomas de aire escalonadas en los hombros, cabina más baja,
 * cresta dorsal sobre el capó trasero, alerón trasero de un único plano más bajo en forma
 * de arco y popa sellada con difusor inferior y cuatro reactores en fila.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.12), coal = 0x181a20;

  // 1. Medio casco: canto de la hendidura, cubierta, quiebro, filete rojo, faldón negro y panza.
  const deck = body(b, [
    [-52.5, [5.0, -2.3], [5.15, -2.3], [5.3, -2.35], [5.5, -2.45], [5.7, -2.65], [6.1, -3.0], [5.0, -3.0], [5.0, -2.3]],
    [-40.0, [5.0, 0.8], [6.5, 0.7], [7.9, 0.4], [9.4, 0.2], [10.6, -0.4], [13.5, -2.9], [5.0, -3.0], [5.0, 0.8]],
    [-25.0, [5.0, 5.7], [7.8, 5.5], [11.2, 4.2], [14.4, 1.0], [15.4, 0.0], [18.4, -2.9], [5.0, -3.0], [5.0, 5.7]],
    [-12.6, [6.2, 8.5], [9.2, 6.2], [14.2, 4.2], [18.6, 1.0], [19.5, 0.0], [22.0, -2.9], [6.0, -3.0], [6.2, 8.5]],
    [-8.6, [6.3, 8.9], [9.8, 8.4], [15.6, 6.3], [19.8, 1.0], [20.7, 0.0], [23.0, -2.9], [6.0, -3.0], [6.3, 8.9]],
    [3.0, [6.4, 9.1], [10.8, 8.1], [17.2, 6.0], [21.6, 1.0], [22.5, 0.0], [25.0, -2.9], [6.0, -3.0], [6.4, 9.1]],
    [13.5, [6.4, 9.0], [11.4, 7.5], [17.8, 5.6], [22.2, 1.0], [23.1, 0.0], [25.6, -2.9], [6.0, -3.0], [6.4, 9.0]],
    [26.0, [6.4, 8.8], [11.3, 6.9], [17.2, 4.9], [20.9, 1.0], [21.8, 0.0], [24.2, -2.9], [6.0, -3.0], [6.4, 8.8]],
    [36.2, [6.4, 5.9, -1], [9.6, 5.7, -1], [16.2, 3.5], [17.8, 1.0], [18.5, 0.0], [20.2, -2.9], [6.0, -3.0], [6.4, 5.9, -1]],
  ], (i, k) => (
    k === 0 ? (i === 3 ? coal : i < 3 ? lit : hull)
      : k === 1 ? (i === 3 ? coal : i % 2 ? hull : lit)
        : k === 2 ? (i % 2 ? hull : hullDeep)
          : k === 3 ? accent
            : k === 6 ? hullDark
              : coal
  ));
  stripe(b, deck, 4, 0.42, 0.56, hull);

  // Cierre frontal limpio en la punta de cada brazo delantero.
  b.both(v(5.0, -2.3, -52.5), v(5.7, -2.65, -52.5), v(6.1, -3.0, -52.5), v(5.0, -3.0, -52.5), coal);

  // 2. Toma de aire frontal profunda entre los dos picos, capó negro inclinado y suelo ventral cerrado.
  const hood = body(b, [
    [-42.5, [0, 0.35], [5.0, 0.15]],
    [-38.5, [0, 1.45], [5.0, 1.2]],
    [-32.5, [0, 3.3], [5.0, 3.0]],
    [-25.0, [0, 5.9], [5.0, 5.6]],
  ], (i) => (i > 1 ? 0x22252e : coal));
  slats(b, cell(hood, 1, 0), [0.1, 0.08, 0.86, 0.92], 4, false, dark);
  for (const x of [1.5, 3.4]) b.beam(v(x, 1.45, -38.2), v(x, 5.65, -25.6), 0.38, 0.38, metalDark);

  // Boca biselada y túnel interior oscuro metido hacia dentro entre las paredes de los picos (x = ±5.0).
  body(b, [
    [-42.5, [0, 0.35], [5.0, 0.15], [5.0, -3.0], [0, -3.0]],
    [-41.9, [0, -0.05], [4.5, -0.2], [4.5, -2.6], [0, -2.6]],
    [-37.2, [0, -0.35], [4.2, -0.45], [4.2, -2.4], [0, -2.4]],
  ], (i, k) => (i === 0 ? (k === 1 ? coal : metalDark) : 0x0d1016), undefined, 0x06070a);
  b.beam(v(0, 0.32, -42.55), v(5.0, 0.12, -42.55), 0.28, 0.32, accent);

  // Rejilla negra en 3D incrustada dentro de la toma frontal.
  for (const y of [-1.95, -1.35, -0.75]) {
    b.boxes(0, y, -41.2, 8.8, 0.2, 1.35, dark);
  }
  b.boxes(0, -1.35, -41.25, 0.3, 2.35, 1.45, metalDark);
  b.boxes(2.4, -1.35, -41.2, 0.22, 2.25, 1.3, 0x161920);

  // Suelo central continuo por debajo de todo el casco (desde la toma frontal hasta la popa).
  b.both(v(0, -3.0, -42.5), v(5.0, -3.0, -42.5), v(5.0, -3.0, -40.0), v(0, -3.0, -40.0), hullDark);
  for (let i = 1; i < deck.length - 1; i++) {
    const p0 = deck[i][6], p1 = deck[i + 1][6];
    b.both(v(0, -3.0, p0.z), v(p0.x, -3.0, p0.z), v(p1.x, -3.0, p1.z), v(0, -3.0, p1.z), hullDark);
  }

  // Splitter delantero delgado alojado por debajo del nivel del suelo (y = -3.05).
  slab(
    b,
    [
      v(0, -3.05, -45.2),
      v(5.2, -3.05, -43.4),
      v(5.2, -3.05, -39.4),
      v(0, -3.05, -39.4),
    ],
    v(0, -0.35, 0),
    [coal, dark, accent],
  );

  // 3. Cabina central ligeramente más baja y estilizada sobre el casco.
  glazing(b, [
    [-25.0, [0, 6.0], [4.6, 5.8], [5.0, 5.5]],
    [-14.6, [0, 11.4], [4.6, 11.1], [6.0, 8.0]],
    [-2.0, [0, 11.7], [4.8, 11.4], [6.4, 9.0]],
    [11.0, [0, 11.6], [4.8, 11.3], [6.4, 9.0]],
    [15.6, [0, 9.4], [6.0, 9.2], [6.4, 9.0]],
  ], { tint: 0x2f4490, frame: 0x23252d, posts: [1, 2, 3] });

  // 4. Cubierta del motor con cresta dorsal baja, ranuras de ventilación y filete rojo.
  const hatch = body(b, [
    [15.6, [0, 9.4], [6.4, 9.0]],
    [25.2, [0, 9.2], [6.4, 8.9]],
    [35.2, [0, 6.1], [6.4, 5.9]],
  ], (i) => (i ? hullDeep : hull));
  slats(b, cell(hatch, 0, 0), [0.16, 0.26, 0.84, 0.86], 5, false, coal);
  seam(b, cell(hatch, 1, 0), [0.1, 0.18, 0.9, 0.86], 0.3, hull);
  // Cresta dorsal integrada hasta el borde de popa con piloto de freno.
  body(b, [
    [15.8, [0, 9.7], [0.55, 9.5], [1.1, 9.2], [0, 9.1]],
    [25.2, [0, 10.6], [0.5, 10.3], [1.0, 9.0], [0, 8.9]],
    [35.1, [0, 8.1], [0.4, 7.9], [0.85, 5.9], [0, 5.8]],
  ], (_, k) => (k === 0 ? accent : k === 1 ? hull : coal), undefined, coal);
  b.lamp(0, 7.1, 35.3, 1.3, 0.5, 0.4, 0xff3a2a);
  for (let i = 4; i < 8; i++) patch(b, cell(deck, i, 0), [0, 0.04, 1, i === 4 ? 0.2 : 0.16], accent, 0.18);

  // Rejillas laterales, juntas, dorsal numérico y zarpazos negros característicos.
  slats(b, cell(deck, 6, 1), [0.16, 0.12, 0.9, 0.9], 6, false, 0x33363f);
  patch(b, cell(deck, 0, 1), [0.18, 0.15, 0.56, 0.42], accent, 0.16);
  seam(b, cell(deck, 1, 1, 2, 2), [0.1, 0.12, 0.92, 0.86], 0.26, hullDeep);
  seam(b, cell(deck, 2, 2), [0.1, 0.12, 0.8, 0.86], 0.26, hullLight);
  seam(b, cell(deck, 7, 2), [0.1, 0.12, 0.9, 0.86], 0.26, hullLight);
  mark(b, '74', cell(deck, 4, 2), [0.56, 0.5], v(0, 0, -1), 1.3, coal);
  for (const [u, w] of [[0.1, 0.34], [0.36, 0.46]] as const) {
    tongue(b, cell(deck, 5, 1), [u + 0.5, w + 0.1], [u - 0.1, w - 0.14], 0.24, coal);
  }

  // Tomas de aire de los hombros con lamas oscuras, divisor vertical y labio superior claro.
  slats(b, cell(deck, 3, 1), [0.1, 0.08, 0.9, 0.9], 4, false, 0x33363f);
  b.beam(v(12.3, 5.2, -12.2), v(12.3, 7.35, -8.9), 0.35, 0.55, metalDark);
  b.beam(v(6.5, 8.95, -8.7), v(15.6, 6.35, -8.7), 0.65, 0.65, hullLight);
  b.beam(v(15.6, 6.35, -8.7), v(15.6, 4.2, -11.4), 0.48, 0.48, accent);
  // Luces delanteras en los cantos de las puntas y en los hombros.
  b.lamp(6.6, -1.9, -49.0, 0.8, 0.4, 1.4, 0xffd87a);
  b.lamp(15.2, 0.35, -24.5, 0.9, 0.5, 1.5, 0xffc94a);

  // Pequeños estabilizadores bajos integrados en las esquinas traseras del faldón.
  slab(
    b,
    [
      v(19.2, 2.0, 26.5),
      v(24.0, 2.6, 35.8),
      v(23.6, 2.6, 37.6),
      v(16.8, 2.0, 35.2),
    ],
    v(0, -0.55, 0),
    [coal, hullDark, accent],
  );

  // 5. Alerón trasero de un único plano, más bajo y con forma de arco continuo anclado al casco.
  const archSteps = 8;
  const archPts: Array<{ x: number; y: number; zL: number; zT: number }> = [];
  for (let i = 0; i <= archSteps; i++) {
    const t = i / archSteps;
    const a = t * (Math.PI / 2);
    archPts.push({
      x: 14.4 * Math.sin(a),
      y: 3.6 + 10.2 * Math.pow(Math.max(0, Math.cos(a)), 0.62),
      zL: 26.8 - 1.6 * Math.sin(a),
      zT: 35.6 - 1.2 * Math.sin(a),
    });
  }
  const innerPts = archPts.map((p, i) => {
    const prev = archPts[Math.max(0, i - 1)];
    const next = archPts[Math.min(archSteps, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = i === 0 ? 0 : i === archSteps ? -1 : ty / len;
    const ny = i === 0 ? -1 : i === archSteps ? 0 : -tx / len;
    const thick = 0.85;
    return {
      x: Math.max(0, p.x + nx * thick),
      y: p.y + ny * thick,
      zL: p.zL,
      zT: p.zT,
    };
  });
  for (let i = 0; i < archSteps; i++) {
    const o0 = archPts[i], o1 = archPts[i + 1];
    const n0 = innerPts[i], n1 = innerPts[i + 1];
    const z0m1 = o0.zL + (o0.zT - o0.zL) * 0.72;
    const z0m2 = o0.zL + (o0.zT - o0.zL) * 0.88;
    const z1m1 = o1.zL + (o1.zT - o1.zL) * 0.72;
    const z1m2 = o1.zL + (o1.zT - o1.zL) * 0.88;
    const topCol = i < 2 ? lit : i < 6 ? hull : hullDeep;

    // Cara exterior/superior en tres franjas (amarillo, banda negra y borde amarillo).
    b.both(v(o0.x, o0.y, o0.zL), v(o0.x, o0.y, z0m1), v(o1.x, o1.y, z1m1), v(o1.x, o1.y, o1.zL), topCol);
    b.both(v(o0.x, o0.y, z0m1), v(o0.x, o0.y, z0m2), v(o1.x, o1.y, z1m2), v(o1.x, o1.y, z1m1), coal);
    b.both(v(o0.x, o0.y, z0m2), v(o0.x, o0.y, o0.zT), v(o1.x, o1.y, o1.zT), v(o1.x, o1.y, z1m2), hull);
    // Cara interior/inferior del arco.
    b.both(v(n0.x, n0.y, n0.zL), v(n1.x, n1.y, n1.zL), v(n1.x, n1.y, n1.zT), v(n0.x, n0.y, n0.zT), hullDeep);
    // Borde de ataque rojo y borde de salida negro.
    b.both(v(o0.x, o0.y, o0.zL), v(o1.x, o1.y, o1.zL), v(n1.x, n1.y, n1.zL), v(n0.x, n0.y, n0.zL), accent);
    b.both(v(o0.x, o0.y, o0.zT), v(n0.x, n0.y, n0.zT), v(n1.x, n1.y, n1.zT), v(o1.x, o1.y, o1.zT), coal);
  }
  b.lamp(0, 13.38, 35.75, 3.4, 0.5, 0.45, 0xff3a2a);
  b.lamp(8.0, 12.4, 35.05, 1.4, 0.45, 0.45, 0xff3a2a);

  // 6. Popa negra sellada al casco, difusor inferior con tres aletas y cuatro toberas en fila.
  const stern: Panel = [v(0, 5.9, 35.2), v(9.6, 5.7, 35.2), v(9.6, -2.9, 36.2), v(0, -2.9, 36.2)];
  b.both(...stern, coal);
  b.both(v(9.6, 5.7, 35.2), v(16.2, 3.5, 36.2), v(20.2, -2.9, 36.2), v(9.6, -2.9, 36.2), coal);
  slats(b, stern, [0.02, 0.06, 0.98, 0.22], 4, false, 0x3a3d46);
  b.beam(v(0, 5.85, 35.4), v(9.8, 5.65, 35.4), 0.75, 0.65, metal);

  // Difusor inferior bajo y entre las cuatro toberas.
  b.boxes(0, -2.9, 37.0, 32.0, 0.5, 2.0, coal);
  for (const x of [0, 7.8, 15.6]) b.boxes(x, -2.15, 37.1, 0.5, 1.9, 1.8, metalDark);

  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const CAREY: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };
