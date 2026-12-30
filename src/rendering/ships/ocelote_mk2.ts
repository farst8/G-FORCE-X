import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { fang, slats } from './decals';
import { body, cell, ribs, slab } from './forms';
import type { Panel } from './parts';
import { between, darkNozzle, frame, mark, patch, rivets, seam, shade, skin } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Dos grandes reactores en los bloques laterales de popa (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -14, y: 0.8, z: 48.4, radius: 3.8 },
  { x: 14, y: 0.8, z: 48.4, radius: 3.8 },
];

/** Azul lavanda con el lomo y los costados atigrados en amarillo y negro (paleta original). */
const PAINT: Paint = { hull: 0x7c84cc, hullDeep: 0x4c5296, hullLight: 0xaab2ee, accent: 0xe6d01c };

/**
 * Ocelote Mk.II: evolución deportiva y afilada de la aguja felina. Conserva el morro larguísimo
 * atigrado, la cabina en flecha y los hombros anchos; añade splitter frontal, faros rasgados y
 * canards en el morro, toma dorsal baja, bocas de admisión 3D con divisor amarillo, faldones
 * laterales, alerón trasero en flecha con endplates cantados y un gran difusor Venturi en U
 * invertida ocupando el vano central entre ambos reactores.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark, white } = PALETTE;
  const lit = shade(hull, 1.12), low = shade(hullDeep, 0.7), coal = 0x17181d;

  // Atigrado: cuñas negras alternas a los dos lados del espinazo y costados.
  const tiger = (panel: Panel, count: number, size: number): void => {
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count, bend = (0.5 + (i * 3) % 4 * 0.16) / count;
      if (i % 2) fang(b, panel, [u, 0], [u - bend, 0.78], size / count, coal);
      else fang(b, panel, [u, 1], [u + bend, 0.24], size / count, coal);
    }
  };

  // 1. Proa en aguja cortada en chaflán con toma de aire 3D, espinazo atigrado, splitter y canards.
  const spear = body(b, [
    [-59.5, [0, -0.8, -1.6], [1.8, -1.0, -1.2], [3.4, -1.8, -0.4], [4.8, -4.0, 1.4], [0, -4.0, 1.4]],
    [-52.0, [0, 1.0], [2.1, 0.4], [4.2, -0.8], [7.4, -4.0], [0, -4.0]],
    [-43.0, [0, 4.2], [3.0, 3.5], [6.1, 2.0], [9.8, -4.0], [0, -4.0]],
    [-33.0, [0, 7.0], [4.2, 6.1], [8.0, 4.7], [12.0, -4.0], [0, -4.0]],
    [-14.4, [0, 11.0], [7.8, 10.0], [12.2, 6.2], [15.4, -4.0], [0, -4.0]],
    [4.6, [0, 13.5], [8.0, 13.1], [15.7, 7.5], [18.8, -4.0], [0, -4.0]],
  ], (i, k) => (
    k === 3 ? hullDark
      : k === 2 ? (i % 2 ? hull : lit)
        : i < 2 ? accent
          : i === 2 ? (k ? accent : coal)
            : coal
  ), undefined);

  // Toma de aire frontal 3D hundida dentro del corte en chaflán del morro.
  body(b, [
    [-59.5, [0, -0.8, -1.6], [1.8, -1.0, -1.2], [3.4, -1.8, -0.4], [4.8, -4.0, 1.4], [0, -4.0, 1.4]],
    [-58.6, [0, -1.15, -1.3], [1.55, -1.3, -1.0], [2.95, -2.0, -0.3], [4.2, -3.65, 1.1], [0, -3.65, 1.1]],
    [-54.2, [0, -1.45], [1.35, -1.55], [2.6, -2.15], [3.6, -3.45], [0, -3.45]],
  ], (i, k) => (i === 0 ? (k < 2 ? accent : metalDark) : 0x0b0d13), undefined, 0x06070a);
  frame(b, [v(0, -0.8, -61.1), v(1.8, -1.0, -60.7), v(3.4, -1.8, -59.9), v(4.8, -4.0, -58.1)], 0.34, coal);
  b.boxes(0, -2.95, -57.6, 6.8, 0.22, 1.6, metalDark);
  b.boxes(0, -2.15, -58.1, 4.8, 0.22, 1.6, dark);
  b.beam(v(0, -1.2, -59.8), v(0, -3.65, -57.5), 0.28, 0.9, accent, coal, false);

  tiger(cell(spear, 0, 0), 5, 0.8);
  tiger(cell(spear, 0, 1), 5, 0.8);
  tiger(cell(spear, 1, 0), 5, 0.8);
  tiger(cell(spear, 1, 1), 5, 0.8);
  tiger(cell(spear, 2, 1), 5, 0.8);

  // Planchas, remaches, dorsal '39' y faros LED rasgados en el morro.
  for (let i = 2; i < 5; i++) seam(b, cell(spear, i, 2), [0.04, 0.12, 0.96, 0.88], 0.28, i % 2 ? hullDeep : hullLight);
  rivets(b, cell(spear, 3, 2), 7, 1, 0.1, hullDeep);
  mark(b, '39', cell(spear, 3, 2), [0.56, 0.52], v(0, 0, -1), 1.35, white);
  mark(b, '39', cell(spear, 1, 0), [0.55, 0], v(-1, 0, 0), 0.52, white, [1]);
  b.lamp(5.2, -1.6, -50.2, 0.65, 0.42, 2.0, 0xfff0c8);
  b.lamp(8.4, -1.2, -42.0, 0.55, 0.36, 2.2, accent);

  // Fino splitter inferior sobresaliendo bajo la toma en chaflán y canards («bigotes de ocelote»).
  slab(
    b,
    [v(0, -4.02, -60.2), v(4.6, -4.02, -59.0), v(7.4, -4.02, -52.0), v(0, -4.02, -52.0)],
    v(0, -0.38, 0),
    [coal, dark, accent],
  );
  const canard: Panel = [
    v(9.6, -2.4, -38.0),
    v(16.2, -3.2, -27.5),
    v(15.8, -3.2, -22.5),
    v(12.2, -2.2, -22.0),
  ];
  slab(b, canard, v(0, -0.58, 0), [coal, dark, accent]);
  patch(b, canard, [0.44, 0.12, 0.88, 0.34], accent, 0.14);

  // 2. Cabina en flecha en cristal real con marco estilizado.
  const [nose, brow, wing, back] = [v(0, 9.9, -20.0), v(8.0, 10.3, -14.4), v(15.6, 7.8, 4.6), v(8.0, 13.6, 13.0)];
  const crown = v(0, 13.8, -0.4);
  b.both(nose, brow, v(8.0, 13.4, -0.4), crown, b.glass(0x2b4090));
  b.both(brow, wing, v(8.0, 13.4, -0.4), v(8.0, 13.4, -0.4), b.glass(0x1a2862));
  b.both(crown, v(8.0, 13.4, -0.4), back, v(0, 13.8, 0.4), b.glass(0x3a54a8));
  b.both(v(8.0, 13.4, -0.4), wing, back, back, b.glass(0x22347c));
  frame(b, [nose, brow, wing, back, v(0, 13.9, 0.2)], 0.65, 0x20222a);
  frame(b, [brow, v(8.0, 13.5, -0.4), back], 0.48, 0x20222a);
  b.beam(v(-8.0, 13.5, -0.4), v(8.0, 13.5, -0.4), 0.52, 0.45, 0x20222a, metalDark, false);

  // 3. Lomo atigrado con toma de aire dorsal baja y cresta fina hacia la caída trasera.
  const spine = body(b, [
    [0.2, [0, 13.6], [0.4, 13.6], [0.6, 13.5]],
    [13.0, [0, 13.7], [8.0, 13.5], [12.9, 9.2]],
    [31.6, [0, 12.2], [8.2, 11.9], [8.4, 11.8]],
  ], () => accent);
  b.both(v(8.0, 13.5, 13.0), wing, v(12.9, 9.2, 13.0), v(12.9, 9.2, 13.0), accent);
  tiger(cell(spine, 1, 0), 8, 0.85);
  tiger(cell(spine, 1, 1), 7, 0.8);
  tiger(cell(spine, 0, 0), 5, 0.8);

  // Toma de aire dorsal baja integrada detrás de la cabina con divisor amarillo.
  body(b, [
    [10.2, [0, 15.6], [2.4, 15.4], [3.6, 13.7], [0, 13.7]],
    [17.5, [0, 15.8], [2.6, 15.6], [4.0, 13.5], [0, 13.5]],
    [28.5, [0, 13.0], [1.6, 12.9], [2.8, 12.4], [0, 12.4]],
  ], (i, k) => (k === 0 ? (i ? coal : hull) : hullDeep), 0x0d0f15, coal);
  b.both(v(0, 15.3, 10.15), v(2.1, 15.1, 10.15), v(3.1, 13.8, 10.15), v(0, 13.8, 10.15), 0x0a0c11);
  b.boxes(0, 14.55, 10.05, 0.3, 1.35, 0.45, accent);
  b.boxes(0, 14.55, 10.05, 4.4, 0.2, 0.45, metalDark);

  // 4. Hombros esculpidos: boca frontal 3D con lamas, techo lavanda, costado atigrado y faldón bajo.
  const hip = ribs([
    [0, [15.8, 7.4, 4.6], [24.8, 4.2, 7.6], [27.4, -3.9, 5.0], [18.6, -4.0, 1.0]],
    [0, [15.6, 7.8, 6.0], [25.0, 4.4, 8.0], [27.4, -3.9, 6.6], [18.0, -4.0, 6.0]],
    [0, [12.4, 9.8, 18.0], [24.4, 5.2, 18.0], [27.1, -3.9, 18.0], [12.0, -4.0, 18.0]],
    [0, [8.4, 11.8, 31.6], [23.5, 6.0, 29.0], [26.8, -3.9, 30.0], [9.0, -4.0, 30.0]],
    [0, [8.4, 10.4, 41.0], [21.0, 5.2, 41.0], [22.8, -3.9, 40.6], [9.2, -4.0, 41.0]],
    [0, [8.3, 9.0, 48.2], [19.2, 4.6, 46.8], [21.0, -3.9, 44.8], [9.4, -4.0, 44.8]],
  ]);
  skin(b, hip, (i, k) => (k === 2 ? hullDark : k === 1 ? accent : i % 2 ? hull : lit));

  // Boca de admisión frontal 3D con fondo oscuro, lamas metálicas, divisor amarillo y marco claro.
  const mouth = hip[0] as unknown as Panel;
  b.both(...mouth, 0x0c0e14);
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    b.beam(between(mouth[0], mouth[3], t), between(mouth[1], mouth[2], t), 0.44, 0.72, i === 1 ? accent : metalDark, metal);
  }
  b.beam(between(mouth[0], mouth[1], 0.48), between(mouth[3], mouth[2], 0.48), 0.38, 0.85, accent, coal);
  frame(b, [mouth[0], mouth[1], mouth[2]], 0.65, hullLight);

  for (let i = 1; i < 5; i++) tiger(cell(hip, i, 1), i === 1 ? 5 : 6, 0.9);
  for (const i of [1, 2]) seam(b, cell(hip, i, 0), [0.06, 0.12, 0.94, 0.88], 0.28, hullDeep);
  mark(b, '39', cell(hip, 3, 0), [0.5, 0.56], v(0, 0, -1), 1.4, white);
  b.lamp(24.8, 5.2, 27.0, 0.7, 0.55, 1.6, 0xffc94a);

  // Faldón lateral bajo empotrado a lo largo de la base exterior de los hombros.
  const skirt = body(b, [
    [6.6, [23.6, -3.35], [27.6, -3.4], [27.6, -3.95], [23.6, -3.95], [23.6, -3.35]],
    [18.0, [23.2, -3.35], [28.6, -3.45], [28.6, -3.95], [23.2, -3.95], [23.2, -3.35]],
    [30.0, [22.8, -3.35], [28.2, -3.45], [28.2, -3.95], [22.8, -3.95], [22.8, -3.35]],
    [40.6, [19.4, -3.35], [23.6, -3.45], [23.6, -3.95], [19.4, -3.95], [19.4, -3.35]],
  ], (_, k) => (k === 0 ? coal : k === 1 ? accent : dark), coal, accent);
  for (const i of [0, 1, 2]) patch(b, cell(skirt, i, 0), [0.1, 0.72, 0.9, 0.94], accent, 0.14);

  // 5. Popa: bloques laterales cerrados + rampa superior con rejilla + gran difusor Venturi central.
  b.both(hip[5][0], hip[5][1], hip[5][2], hip[5][3], 0x1c1e26);
  b.both(v(8.4, 11.8, 31.6), hip[5][0], hip[5][3], v(9.2, -4.0, 34.0), hullDeep);

  // Panza entre la proa y el difusor: faltaba y se veía el interior desde abajo.
  b.both(v(0, -4.0, 4.6), v(18.7, -4.0, 4.6), v(12.0, -4.0, 18.0), v(0, -4.0, 18.0), hullDark);
  b.both(v(0, -4.0, 18.0), v(12.0, -4.0, 18.0), v(10.0, -4.0, 26.0), v(0, -4.0, 26.0), hullDark);
  b.both(v(9.2, -4.0, 26.0), v(10.0, -4.0, 26.0), v(9.0, -4.0, 30.0), v(9.2, -3.9, 34.0), hullDark);

  // Rampa superior del vano central con rejilla de refrigeración sobre el techo del difusor.
  const upperDeck: Panel = [v(0, 12.2, 31.6), v(8.4, 11.9, 31.6), v(8.6, 5.4, 43.2), v(0, 5.6, 43.2)];
  b.both(...upperDeck, hull);
  slats(b, upperDeck, [0.12, 0.12, 0.88, 0.86], 6, false, hullDeep);
  seam(b, upperDeck, [0.06, 0.1, 0.92, 0.88], 0.28, hullLight);
  b.both(v(0, 5.6, 43.2), v(8.6, 5.4, 43.2), v(8.6, 4.4, 45.6), v(0, 4.6, 45.6), 0x1b1d24);

  // Gran difusor Venturi en U invertida ocupando todo el vano central entre ambos reactores.
  body(b, [
    [26.0, [0, -3.6], [8.6, -3.6], [9.2, -4.0], [8.6, -4.0], [8.0, -3.85], [0, -3.85]],
    [35.0, [0, -0.4], [8.5, -0.6], [9.2, -3.9], [8.6, -3.9], [7.9, -1.0], [0, -0.8]],
    [43.2, [0, 3.2], [8.4, 3.0], [9.2, -3.6], [8.5, -3.6], [7.8, 2.5], [0, 2.7]],
    [47.2, [0, 4.8, 0.0], [8.2, 4.5, -0.6], [9.0, -2.6, -2.2], [8.3, -2.6, -2.2], [7.6, 4.0, -0.6], [0, 4.2, 0.0]],
  ], (_, k) => (k === 0 ? hullDeep : k === 1 ? low : k === 2 ? metalDark : 0x0c0e15));
  // Borde trasero biselado del canal Venturi para dar grosor real al labio del difusor.
  b.both(v(0, 4.8, 47.2), v(8.2, 4.5, 46.6), v(7.6, 4.0, 46.6), v(0, 4.2, 47.2), 0x222630);
  b.both(v(8.2, 4.5, 46.6), v(9.0, -2.6, 45.0), v(8.3, -2.6, 45.0), v(7.6, 4.0, 46.6), 0x222630);

  // Cinco aletas verticales profundas siguiendo la rampa ascendente del difusor.
  slab(
    b,
    [v(0.24, -3.9, 27.0), v(0.24, -3.0, 45.2), v(0.24, 4.2, 47.0), v(0.24, -3.6, 27.0)],
    v(-0.48, 0, 0),
    [metal, metalDark, accent],
    true,
  );
  for (const [x, topY] of [[2.8, 4.1], [5.6, 3.95]] as const) {
    slab(
      b,
      [v(x, -3.9, 27.0), v(x, -2.9, 45.0), v(x, topY, 46.6), v(x, -3.6, 27.0)],
      v(-0.36, 0, 0),
      [metalDark, 0x14171f, metal],
    );
  }
  b.lamp(0, 4.5, 47.3, 3.0, 0.65, 0.4, 0xff3a2a, false);

  // 6. Pequeña cola de pato flotante ocupando el lugar de los antiguos montantes centrales.
  const ducktail: Panel = [
    v(0, 11.5, 34.0),
    v(0, 12.6, 39.4),
    v(8.6, 12.2, 39.6),
    v(8.6, 11.2, 34.6),
  ];
  slab(b, ducktail, v(0, -0.58, 0), [hull, hullDeep, accent]);
  patch(b, ducktail, [0.76, 0.04, 0.96, 0.96], accent, 0.14);
  for (let i = 0; i < 4; i++) patch(b, ducktail, [0.76, i / 4 + 0.04, 0.96, i / 4 + 0.12], coal, 0.2);

  // 7. Alerón trasero naciendo desde la pared vertical trasera del todo de ambos pontones.
  const sideMount: Panel = [
    v(21.4, 1.8, 41.2),
    v(19.9, 1.4, 46.6),
    v(20.6, 17.8, 52.0),
    v(21.2, 17.6, 45.6),
  ];
  slab(b, sideMount, v(-1.1, 0, 0), [hullDeep, coal, accent]);
  patch(b, sideMount, [0.16, 0.56, 0.88, 0.84], accent, 0.14);
  b.lamp(20.2, 17.6, 52.1, 0.65, 0.6, 0.7, 0xff3a2a);

  const plank: Panel = [
    v(0, 16.4, 44.4),
    v(0, 16.4, 51.2),
    v(20.4, 16.0, 51.8),
    v(20.6, 16.0, 46.0),
  ];
  slab(b, plank, v(0, -0.78, 0), [hull, hullDeep, hullLight]);
  seam(b, plank, [0.46, 0.08, 0.9, 0.92], 0.34, hullDeep);
  patch(b, plank, [0.9, 0, 0.99, 1], accent, 0.18);
  for (let i = 0; i < 5; i++) patch(b, plank, [0.9, i / 5 + 0.03, 0.99, i / 5 + 0.1], coal, 0.24);
  b.lamp(0, 16.0, 51.35, 9.2, 0.48, 0.42, 0xff3a2a, false);

  // Remates metálicos junto a las toberas y los dos reactores traseros.
  b.boxes(20.0, -0.6, 46.0, 0.8, 4.2, 1.0, metal);
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const OCELOTE: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };