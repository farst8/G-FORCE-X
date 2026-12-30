import type * as THREE from 'three';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import { slats } from './decals';
import { body, cell, glazing, slab } from './forms';
import type { Panel } from './parts';
import { between, blend, darkNozzle, mark, patch, seam, shade } from './parts';
import type { Nozzle, ShipDesign } from './shipBuilder';
import { ShipBuilder, v } from './shipBuilder';

/** Cuatro reactores en fila (cotas exactas al original). */
const NOZZLES: readonly Nozzle[] = [
  { x: -13.4, y: 0, z: 43.6, radius: 3 },
  { x: 13.4, y: 0, z: 43.6, radius: 3 },
  { x: -4.5, y: 0, z: 43.6, radius: 3 },
  { x: 4.5, y: 0, z: 43.6, radius: 3 },
];

/** Rojo vivo que se enciende en amarillo hacia el morro (paleta original). */
const PAINT: Paint = { hull: 0xd21018, hullDeep: 0x7a080e, hullLight: 0xf6efec, accent: 0xffd21a };

/**
 * Gallo Mk.II: evolución deportiva y escultural del original. Afila la proa amarilla-roja en un
 * pico con splitter inferior, mantiene el parabrisas panorámico corrido y las tomas laterales 3D,
 * transforma la cresta en un diseño escalonado de tres picos con admisión frontal, añade espolones
 * bajos en los costados y «plumas de cola» en doble plano flanqueando el foso trasero con difusor.
 */
function build(livery: Paint): THREE.BufferGeometry {
  const b = new ShipBuilder(), { hull, hullDeep, hullLight, accent } = livery;
  const { metal, metalDark, dark, hullDark } = PALETTE;
  const lit = shade(hull, 1.16), low = shade(hullDeep, 0.72), flame = (t: number): number => blend(accent, hull, t);

  // 1. Casco principal en cuña con proa afilada en pico y degradado amarillo-rojo.
  const heat = [0, 0.06, 0.22, 0.44, 0.68, 0.88, 1];
  const rows = body(b, [
    [-42.4, [0, -0.8], [5.0, -0.8], [6.2, -1.2], [5.8, -2.0], [0, -2.0]],
    [-37.5, [0, 0.7], [10.4, 0.8], [16.4, 0.8], [17.4, -3.2], [0, -3.4]],
    [-33.0, [0, 2.0], [11.8, 1.9], [17.8, 1.5], [19.0, -4.0], [0, -4.0]],
    [-26.0, [0, 4.2], [13.6, 4.0], [19.2, 2.6], [20.8, -4.0], [0, -4.0]],
    [-18.5, [0, 6.8], [15.4, 6.6], [20.4, 4.0], [22.4, -4.0], [0, -4.0]],
    [2.0, [0, 11.4], [12.8, 10.9], [21.6, 4.8], [23.6, -4.0], [0, -4.0]],
    [22.0, [0, 11.2], [12.6, 10.8], [21.0, 4.8], [22.8, -4.0], [0, -4.0]],
  ], (i, k) => (k === 3 ? hullDark : shade(flame(heat[i]), k === 0 ? 1.06 : k === 1 ? 0.96 : 0.8)), 0x17181c);

  // Splitter inferior oscuro pegado a la panza del pico delantero.
  slab(
    b,
    [v(0, -2.0, -43.0), v(6.0, -2.0, -42.2), v(15.6, -3.4, -36.4), v(0, -3.4, -36.4)],
    v(0, -0.5, 0),
    [dark, hullDark, accent],
  );

  // Mejillas frontales biseladas con faros LED rasgados y detalle oscuro.
  b.both(v(6.2, -1.2, -42.4), v(16.4, 0.8, -37.5), v(17.4, -3.2, -37.5), v(5.8, -2.0, -42.4), hullDeep);
  b.lamp(12.2, -0.8, -39.7, 2.4, 0.85, 0.7, 0xfff2c8);
  b.lamp(15.6, -1.0, -38.2, 1.4, 0.65, 0.7, 0xffd21a);

  // Dorsales '55' y juntas del capó en degradado.
  mark(b, '55', cell(rows, 3, 0), [0.46, 0], v(-1, 0, 0), 1.0, hullDeep, [1]);
  mark(b, '55', [rows[5][2], rows[6][2], rows[6][3], rows[5][3]], [0.5, 0.52], v(0, 0, -1), 1.75, hullLight);
  for (const i of [1, 2, 3]) seam(b, cell(rows, i, 0), [0.12, 0.08, 0.9, 0.9], 0.26, shade(flame(heat[i]), 0.7));

  // Espolones aerodinámicos bajos saliendo de los flancos del casco.
  const spur: Panel = [
    v(21.4, -2.0, -1.0),
    v(24.8, -2.8, 12.0),
    v(24.5, -2.9, 20.5),
    v(21.6, -2.2, 20.5),
  ];
  slab(b, spur, v(0, -0.65, 0), [hullDeep, low, accent]);
  patch(b, spur, [0.35, 0.1, 0.88, 0.34], accent, 0.14);

  // 2. Parabrisas frontal en cristal con ambos laterales cerrados como carrocería sólida.
  glazing(b, [
    [-18.5, [0, 7.1], [7.8, 7.05], [14.8, 6.75]],
    [-8.25, [0, 10.1], [7.4, 9.9], [13.5, 9.35]],
    [2.0, [0, 11.95], [6.8, 11.75], [12.6, 11.15]],
  ], { tint: 0x26409c, frame: 0x201a22, posts: [1] });
  b.beam(v(5.6, 7.05, -18.4), v(5.6, 9.95, -8.25), 0.45, 0.38, 0x201a22, 0x201a22);
  b.beam(v(5.6, 9.95, -8.25), v(5.6, 11.8, 1.9), 0.45, 0.38, 0x201a22, 0x201a22);
  body(b, [
    [-18.5, [14.8, 6.75], [15.5, 6.7], [20.4, 4.05]],
    [-8.25, [13.5, 9.35], [14.3, 9.25], [21.0, 4.45]],
    [2.0, [12.6, 11.15], [13.2, 11.0], [21.6, 4.85]],
  ], (i, k) => (k === 0 ? shade(flame(i === 0 ? 0.72 : 0.94), 1.06) : shade(flame(i === 0 ? 0.76 : 0.96), 0.94)), undefined, hullDeep);

  // 3. Tomas de aire laterales rebajadas y perfiladas, fundidas en cuña hacia los lomos traseros.
  const scoop = body(b, [
    [2.4, [12.8, 10.9], [16.0, 11.2], [19.4, 8.2], [21.4, 5.0]],
    [11.8, [12.7, 10.9], [16.2, 11.6], [19.8, 8.4], [21.3, 4.8]],
    [22.0, [12.6, 10.8], [14.4, 10.2], [18.6, 6.8], [21.0, 4.8]],
  ], (i, k) => (k === 2 ? hullDeep : k ? (i ? hull : lit) : lit));
  // Boca delantera rasante con fondo oscuro, labio claro y tres lamas metálicas finas.
  b.both(scoop[0][0], scoop[0][1], scoop[0][2], scoop[0][3], 0x121317);
  b.beam(scoop[0][0], scoop[0][1], 0.3, 0.35, accent, accent);
  b.beam(scoop[0][1], scoop[0][2], 0.3, 0.35, hullLight, hullLight);
  for (let i = 0; i < 3; i++) {
    const t = (i + 0.5) / 3, p = between(scoop[0][0], scoop[0][3], t), q = between(scoop[0][1], scoop[0][2], t);
    b.beam(v(p.x, p.y, 2.3), v(q.x, q.y, 2.3), 0.34, 0.45, metalDark, metal);
  }
  // Cierre trasero afilado y detalle blanco-amarillo siguiendo la caída del carenado.
  b.both(scoop[2][0], scoop[2][1], scoop[2][2], scoop[2][3], hullDeep);
  patch(b, cell(scoop, 0, 1), [0.16, 0.14, 0.86, 0.38], hullLight, 0.14);
  patch(b, cell(scoop, 1, 0), [0.14, 0.18, 0.78, 0.42], accent, 0.14);

  // 4. Cresta de gallo Mk.II: carena base más fina con admisión frontal + aleta dorsal continua.
  const crestBase = body(b, [
    [2.2, [0, 14.8], [1.9, 14.6], [3.5, 11.3], [0, 11.3]],
    [13.0, [0, 15.0], [1.8, 14.8], [3.4, 11.2], [0, 11.2]],
    [22.0, [0, 13.4], [1.4, 13.2], [3.3, 11.1], [0, 11.1]],
  ], (i, k) => (k === 0 ? lit : k === 1 ? (i ? hullDeep : hull) : low), 0x14161b, hullDeep);
  // Lamas frontales en la admisión de la base de la cresta.
  for (let i = 0; i < 3; i++) {
    b.boxes(0, 12.1 + i * 0.9, 2.05, 4.4 - i * 0.6, 0.28, 0.5, i === 1 ? accent : hull);
  }
  mark(b, '55', cell(crestBase, 0, 1), [0.5, 0.5], v(0, 0, -1), 0.82, hullLight);

  // Aleta dorsal única y más fina (fusionando los tres picos en un perfil continuo con copete delantero).
  const dorsalFin = [
    v(0.55, 13.8, 2.6),
    v(0.55, 23.0, 1.2),
    v(0.55, 22.0, 10.6),
    v(0.55, 17.6, 23.2),
    v(0.55, 11.2, 22.0),
  ];
  slab(b, dorsalFin, v(-1.1, 0, 0), [hull, hull, accent], true);
  // Franja luminosa a lo largo del costado de la aleta y piloto trasero en el borde de salida.
  for (const x of [0.62, -0.62]) {
    b.quad(v(x, 19.6, 2.6), v(x, 20.6, 2.4), v(x, 17.4, 21.8), v(x, 16.4, 21.6), hullLight);
  }
  b.lamp(0, 17.2, 23.3, 0.95, 0.6, 0.45, 0xff3a2a, false);

  // 5. Foso trasero con rejilla entre dos lomos esculpidos (aristas alineadas con rows en z = 22.0 para cerrar el hueco lateral).
  const pit = body(b, [
    [22.0, [0, 6.3], [11.0, 6.2], [12.6, 10.8], [21.0, 4.8], [22.8, -4.0], [0, -4.0]],
    [41.2, [0, 6.0], [10.9, 5.9], [11.2, 6.2], [17.8, 2.0], [19.1, -4.0], [0, -4.0]],
  ], (_, k) => (k === 4 ? hullDark : k === 3 ? hullDeep : k === 2 ? hullLight : k ? low : hull), undefined, 0x202228);
  b.both(v(0, 11.2, 21.98), v(12.6, 10.8, 21.98), v(11.0, 6.2, 21.98), v(0, 6.3, 21.98), hullDeep);
  b.boxes(0, 9.2, 22.0, 22.0, 0.6, 0.5, hullLight);
  slats(b, cell(pit, 0, 0), [0.16, 0, 0.94, 0.58], 6, false, hullDeep);
  for (const [u0, w0, u1, w1] of [[0.12, 0, 0.3, 0.6], [0.3, 0, 0.62, 0.24], [0.74, 0.3, 0.86, 1]] as const) {
    patch(b, cell(pit, 0, 2), [u0, w0, u1, w1], hull, 0.18);
  }
  patch(b, cell(pit, 0, 3), [0.06, 0, 0.62, 0.5], hullLight, 0.18);
  patch(b, cell(pit, 0, 3), [0.74, 0, 0.9, 1], hullLight, 0.18);

  // Minicola de pato (labio trasero) al final del foso con barra de freno.
  slab(
    b,
    [v(0, 6.0, 38.2), v(11.0, 5.9, 38.2), v(11.0, 7.2, 41.8), v(0, 7.4, 41.8)],
    v(0, -0.75, 0),
    [hull, hullDeep, accent],
  );
  b.lamp(0, 6.8, 41.9, 16.0, 0.55, 0.45, 0xff3a2a);

  // 6. «Plumas de cola»: doble par de aletas barridas saliendo sólidamente de los lomos traseros.
  const featherTop: Panel = [
    v(14.8, 8.2, 22.4),
    v(13.2, 4.6, 39.8),
    v(22.6, 16.4, 43.2),
    v(22.2, 15.8, 34.4),
  ];
  slab(b, featherTop, v(-1.0, 0.2, 0), [hull, hullDeep, accent]);
  patch(b, featherTop, [0.22, 0.62, 0.86, 0.84], hullLight, 0.16);
  b.lamp(22.4, 16.0, 43.2, 0.65, 0.6, 0.7, 0xff3a2a);

  const featherLow: Panel = [
    v(18.6, 3.8, 25.0),
    v(17.4, 2.2, 40.2),
    v(24.4, 7.6, 42.4),
    v(24.2, 7.4, 34.0),
  ];
  slab(b, featherLow, v(0, -0.75, 0), [lit, hullDeep, accent]);
  patch(b, featherLow, [0.25, 0.16, 0.85, 0.42], accent, 0.16);

  // 7. Remate trasero, difusor inferior con aletas entre escapes y los cuatro reactores en fila.
  for (let i = 0; i < 2; i++) b.boxes(0, 4.0 + i * 1.0, 41.4, 25 - i * 4, 0.4, 0.6, i ? metal : metalDark);
  b.boxes(9.0, 0, 41.4, 0.8, 7.0, 0.6, dark);
  b.boxes(0, -3.7, 41.8, 35.0, 0.6, 2.4, 0x181a20);
  for (const x of [0, 9.0, 17.4]) {
    b.boxes(x, -2.9, 42.2, 0.48, 1.9, 2.2, x === 0 ? metal : metalDark);
  }
  for (const { x, y, z, radius } of NOZZLES) darkNozzle(b, x, y, z, radius);
  return b.finish();
}

export const GALLO: ShipDesign = { nozzles: NOZZLES, paint: PAINT, build };