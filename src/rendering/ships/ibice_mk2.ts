import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, patchThrough, ribs, slab } from './forms';
import type { Panel } from './parts';
import { drumNozzle, frame, mark, patch, rivets, seam, shade, skin } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Un solo reactor, grande y alto, sacado hacia atrás en la popa del lomo. */
const NOZZLES: readonly Nozzle[] = [{ x: 0, y: 15.9, z: 40.6, radius: 4.4 }];

/** Amarillo de obra con bandas de óxido (paleta original). */
const PAINT: Paint = { hull: 0xdcc81e, hullDeep: 0x9c8a12, hullLight: 0xf4e678, accent: 0xb0301e };

/**
 * Íbice Mk.II: evolución deportiva y escultural del original. Afila la cabina en gota de proa con
 * un splitter inferior, transforma los cascos laterales acanalados en pontones con tomas de aire
 * frontales 3D y faldones bajos, estiliza la torre del reactor con una admisión dorsal hueca,
 * barre hacia atrás los cuernos de íbice y abre un gran difusor Venturi de gran altura bajo el
 * reactor elevado.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const lit = shade(hull, 1.1), low = shade(hullDeep, 0.66), coal = 0x181a20;

  // 1. Cuerpo central afilado: se detiene en z = 20.0 para abrir detrás el gran túnel Venturi.
  const sides = body(b, [
    [-41.5, [2.4, 4.4], [2.6, 4.2], [2.4, 3.8], [0, 3.7]],
    [-31.5, [4.8, 6.6], [7.2, 2.8], [8.8, -2.4], [0, -2.6]],
    [-23.0, [6.2, 8.2], [9.0, 3.8], [9.8, -3.6], [0, -3.8]],
    [-15.5, [7.6, 9.8], [10.4, 6.4], [10.4, -4.0], [0, -4.0]],
    [-8.0, [4.4, 15.4], [10.0, 7.0], [10.0, -4.0], [0, -4.0]],
    [11.0, [5.4, 16.0], [9.4, 7.8], [9.4, -4.0], [0, -4.0]],
    [20.0, [6.0, 15.0], [9.0, 8.0], [9.0, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 2 ? hullDark
      : k === 1 ? (i < 3 ? hull : hullDeep)
        : i < 3 ? lit : i % 2 ? lit : hull
  ), hullDeep);

  // Papada delantera inclinada con láminas y splitter inferior oscuro pegado a la base.
  const chin: Panel = [v(0, 3.7, -41.6), v(0, -2.7, -31.6), v(8.6, -2.5, -31.6), v(2.3, 3.8, -41.6)];
  slats(b, chin, [0.1, 0.04, 0.94, 0.94], 6, false, 0x4a4636);
  slab(
    b,
    [v(0, -2.6, -34.0), v(8.4, -2.5, -32.2), v(9.6, -3.6, -25.0), v(0, -3.6, -25.0)],
    v(0, -0.45, 0),
    [coal, dark, accent],
  );
  for (const u of [0.34, 0.68]) patch(b, cell(sides, 1, 0, 2, 2), [u - 0.1, 0.02, u + 0.08, 0.98], accent, 0.22);
  b.lamp(6.4, 3.0, -34.8, 1.3, 0.55, 1.2, 0xfff0c8);

  // 2. Cabina acristalada en gota más tendida y envolvente sobre la proa.
  glazing(b, [
    [-41.5, [0, 4.7], [1.9, 4.6], [2.4, 4.35]],
    [-31.5, [0, 10.2], [2.6, 9.8], [4.85, 6.65]],
    [-23.0, [0, 14.6], [2.8, 14.2], [6.25, 8.25]],
    [-15.5, [0, 15.4], [3.5, 15.0], [7.65, 9.85]],
    [-8.0, [0, 15.8], [4.2, 15.5], [4.45, 15.35]],
  ], { tint: 0x3a50a0, frame: 0x22242c, posts: [1, 2, 3] });

  // 3. Lomo central y torre estilizada del reactor con toma de aire dorsal 3D hueca.
  const spine = body(b, [
    [-8.0, [0, 15.8], [4.4, 15.4]],
    [1.5, [0, 16.2], [4.9, 15.8]],
    [11.0, [0, 16.4], [5.4, 16.0]],
  ], (i) => (i ? lit : hullLight));
  seam(b, cell(spine, 0, 0, 2, 1), [0.08, 0.14, 0.94, 0.8], 0.3, hullDeep);

  const tower = body(b, [
    [11.0, [0, 16.4], [5.4, 16.0], [5.8, 15.6], [9.4, 7.8]],
    [16.0, [0, 21.4], [5.0, 21.1], [6.8, 15.2], [9.1, 8.0]],
    [27.0, [0, 21.8], [5.2, 21.5], [7.2, 13.8], [8.8, 8.2]],
    [38.4, [0, 21.6], [5.4, 21.4], [7.2, 13.0], [7.8, 10.2]],
  ], (i, k) => (
    k === 0 ? (i ? hullLight : dark)
      : i === 0 ? hull
        : k === 1 ? (i === 1 ? lit : hull)
          : i === 1 ? hull : hullDeep
  ));

  // Mamparo trasero completo y plano de la torre (corrige la tapa abierta/triangular del original).
  b.both(v(0, 21.6, 38.4), v(5.4, 21.4, 38.4), v(7.2, 13.0, 38.4), v(0, 13.0, 38.4), 0x24262e);
  b.both(v(0, 13.0, 38.4), v(7.2, 13.0, 38.4), v(7.8, 10.2, 38.4), v(0, 10.2, 38.4), 0x24262e);
  frame(b, [v(0, 21.6, 38.4), v(5.4, 21.4, 38.4), v(7.2, 13.0, 38.4), v(7.8, 10.2, 38.4), v(0, 10.2, 38.4)], 0.55, metalDark);

  // Toma de aire dorsal 3D encajada sobre el arranque de la torre con lamas y divisor en rojo óxido.
  const scoop = body(b, [
    [9.4, [0, 19.6], [3.6, 19.3], [4.6, 16.3], [0, 16.3]],
    [16.2, [0, 21.6], [4.0, 21.3], [5.2, 19.4], [0, 19.4]],
    [24.5, [0, 21.9], [2.8, 21.7], [4.4, 20.8], [0, 20.8]],
  ], (i, k) => (k === 0 ? (i ? lit : hullLight) : k === 1 ? accent : hullDeep), 0x101218, hullDeep);
  b.both(v(0, 19.2, 9.35), v(3.3, 18.9, 9.35), v(4.1, 16.5, 9.35), v(0, 16.5, 9.35), 0x0c0e14);
  for (const y of [17.3, 18.3]) b.boxes(0, y, 9.25, 6.8, 0.24, 0.55, y === 18.3 ? accent : metalDark);
  b.boxes(0, 17.8, 9.2, 0.36, 2.5, 0.6, accent);
  patch(b, cell(scoop, 0, 0), [0.18, 0.08, 0.82, 0.34], accent, 0.14);

  // Bandas óxido, dorsal '85' y remaches sobre la torre.
  for (const k of [0, 1]) {
    for (const [u0, u1] of [[0.42, 0.72], [0.78, 0.84]] as const) {
      patch(b, cell(tower, 1, k), [u0, 0, u1, 1], accent, 0.22);
    }
  }
  mark(b, '85', cell(tower, 2, 1), [0.5, 0.46], v(0, 0, -1), 1.05, white);
  rivets(b, cell(tower, 2, 0), 6, 2, 0.1, hullDeep);
  b.both(v(0, 10.2, 38.4), v(7.8, 10.2, 38.4), v(8.8, 8.2, 27.0), v(0, 8.2, 27.0), hullDeep);

  // 4. Cascos laterales acanalados («costillas») con tomas frontales 3D y popa en aguja.
  const shell = ribs([
    [0, [10.4, 2.6, -27.5], [22.8, 2.2, -18.5], [24.0, -2.4, -18.5], [22.8, -4.0, -19.2], [9.6, -4.0, -26.5]],
    [0, [10.4, 6.4, -15.5], [24.4, 5.9, -8.5], [25.6, 0.2, -8.5], [24.4, -4.0, -10.0], [10.2, -4.0, -15.5]],
    [0, [12.8, 7.2, 3.0], [25.2, 6.5, 5.0], [26.4, 1.2, 5.0], [21.8, -4.0, 5.0], [9.6, -4.0, 3.0]],
    [0, [14.8, 7.9, 20.0], [25.2, 7.0, 20.0], [26.0, 3.0, 19.2], [17.4, -4.0, 20.4], [9.0, -4.0, 20.0]],
    [0, [15.0, 7.6, 30.5], [21.6, 6.8, 30.5], [21.8, 4.4, 30.5], [16.6, -1.2, 30.5], [15.0, -1.2, 30.5]],
    [0, [15.0, 5.8, 44.5], [16.0, 5.7, 44.5], [16.0, 5.4, 44.5], [15.8, 5.2, 44.5], [15.0, 5.2, 44.5]],
  ]);
  skin(b, shell, (i, k) => (
    k === 0 ? (i ? hull : hullDeep)
      : k === 1 ? (i ? shade(hull, 0.86) : hullDeep)
        : k === 2 ? hullDeep : low
  ));

  // Boca de admisión frontal 3D en el arranque de cada pontón lateral con lamas y faro integrado.
  b.both(shell[0][0], shell[0][1], shell[0][2], shell[0][4], 0x0e1016);
  b.both(shell[0][2], shell[0][3], shell[0][4], shell[0][4], 0x0e1016);
  for (let i = 0; i < 3; i++) {
    const t = (i + 1) / 4;
    b.beam(
      v(10.6, 2.4 - t * 6.0, -27.2),
      v(22.8, 2.0 - t * 5.2, -18.7),
      0.28,
      0.42,
      i === 1 ? accent : metalDark,
      metal,
    );
  }
  b.lamp(23.0, 0.2, -18.5, 0.8, 0.65, 1.4, 0xfff0c8);

  // Costillas acanaladas características a lo ancho del techo y del costado.
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      const u = (j + 0.08) / 3;
      patch(b, cell(shell, i, 0), [u, 0, u + 0.1, 1], hullLight, 0.24);
      patch(b, cell(shell, i, 0), [u + 0.1, 0, u + 0.2, 1], hullDeep, 0.14);
      if (i) patch(b, cell(shell, i, 1), [u, 0, u + 0.12, 1], hullLight, 0.24);
    }
  }
  b.both(shell[3][0], shell[4][0], shell[4][4], v(14.8, -4.0, 23.2), hullDeep);
  b.both(shell[4][0], shell[5][0], shell[5][4], shell[4][4], hullDeep);

  // Aletas/faldones laterales prolongados hacia atrás (hasta z = 31.0) y empotrados en el pontón en todo su recorrido.
  const skirt = body(b, [
    [-10.5, [19.0, -3.3], [24.6, -3.35], [24.6, -3.85], [19.0, -3.85], [19.0, -3.3]],
    [5.0, [17.8, -3.3], [27.4, -3.4], [27.4, -3.9], [17.8, -3.85], [17.8, -3.3]],
    [20.0, [15.4, -3.15], [25.8, -3.3], [25.8, -3.8], [15.4, -3.7], [15.4, -3.15]],
    [28.5, [15.8, -1.0], [22.6, -1.15], [22.6, -1.65], [15.8, -1.55], [15.8, -1.0]],
    [31.0, [16.0, -0.35], [19.2, -0.45], [19.2, -0.9], [16.0, -0.85], [16.0, -0.35]],
  ], (_, k) => (k === 0 ? coal : k === 1 ? accent : dark), coal, accent);
  for (const i of [0, 1, 2]) patch(b, cell(skirt, i, 0), [0.1, 0.72, 0.9, 0.94], accent, 0.14);

  // Puente superior entre el cuerpo central y los pontones laterales.
  const deck = body(b, [
    [-15.5, [10.4, 6.4], [10.6, 6.4]],
    [3.0, [9.6, 7.5], [12.9, 7.2]],
    [20.0, [9.0, 8.0], [14.8, 7.9]],
    [27.0, [8.8, 8.2], [14.9, 7.8]],
  ], () => hullDeep);
  for (let i = 0; i < 3; i++) patch(b, cell(deck, 1, 0), [0.2 + i * 0.26, 0.2, 0.34 + i * 0.26, 0.8], metalDark, 0.2);

  // 5. Gran difusor trasero Venturi de gran altura bajo el reactor elevado (z = 20.0..37.6).
  // Cierre lateral contra el interior de los pontones y mamparo superior bajo la torre.
  b.both(v(14.8, 7.9, 23.0), v(8.8, 8.2, 27.0), v(8.8, -4.0, 27.0), v(14.8, -4.0, 23.2), 0x1e2028);
  b.both(v(0, 8.2, 27.0), v(8.8, 8.2, 27.0), v(8.8, 3.0, 27.0), v(0, 3.0, 27.0), 0x1e2028);
  b.both(v(0, 10.2, 38.4), v(7.8, 10.2, 38.4), v(8.4, 7.4, 37.6), v(0, 7.6, 37.6), 0x1e2028);

  // Cuña de panza entre el pontón y el túnel: quedaba abierta y se veía el interior desde abajo.
  b.both(v(8.8, -4.0, 19.6), v(9.0, -4.0, 20.0), v(11.8, -2.7, 25.0), v(8.8, -4.0, 27.0), hullDark);

  // Túnel Venturi en U invertida: arranca del suelo en z = 20.0 y sube hasta rozar la base de la torre.
  body(b, [
    [20.0, [0, -3.6], [8.8, -3.6], [9.4, -4.0], [8.8, -4.0], [8.2, -3.9], [0, -3.9]],
    [27.0, [0, 1.4], [8.6, 1.2], [9.4, -3.8], [8.6, -3.8], [8.0, 0.7], [0, 0.9]],
    [33.5, [0, 5.2], [8.4, 5.0], [9.4, -2.6], [8.6, -2.6], [7.8, 4.4], [0, 4.6]],
    [37.6, [0, 7.6, 0.0], [8.2, 7.2, -0.6], [9.2, -1.6, -2.0], [8.4, -1.6, -2.0], [7.6, 6.6, -0.6], [0, 7.0, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0d1016));
  // Borde trasero biselado del túnel Venturi para dar grosor sólido al difusor.
  b.both(v(0, 7.6, 37.6), v(8.2, 7.2, 37.0), v(7.6, 6.6, 37.0), v(0, 7.0, 37.6), 0x222630);
  b.both(v(8.2, 7.2, 37.0), v(9.2, -1.6, 35.6), v(8.4, -1.6, 35.6), v(7.6, 6.6, 37.0), 0x222630);

  // Cinco aletas verticales altas dentro del difusor siguiendo la rampa ascendente.
  slab(
    b,
    [v(0.24, -3.9, 21.0), v(0.24, -2.4, 35.8), v(0.24, 7.0, 37.4), v(0.24, -3.6, 21.0)],
    v(-0.48, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[2.8, 6.8], [5.6, 6.6]] as const) {
    slab(
      b,
      [v(x, -3.9, 21.0), v(x, -2.2, 35.6), v(x, topY, 37.0), v(x, -3.6, 21.0)],
      v(-0.36, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  // Luz trasera central estilo LMP1 en la arista superior del difusor.
  b.lamp(0, 7.3, 37.7, 2.6, 0.75, 0.45, 0xff3a2a, false);

  // Estabilizadores interiores uniendo la popa de los pontones con el lateral del difusor.
  const innerBrace: Panel = [
    v(8.6, 6.8, 25.0),
    v(8.2, 6.6, 36.2),
    v(15.2, 6.2, 37.0),
    v(15.0, 7.2, 26.0),
  ];
  slab(b, innerBrace, v(0, -0.75, 0), [hullDeep, low, accent]);

  // 6. Cuernos de íbice barridos hacia atrás e inclinados hacia fuera sobre las puntas de popa.
  const hornBase: Panel = [
    v(15.4, 7.6, 22.0),
    v(15.6, 5.6, 43.6),
    v(18.0, 17.6, 44.2),
    v(17.4, 17.4, 34.0),
  ];
  slab(b, hornBase, v(-0.9, 0.12, 0), [hull, hullDeep, hullLight]);
  patchThrough(b, hornBase, [0.84, 0.08, 0.96, 0.92], accent, 0.9);
  seam(b, hornBase, [0.36, 0.12, 0.78, 0.84], 0.28, hullDeep);

  const hornTip: Panel = [
    v(17.4, 17.4, 34.0),
    v(18.0, 17.6, 44.2),
    v(19.2, 21.6, 45.6),
    v(18.6, 21.4, 40.4),
  ];
  slab(b, hornTip, v(-0.75, 0.1, 0), [accent, hullDeep, hullLight]);
  b.lamp(18.8, 21.5, 45.0, 0.75, 0.6, 1.1, 0xff3a2a);

  for (const { x, y, z, radius } of NOZZLES) drumNozzle(b, x, y, z, radius);
  return b.finish();
}

export const IBICE: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };