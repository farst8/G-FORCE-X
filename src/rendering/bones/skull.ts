import { Vec3, lerp } from '../../math/vec3';
import type { BoneBuilder } from './boneBuilder';
import type { Stance } from './skeleton';
import { seat } from './skeleton';

/**
 * La calavera, de la nuca al hocico, contada desde el filo por el que se salta: a cada distancia, semiancho, altura del techo y altura
 * a la que acaban los lados. Hasta la quijada bajan por debajo de la calzada; de ahí en adelante es la mandíbula de arriba, abierta.
 */
const VAULT = [
  [-1850, 660, 640, -230], [-1500, 930, 960, -260], [-1000, 1130, 1210, -260], [-560, 1130, 1300, -200], [-240, 1060, 1270, 90], [200, 960, 1200, 370], [700, 830, 1210, 560], [1200, 680, 1270, 730], [1700, 500, 1330, 870], [2050, 300, 1310, 960], [2180, 110, 1220, 1020],
] as const;
const THICK = 95;

/** Cuencas y ventanas del cráneo: dónde, a qué altura, y sus radios a lo largo y a lo alto. Van a los dos lados. */
const HOLES = [
  { a: -690, h: 560, long: 380, tall: 300 }, { a: -1390, h: 470, long: 200, tall: 250 }, { a: 130, h: 810, long: 210, tall: 150 },
] as const;
export const EYE = { a: -690, h: 560, l: 1040 } as const;
/** Narices: arriba, a cada lado del hocico. */
const NOSTRIL = { a: 1330, l: 300, long: 230, wide: 120 } as const;

const profile = (a: number): readonly [number, number, number] => {
  const i = Math.max(1, VAULT.findIndex(([at]) => at >= a)), p = VAULT[i - 1], q = VAULT[i], t = (a - p[0]) / (q[0] - p[0]), u = t * t * (3 - 2 * t);
  return [lerp(p[1], q[1], u), lerp(p[2], q[2], u), lerp(p[3], q[3], u)];
};
const FROM = VAULT[0][0], TO = VAULT[VAULT.length - 1][0];

/** Diente curvado hacia atrás. */
function tooth(b: BoneBuilder, s: Stance, [a, l, h]: readonly [number, number, number], long: number, side: number, up: number): void {
  const r = long * 0.17;
  b.shaft([seat(s, a, side * l, h), seat(s, a + long * 0.08, side * (l + long * 0.04), h + up * long * 0.5), seat(s, a - long * 0.16, side * (l - long * 0.05), h + up * long)], [[r, r * 0.8], [r * 0.74, r * 0.6], [r * 0.08, r * 0.08]], { broad: s.ahead, sides: 8, rough: 0.03, between: 3 });
}

/** Levanta la calavera con la boca abierta. La calzada la atraviesa y sale por entre los dientes. @param s el filo, con la cabeza a nivel */
export function skull(b: BoneBuilder, s: Stance): void {
  const around = (thin: number) => (u: number, v: number): Vec3 => {
    const a = lerp(FROM, TO, v), [wide, top, low] = profile(a), turn = u * Math.PI, sin = Math.sin(turn), cos = Math.cos(turn);
    // Más cuadrada que redonda, con una quilla en medio.
    const l = Math.sign(cos) * Math.abs(cos) ** 0.72 * (wide - thin), keel = 46 * Math.exp(-((cos / 0.12) ** 2));
    return seat(s, a, l, low + (top - thin - low) * sin ** 0.8 + (thin ? 0 : keel));
  };
  const local = (x: number, y: number, z: number): readonly [number, number, number] => { const d = new Vec3(x, y, z).addScaled(s.at, -1); return [d.dot(s.ahead), d.dot(s.left), d.dot(s.up)]; };
  const solid = (x: number, y: number, z: number): boolean => {
    const [a, l, h] = local(x, y, z), [, top] = profile(Math.min(TO, Math.max(FROM, a)));
    if (HOLES.some((o) => ((a - o.a) / o.long) ** 2 + ((h - o.h) / o.tall) ** 2 < 1 && Math.abs(l) > 420)) return false;
    return !(h > top - 160 && ((a - NOSTRIL.a) / NOSTRIL.long) ** 2 + ((Math.abs(l) - NOSTRIL.l) / NOSTRIL.wide) ** 2 < 1);
  };
  const outer = around(0);
  b.shell(80, 150, outer, around(THICK), solid);
  /** El punto de la lámina que queda a esa altura, de ese lado. */
  const onSide = (a: number, h: number, side: number): Vec3 => {
    const v = (a - FROM) / (TO - FROM), high = (u: number): number => new Vec3().subVectors(outer(u, v), s.at).dot(s.up);
    let lo = 0, hi = 0.5;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (high(mid) < h) lo = mid; else hi = mid; }
    return outer(side > 0 ? lo : 1 - lo, v);
  };

  /** Y el que queda a esa distancia del centro, por arriba. */
  const onTop = (a: number, l: number): Vec3 => {
    const v = (a - FROM) / (TO - FROM), aside = (u: number): number => new Vec3().subVectors(outer(u, v), s.at).dot(s.left);
    let lo = 0, hi = 1;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (aside(mid) > l) lo = mid; else hi = mid; }
    return outer(lo, v);
  };
  for (const side of [1, -1]) {
    // Rebordes de las cuencas: tapan el corte de la lámina.
    for (const { a, h, long, tall } of HOLES) {
      const ring = Array.from({ length: 17 }, (_, i): Vec3 => {
        const t = (i / 16) * Math.PI * 2;
        return onSide(a + Math.cos(t) * long, h + Math.sin(t) * tall, side).addScaled(s.left, -side * THICK * 0.5);
      });
      b.shaft(ring, ring.map(() => [62 + long * 0.08, 74] as const), { sides: 10, between: 2, rough: 0.12, broad: s.left });
    }
    const nostril = Array.from({ length: 13 }, (_, i): Vec3 => { const t = (i / 12) * Math.PI * 2; return onTop(NOSTRIL.a + Math.cos(t) * NOSTRIL.long, side * (NOSTRIL.l + Math.sin(t) * NOSTRIL.wide)).addScaled(s.up, -THICK * 0.45); });
    b.shaft(nostril, nostril.map(() => [66, 46] as const), { sides: 9, between: 2, rough: 0.1, broad: s.up });
    // Arco de la mejilla, desde detrás del ojo hasta la mandíbula de arriba.
    b.shaft([seat(s, -1320, side * 1130, 70), seat(s, -900, side * 1270, 60), seat(s, -420, side * 1230, 130), seat(s, 60, side * 1040, 330)], [[120, 70], [96, 62], [110, 70], [120, 80]], { sides: 9, between: 5 });
    // Cuernos echados hacia atrás.
    b.shaft([seat(s, -1240, side * 700, 880), seat(s, -1650, side * 960, 1330), seat(s, -2300, side * 1230, 1620), seat(s, -3100, side * 1330, 1660), seat(s, -3750, side * 1240, 1480)], [[230, 220], [190, 180], [140, 130], [84, 78], [16, 16]], { sides: 12, between: 6, rough: 0.13 });
    b.shaft([seat(s, -1500, side * 900, 520), seat(s, -1950, side * 1330, 640), seat(s, -2600, side * 1640, 600)], [[130, 120], [96, 90], [14, 14]], { sides: 9, between: 5, rough: 0.12 });
    // Mandíbula de abajo: cuelga de detrás de la mejilla y pasa por debajo del vuelo.
    b.shaft([seat(s, -1160, side * 1180, 60), seat(s, -900, side * 1230, -330), seat(s, -300, side * 1180, -640), seat(s, 600, side * 960, -890), seat(s, 1350, side * 660, -1020), seat(s, 1950, side * 300, -1080), seat(s, 2120, 0, -1090)],
      [[190, 90], [290, 100], [230, 105], [190, 105], [170, 110], [160, 120], [150, 130]], { sides: 12, between: 6 });
    for (let i = 0; i < 13; i++) {
      const t = i / 12, a = lerp(-40, 1900, t), [wide, , low] = profile(a), long = lerp(330, 430, Math.sin(t * Math.PI)) * (i % 3 === 1 ? 0.72 : 1);
      tooth(b, s, [a, wide * 0.965 - 20, low + 40], long, side, -1);
    }
    for (let i = 0; i < 11; i++) {
      const t = i / 10, a = lerp(-60, 1900, t), long = lerp(250, 330, Math.sin(t * Math.PI)) * (i % 3 === 2 ? 0.7 : 1), jaw = lerp(1110, 320, t ** 1.35), high = lerp(-560, -960, t ** 0.7);
      tooth(b, s, [a, jaw, high], long, side, 1);
    }
  }
  // Colmillos de la punta.
  for (const side of [1, -1]) tooth(b, s, [2060, 210, 1000], 560, side, -1);
}
