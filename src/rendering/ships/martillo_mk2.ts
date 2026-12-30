import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang } from './decals';
import { body, cell, glazing, patchThrough, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, mark, onPanel, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Tres reactores de tambor: los dos laterales bajos y el central elevado sobre el difusor. */
const NOZZLES: readonly Nozzle[] = [
  { x: -7.8, y: 0.4, z: 43.4, radius: 2.8 },
  { x: 7.8, y: 0.4, z: 43.4, radius: 2.8 },
  { x: 0, y: 5.4, z: 44.0, radius: 3.2 },
];

/** Azul cobalto con espiga blanca en el morro y acentos celestes (paleta original). */
const PAINT: Paint = { hull: 0x2246e0, hullDeep: 0x14298c, hullLight: 0xf2f3f6, accent: 0x9fc4ff };

/**
 * Martillo Mk.II: reinterpretación más estilizada y agresiva respetando la identidad de tiburón
 * martillo. Conserva el morro largo rayado en espiga con cabeza delantera esculpida y winglets
 * inclinados, añade tomas de aire 3D en los pontones, remodela la cabina en una cúpula glazing
 * continua, aplana la cubierta trasera con una minicola de pato, saca dos cuernos directamente
 * de la popa y eleva el reactor central para encajar debajo un difusor de gran altura.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.18), low = shade(hullDeep, 0.72), pale = shade(hullLight, 0.86), grey = shade(hullLight, 0.66);

  // 1. Morro larguísimo afilado con rayado en espiga y cabeza de tiburón martillo.
  const nose = body(b, [
    [-58.0, [0, -0.5], [0.4, -0.5], [0.5, -0.7], [0.4, -0.9], [0, -0.9]],
    [-54.0, [0, -0.1], [3.2, -0.2], [5.8, -0.6], [5.8, -2.8], [0, -2.8]],
    [-42.5, [0, 1.7], [3.9, 1.4], [7.0, -0.1], [7.0, -3.0], [0, -3.0]],
    [-27.0, [0, 3.8], [4.8, 3.4], [8.8, 1.2], [8.9, -3.4], [0, -3.4]],
    [-12.5, [0, 5.8], [6.2, 5.4], [10.8, 3.0], [10.8, -3.8], [0, -3.8]],
    [0.8, [0, 6.4], [8.2, 6.0], [12.4, 4.4], [12.4, -4.0], [0, -4.0]],
  ], (i, k) => (k === 3 ? (i ? hullDark : dark) : i === 0 ? pale : k === 2 ? grey : k ? pale : hullLight), dark);

  // Espiga azul cobalto sobre el morro blanco.
  for (const i of [1, 2, 3, 4]) {
    const n = i === 1 || i === 4 ? 2 : 3;
    for (let j = 0; j < n; j++) {
      const u = (j + 0.35) / n, d = 0.46 / n, lean = 0.4 / n;
      const top = cell(nose, i, 0), mid = cell(nose, i, 1), side = cell(nose, i, 2);
      b.both(onPanel(top, u + lean, 0.34, 0.14), onPanel(top, u + lean + d, 0.34, 0.14), onPanel(top, u + d, 1, 0.14), onPanel(top, u, 1, 0.14), hull);
      b.both(onPanel(mid, u, 0, 0.14), onPanel(mid, u + d, 0, 0.14), onPanel(mid, Math.max(0, u + d - lean), 1, 0.14), onPanel(mid, Math.max(0, u - lean), 1, 0.14), hull);
      patch(b, side, [Math.max(0, u - lean), 0, Math.max(0, u + d - lean), 1], hullDeep, 0.16);
    }
  }
  mark(b, '47', cell(nose, 1, 0), [0.24, 0], v(-1, 0, 0), 0.62, hull, [1]);

  // Splitter inferior de proa y cabeza de tiburón martillo (canards en flecha + winglets inclinados).
  slab(
    b,
    [v(0, -2.9, -55.4), v(5.8, -2.9, -53.2), v(6.4, -2.9, -46.0), v(0, -2.9, -46.0)],
    v(0, -0.45, 0),
    [dark, hullDark, accent],
  );
  const canard: Panel = [
    v(5.8, -2.3, -53.4),
    v(7.0, -2.4, -42.6),
    v(16.6, -2.2, -39.6),
    v(16.4, -2.1, -49.4),
  ];
  slab(b, canard, v(0, -0.62, 0), [hullLight, grey, hull]);
  patch(b, canard, [0.54, 0, 1, 1], hull, -0.16);

  const plate: Panel = [
    v(16.4, -2.7, -49.4),
    v(16.6, -2.7, -39.6),
    v(18.6, 4.6, -35.8),
    v(18.4, 4.6, -43.4),
  ];
  slab(b, plate, v(-0.65, 0.12, 0), [hull, hullDeep, accent]);
  patchThrough(b, plate, [0, 0, 0.3, 1], hullLight, 0.65);
  b.lamp(17.5, 1.4, -46.6, 0.65, 0.45, 1.4, 0xffd070);
  b.lamp(18.4, 4.7, -42.6, 0.65, 0.4, 1.2, 0x9fc4ff);

  // 2. Casco principal con pontones estilizados y cubierta trasera plana hasta la popa.
  const hullRows = body(b, [
    [0.8, [0, 6.4], [5.0, 6.3], [12.4, 4.8], [12.6, 4.6], [12.6, -4.0], [0, -4.0]],
    [5.2, [0, 9.6], [5.4, 9.4], [12.2, 5.4], [19.4, 4.8], [20.2, -4.0], [0, -4.0]],
    [16.0, [0, 12.6], [5.8, 12.4], [12.0, 6.8], [19.6, 4.8], [20.2, -4.0], [0, -4.0]],
    [26.0, [0, 9.4], [6.6, 9.3], [11.8, 6.4], [18.8, 4.6], [19.4, -4.0], [0, -4.0]],
    [34.0, [0, 9.4], [7.0, 9.3], [11.4, 6.2], [17.0, 4.2], [17.4, -3.8], [5.2, -3.8]],
    [41.2, [0, 9.4], [7.2, 9.3], [10.6, 6.2], [14.2, 3.6], [14.2, -3.6], [5.2, -3.6]],
  ], (i, k) => (
    k === 4 ? hullDark
      : i === 0 ? (k === 3 ? 0x0c0e14 : hullDeep)
        : k === 3 ? (i % 2 ? hullDeep : shade(hullDeep, 1.18))
          : k === 2 ? (i % 2 ? lit : hull)
            : k === 1 ? hull
              : i % 2 ? hull : lit
  ));
  // Transición ventral entre el suelo completo (z = 26.0) y el recorte del difusor (z = 34.0).
  b.both(v(0, -4.0, 26.0), v(5.2, -3.8, 34.0), v(17.4, -3.8, 34.0), v(19.4, -4.0, 26.0), hullDark);
  body(b, [
    [1.8, [12.4, 5.2], [18.6, 4.8], [19.4, -2.4], [12.5, -2.8], [12.4, 5.2]],
    [6.4, [12.2, 5.6], [19.4, 4.9], [20.2, -3.6], [12.6, -3.8], [12.2, 5.6]],
  ], (_, k) => (k === 0 ? lit : k === 1 ? hull : hullDeep), undefined, hullDeep);
  body(b, [
    [1.8, [12.4, 5.2], [18.6, 4.8], [19.4, -2.4], [12.5, -2.8], [12.4, 5.2]],
    [2.5, [12.9, 4.6], [18.1, 4.3], [18.8, -1.8], [13.0, -2.2], [12.9, 4.6]],
    [6.4, [13.2, 4.2], [17.7, 3.9], [18.4, -1.4], [13.3, -1.8], [13.2, 4.2]],
  ], (i) => (i === 0 ? accent : 0x0b0d13), undefined, 0x06070a);
  for (const y of [-0.6, 0.9, 2.4, 3.8]) {
    b.boxes(15.7, y, 2.9, 5.2, 0.28, 1.4, y === 2.4 ? metal : metalDark);
  }
  b.boxes(15.6, 1.5, 2.85, 0.3, 6.2, 1.35, 0x161920);

  // Gráficos de competición sobre los pontones y la cubierta trasera plana.
  for (const u of [0.18, 0.68]) patch(b, cell(hullRows, 3, 0), [u, 0, u + 0.2, 1], hullLight, 0.16);
  for (const w of [0.14, 0.56]) {
    for (const i of [2, 3]) patch(b, cell(hullRows, i, 2), [0, w, i === 2 ? 1 : 0.9, w + 0.24], hullLight, 0.16);
  }
  for (const u of [0.18, 0.62]) {
    for (let i = 0; i < 4; i++) patch(b, cell(hullRows, 3, 1), [u, 0.14 + i * 0.2, u + 0.24, 0.24 + i * 0.2], dark, 0.18);
  }
  mark(b, '47', cell(hullRows, 2, 3), [0.42, 0.52], v(0, 0, -1), 1.75, hullLight);
  seam(b, cell(hullRows, 4, 1), [0.08, 0.14, 0.9, 0.84], 0.3, hullDeep);
  seam(b, cell(hullRows, 4, 0), [0.22, 0.12, 0.9, 0.84], 0.3, hullDeep);
  fang(b, cell(hullRows, 3, 3), [0.96, 0.02], [0.3, 0.96], 0.5, hullLight);
  b.lamp(20.0, 2.6, 9.6, 0.45, 0.65, 2.2, 0x9fc4ff);

  // 3. Cabina remodelada en cúpula glazing continua apoyada exactamente sobre nose y hullRows.
  glazing(b, [
    [-12.5, [0, 6.0], [3.6, 5.8], [6.2, 5.4]],
    [-5.0, [0, 9.2], [4.6, 8.9], [7.8, 5.9]],
    [2.5, [0, 12.2], [5.2, 11.8], [9.2, 6.6]],
    [10.0, [0, 13.4], [5.6, 13.0], [10.4, 7.6]],
    [16.0, [0, 12.7], [5.8, 12.4], [6.6, 11.8]],
  ], { tint: 0x0e3448, frame: 0x181b22, posts: [1, 2, 3] });

  // 4. Minicola de pato (ducktail) integrada en el borde trasero de la cubierta plana.
  const ducktail = body(b, [
    [37.0, [0, 9.4], [7.1, 9.3], [9.6, 7.4], [7.1, 7.4], [0, 7.4]],
    [40.6, [0, 10.6], [7.2, 10.4], [10.0, 7.2], [7.2, 7.2], [0, 7.2]],
    [42.4, [0, 11.4], [7.0, 11.1], [9.6, 7.6], [7.0, 8.8], [0, 9.0]],
  ], (i, k) => (k === 0 ? (i ? lit : hull) : k === 1 ? hullDeep : 0x181b22), undefined, 0x181b22);
  patch(b, cell(ducktail, 1, 0), [0.58, 0.04, 0.96, 0.96], hullLight, 0.14);
  b.lamp(0, 10.2, 42.5, 6.6, 0.55, 0.45, 0xff3a2a);

  // 5. Dos cuernos traseros naciendo directamente de los hombros de la popa.
  const horn: Panel = [
    v(10.6, 6.4, 26.5),
    v(11.4, 5.8, 40.6),
    v(16.6, 17.0, 44.4),
    v(15.6, 16.4, 36.4),
  ];
  slab(b, horn, v(-1.1, 0.2, 0), [hull, hullDeep, accent]);
  patch(b, horn, [0.22, 0.62, 0.86, 0.82], hullLight, 0.16);
  patch(b, horn, [0.16, 0.2, 0.78, 0.34], accent, 0.16);
  b.lamp(16.1, 16.6, 44.4, 0.75, 0.65, 0.65, 0xff3a2a);

  // 6. Popa cerrada alrededor de la boca del difusor central alto bajo el reactor elevado.
  b.both(v(0, 9.4, 41.2), v(7.2, 9.3, 41.2), v(10.6, 6.2, 41.2), v(0, 6.2, 41.2), 0x1b1d24);
  b.both(v(0, 6.2, 41.2), v(10.6, 6.2, 41.2), v(14.2, 3.6, 41.2), v(0, 3.6, 41.2), 0x1b1d24);
  b.both(v(0, 3.6, 41.2), v(14.2, 3.6, 41.2), v(14.2, 1.6, 41.2), v(0, 1.6, 41.2), 0x1b1d24);
  b.both(v(5.0, 1.6, 41.2), v(14.2, 1.6, 41.2), v(14.2, -3.6, 41.2), v(5.2, -3.6, 41.2), 0x1b1d24);
  for (let i = 0; i < 3; i++) b.boxes(11.4 - i * 0.8, -2.4 + i * 1.2, 41.4, 2.4, 0.45, 0.55, i % 2 ? metal : low);

  // Difusor central de gran altura en U invertida, encajado entre los escapes laterales y bajo el central.
  body(b, [
    [29.5, [0, -3.6], [4.4, -3.6], [5.1, -4.0], [4.5, -4.0], [3.9, -3.8], [0, -3.8]],
    [36.5, [0, -0.8], [4.4, -0.9], [5.2, -3.9], [4.5, -3.9], [3.9, -1.3], [0, -1.2]],
    [41.2, [0, 1.4], [4.4, 1.3], [5.2, -3.6], [4.5, -3.6], [3.9, 0.85], [0, 0.95]],
    [43.6, [0, 2.2, 0.0], [4.3, 2.0, -0.4], [5.0, -3.4, -1.6], [4.3, -3.4, -1.6], [3.7, 1.55, -0.4], [0, 1.7, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0d1016));
  // Borde trasero biselado del canal para dar grosor real al difusor alto.
  b.both(v(0, 2.2, 43.6), v(4.3, 2.0, 43.2), v(3.7, 1.55, 43.2), v(0, 1.7, 43.6), 0x222630);
  b.both(v(4.3, 2.0, 43.2), v(5.0, -3.4, 42.0), v(4.3, -3.4, 42.0), v(3.7, 1.55, 43.2), 0x222630);
  // Aletas verticales altas dentro del túnel siguiendo la rampa ascendente.
  for (const x of [0, 2.0]) {
    slab(
      b,
      [v(x, -3.8, 30.5), v(x, -3.4, 42.2), v(x, x === 0 ? 1.65 : 1.5, 43.2), v(x, -3.4, 30.5)],
      v(-0.28, 0, 0),
      [x === 0 ? metal : metalDark, 0x14171f, accent],
    );
  }

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const MARTILLO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };