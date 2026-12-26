import type { Random } from '../../generator/courseCode';
import { Vec3, lerp } from '../../math/vec3';
import type { BoneBuilder, Girth } from './boneBuilder';

/** Sitio y postura de un hueso: hacia la cabeza, hacia la izquierda y hacia arriba. */
export interface Stance { readonly at: Vec3; readonly ahead: Vec3; readonly left: Vec3; readonly up: Vec3 }
/** Punto visto desde un hueso: hacia delante, a la izquierda y hacia arriba. */
export const seat = ({ at, ahead, left, up }: Stance, a: number, l: number, u: number): Vec3 =>
  new Vec3().copy(at).addScaled(ahead, a).addScaled(left, l).addScaled(up, u);

/** Vértebra sobre la que descansa la calzada. @param k tamaño; @param length lo que ocupa a lo largo; @param half media calzada, y @param dip lo que baja su borde */
export function vertebraUnder(b: BoneBuilder, s: Stance, k: number, length: number, half: number, dip: number, tall: number, tail: boolean): void {
  const thick = 300 * k, deep = -70 - thick, reach = length * 0.42;
  // El cuerpo, en carrete.
  b.shaft([-1, -0.72, 0, 0.72, 1].map((t) => seat(s, t * reach, 0, deep)), [[thick * 0.86, thick * 0.9], [thick * 0.98, thick * 1.04], [thick * 0.7, thick * 0.74], [thick * 0.98, thick * 1.04], [thick * 0.86, thick * 0.9]], { sides: 14, broad: s.up, between: 2 });
  for (const side of [1, -1]) {
    // Las palas que sujetan el borde de la calzada.
    b.shaft([seat(s, 0, side * thick * 0.5, deep + thick * 0.35), seat(s, 0, side * half * 0.72, -dip * 0.7 - 105), seat(s, 0, side * (half + 40), -dip - 95)], [[length * 0.2, 60 * k + 20], [length * 0.24, 46], [length * 0.2, 34]], { broad: s.ahead, sides: 8, between: 3 });
    // La apófisis: una hoja que sube por fuera, abierta, como una valla de espinas.
    if (tall > 0) {
      const root = half + 128;
      b.shaft([seat(s, -20, side * (half + 20), -dip - 105), seat(s, -30, side * root, -dip - 20), seat(s, -70, side * (root + 60 + tall * 0.12), tall * 0.45), seat(s, -170, side * (root + 90 + tall * 0.42), tall)],
        [[86 * k, 44 * k], [92 * k, 36 * k], [74 * k, 26 * k], [20 * k, 12 * k]], { broad: s.ahead, sides: 7, between: 3 });
    }
    // Y la que sale de lado.
    b.shaft([seat(s, 0, side * thick * 0.7, deep), seat(s, -40 * k, side * (thick + 330 * k), deep - 40 * k), seat(s, -120 * k, side * (thick + 640 * k), deep - 190 * k)], [[120 * k, 70 * k], [96 * k, 40 * k], [44 * k, 20 * k]], { broad: s.ahead, sides: 7, between: 3 });
  }
  if (tail) b.shaft([seat(s, 0, 0, deep - thick * 0.7), seat(s, -90 * k, 0, deep - thick - 260 * k), seat(s, -260 * k, 0, deep - thick - 620 * k)], [[150 * k, 60 * k], [110 * k, 34 * k], [34 * k, 16 * k]], { broad: s.ahead, sides: 7, between: 3 });
}

/** Vértebra entera con su agujero, por el que cabe la calzada: `canal` es el semiancho y la altura del hueco, con el suelo en `at`. */
export function vertebraAround(b: BoneBuilder, s: Stance, [wide, high]: readonly [number, number], k: number): void {
  const thick = 560 * k, reach = 330 * k, deep = -90 - thick;
  b.shaft([-1, -0.7, 0, 0.7, 1].map((t) => seat(s, t * reach, 0, deep)), [[thick * 0.86, thick * 1.1], [thick, thick * 1.28], [thick * 0.76, thick * 0.96], [thick, thick * 1.28], [thick * 0.86, thick * 1.1]], { sides: 18, broad: s.up, between: 2 });
  for (const side of [1, -1]) {
    // El arco: dos pilares que se juntan arriba.
    b.shaft([seat(s, 0, side * (wide * 0.92 + 60 * k), deep + thick * 0.55), seat(s, 0, side * (wide + 150 * k), high * 0.25), seat(s, 0, side * (wide * 0.94 + 130 * k), high * 0.7), seat(s, -30 * k, side * wide * 0.5, high + 150 * k), seat(s, -50 * k, 0, high + 230 * k)],
      [[250 * k, 170 * k], [200 * k, 130 * k], [210 * k, 130 * k], [240 * k, 140 * k], [250 * k, 170 * k]], { broad: s.ahead, sides: 12, between: 4 });
    b.shaft([seat(s, 0, side * (wide + 160 * k), high * 0.42), seat(s, -120 * k, side * (wide + 700 * k), high * 0.62), seat(s, -340 * k, side * (wide + 1350 * k), high * 0.5)], [[230 * k, 100 * k], [190 * k, 64 * k], [60 * k, 30 * k]], { broad: s.ahead, sides: 9, between: 4 });
  }
  b.shaft([seat(s, -40 * k, 0, high + 180 * k), seat(s, -190 * k, 0, high + 800 * k), seat(s, -520 * k, 0, high + 1650 * k)], [[330 * k, 100 * k], [260 * k, 70 * k], [90 * k, 34 * k]], { broad: s.ahead, sides: 10, between: 4 });
}

/** Costilla: sale de la vértebra, se abre y baja hasta hundirse en el agua. `drop` es lo que hay de la calzada al agua. */
export function rib(b: BoneBuilder, s: Stance, side: number, wide: number, drop: number, k: number, snapped = 1): void {
  const at = (out: number, down: number, back = 0): Vec3 => seat({ ...s, up: new Vec3(0, 1, 0) }, -back, side * out * wide, -down * drop);
  const path = [at(230, 0.13), at(980, 0.155, 30), at(1720, 0.27, 90), at(2120, 0.47, 170), at(2190, 0.68, 240), at(1960, 0.88, 280), at(1560, 1.06, 290)];
  const girths: Girth[] = [[150, 96], [168, 92], [176, 88], [168, 84], [150, 78], [128, 70], [96, 58]];
  b.shaft(path, girths.map(([w, t]) => [w * k, t * k]), { broad: s.ahead, sides: 11, between: 6, snapped });
}

/** Aleta: brazo, antebrazo doble, muñeca y dedos, medio hundida. @param way hacia dónde sale, @param back hacia dónde se tumba */
export function flipper(b: BoneBuilder, shoulder: Vec3, way: Vec3, back: Vec3, sea: number, k: number, random: Random): void {
  const at = (out: number, aft: number, high: number): Vec3 => { const p = new Vec3().copy(shoulder).addScaled(way, out * k).addScaled(back, aft * k); p.y = sea + high * k; return p; };
  b.shaft([at(0, 0, 900), at(500, 120, 640), at(1150, 330, 420), at(1700, 520, 330)], [[330 * k, 260 * k], [230 * k, 180 * k], [220 * k, 170 * k], [330 * k, 220 * k]], { sides: 13, between: 5 });
  b.shaft([at(1790, 380, 300), at(2500, 560, 230), at(3150, 800, 170)], [[190 * k, 130 * k], [130 * k, 90 * k], [190 * k, 120 * k]], { sides: 10, between: 5 });
  b.shaft([at(1700, 740, 270), at(2350, 1010, 180), at(2960, 1240, 120)], [[170 * k, 110 * k], [110 * k, 80 * k], [170 * k, 110 * k]], { sides: 10, between: 5 });
  for (let i = 0; i < 7; i++) b.knob(at(3230 + 190 * (i % 2) + 40 * random(), 760 + i * 95, 90 + 60 * random()), (120 + 34 * random()) * k, new Vec3(1, 0.7, 1));
  // Dedos: falanges en fila, cada vez más cortas, que se van metiendo en el agua.
  for (let finger = 0; finger < 5; finger++) {
    const turn = lerp(-0.05, 0.62, finger / 4), count = [8, 9, 8, 6, 5][finger];
    let out = 3560, aft = 760 + finger * 150;
    for (let n = 0; n < count; n++) {
      const long = 430 * 0.9 ** n + 60, bend = turn + n * 0.075, to = [out + Math.cos(bend) * long, aft + Math.sin(bend) * long] as const, high = (m: number): number => 210 - (m * 230) / count, r = (92 * 0.9 ** n + 16) * k;
      b.shaft([at(out, aft, high(n)), at((out + to[0]) / 2, (aft + to[1]) / 2, high(n + 0.5) + 14), at(...to, high(n + 1))], [[r, r * 1.15], [r * 0.62, r * 0.7], [r, r * 1.1]], { sides: 8, between: 3 });
      out = to[0] + Math.cos(bend) * 46;
      aft = to[1] + Math.sin(bend) * 46;
    }
  }
}
