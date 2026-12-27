import * as exact from '../math/exact';
import { Vec3, clamp } from '../math/vec3';
import type { DrawnPoint } from './circuitBuilder';
import { loopProfile } from './circuitBuilder';

/** Separación entre dos puntos del trazo. */
const STEP = 40;

/** Meandro sobre un tramo: ondas enteras y lo que se aparta a cada lado. */
export interface Sway { readonly waves: number; readonly reach: number }

/** Paso de 0 a 1 sin tirones ni al empezar ni al acabar. */
const ease = (t: number): number => { const u = clamp(t, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };

/** Lo que tarda un muelle en cerrarse del todo, en radios, y lo que avanza cada paso al dibujarlo. */
const COIL_EASE = 2.7;
const COIL_STEP = 5;
/** De 0 a 1 a paso constante, menos al empezar y al acabar: así, en medio, el muelle se recorre sin torcer. */
const GLIDE_IN = 0.16;
const glide = (t: number): number => {
  const sum = (u: number): number => (u < GLIDE_IN ? (u * u) / (2 * GLIDE_IN) : u - GLIDE_IN / 2);
  return t < 0.5 ? sum(t) / (1 - GLIDE_IN) : 1 - sum(1 - t) / (1 - GLIDE_IN);
};

/**
 * Dibuja una pista en el aire como quien la recorre: recto, curva a un lado, o morro arriba o abajo. Sirve para lo que no se puede
 * decir en planta, como una rueda puesta de pie. Cada punto sale con su techo, y los tramos empalman sin esquinas.
 */
export class Pen {
  readonly points: DrawnPoint[] = [];
  readonly pos = new Vec3();
  readonly forward = new Vec3(1, 0, 0);
  readonly up = new Vec3(0, 1, 0);
  private readonly left = new Vec3(0, 0, -1);
  /** Lo recorrido al llegar a cada punto. */
  private readonly passed: number[] = [];

  constructor(x: number, y: number, z: number) { this.pos.set(x, y, z); }

  /** Lo recorrido desde el principio, meandros incluidos. */
  get drawn(): number {
    const { points, passed, pos } = this, last = points[points.length - 1];
    return last ? passed[passed.length - 1] + exact.hypot(pos.x - last.x, pos.y - last.y, pos.z - last.z) : 0;
  }
  /** Lo recorrido al llegar a una parte, de 0 a 1, del trozo que va del punto `from` al punto `to`. */
  along(from: number, to: number, part: number): number {
    const at = from + (to - from) * clamp(part, 0, 1), i = Math.min(this.passed.length - 2, Math.floor(at));
    return this.passed[i] + (this.passed[i + 1] - this.passed[i]) * (at - i);
  }
  private put(p: Vec3, up: Vec3): void {
    const { points, passed } = this, last = points[points.length - 1];
    passed.push(last ? passed[passed.length - 1] + exact.hypot(p.x - last.x, p.y - last.y, p.z - last.z) : 0);
    points.push({ x: p.x, y: p.y, z: p.z, up });
  }

  /** En planta, el centro de una curva de ese radio que empezase aquí: positivo si es a la izquierda. */
  pivot(radius: number): { readonly x: number; readonly z: number } { return { x: this.pos.x + this.left.x * radius, z: this.pos.z + this.left.z * radius }; }

  straight(length: number): this {
    const { x, y, z } = this.pos, steps = Math.max(1, Math.round(length / STEP));
    for (let i = 0; i < steps; i++) {
      const d = (length * i) / steps;
      this.put(new Vec3(x + this.forward.x * d, y + this.forward.y * d, z + this.forward.z * d), new Vec3().copy(this.up));
    }
    this.pos.addScaled(this.forward, length);
    return this;
  }

  /** Curva a un lado, sobre la propia calzada. @param angle en radianes, positivo a la izquierda */
  turn(radius: number, angle: number): this { return this.arc(radius, angle, this.left, false); }

  /** Curva hacia arriba, con ángulo positivo, o hacia abajo. */
  climb(radius: number, angle: number, sway?: Sway): this { return this.arc(radius, angle, this.up, true, sway); }

  /** Looping completo, en gota, que sale en la misma dirección apartado `shift` a la izquierda. */
  loop(radius: number, shift: number): this {
    const profile = loopProfile(radius), last = profile.length - 1, from = new Vec3().copy(this.pos), { forward, up, left } = this;
    const at = (k: number): Vec3 => new Vec3().copy(from).addScaled(forward, profile[k].along).addScaled(up, profile[k].y).addScaled(left, shift * ease(k / last));
    // El perfil viene mucho más fino que el trazo.
    const stride = Math.max(1, Math.floor((STEP * last) / ((Math.PI * 2 * radius) / 0.7)));
    for (let k = 0; k < last; k += stride) this.put(at(k), new Vec3().copy(up).scale(exact.cos(profile[k].turn)).addScaled(forward, -exact.sin(profile[k].turn)));
    this.pos.copy(at(last));
    return this;
  }

  /** Muelle puesto de pie: varias volteretas seguidas alrededor del mismo eje, cada una al lado de la anterior. Entra y sale como un looping, y se aparta `shift` a la izquierda entre todas. */
  coil(radius: number, turns: number, shift: number): this {
    const from = new Vec3().copy(this.pos), { forward, up, left } = this, easing = COIL_EASE * radius, whole = Math.PI * 2 * turns * radius + easing, steps = Math.round(whole / COIL_STEP), step = whole / steps, stride = Math.round(STEP / COIL_STEP);
    let along = 0, y = 0, turn = 0;
    const at = (part: number): Vec3 => new Vec3().copy(from).addScaled(forward, along).addScaled(up, y).addScaled(left, shift * glide(part));
    for (let i = 0; i < steps; i++) {
      if (i % stride === 0) this.put(at(i / steps), new Vec3().copy(up).scale(exact.cos(turn)).addScaled(forward, -exact.sin(turn)));
      const d = (i + 0.5) * step, half = (Math.min(1, d / easing, (whole - d) / easing) * step) / radius / 2;
      along += exact.cos(turn + half) * step;
      y += exact.sin(turn + half) * step;
      turn += half * 2;
    }
    y = 0;
    this.pos.copy(at(1));
    return this;
  }

  private arc(radius: number, angle: number, inward: Vec3, tips: boolean, sway?: Sway): this {
    const side = Math.sign(angle), size = Math.abs(angle), length = radius * size, steps = Math.max(1, Math.round(length / STEP));
    const from = new Vec3().copy(this.pos), ahead = new Vec3().copy(this.forward), toward = new Vec3().copy(inward).scale(side), aside = new Vec3().copy(this.left);
    const place = (t: number, out: Vec3): Vec3 => out.copy(from).addScaled(ahead, exact.sin(t * size) * radius).addScaled(toward, (1 - exact.cos(t * size)) * radius);
    const heading = (t: number, out: Vec3): Vec3 => out.set(0, 0, 0).addScaled(ahead, exact.cos(t * size)).addScaled(toward, exact.sin(t * size));
    const across = (t: number, out: Vec3): Vec3 => out.set(0, 0, 0).addScaled(toward, exact.cos(t * size)).addScaled(ahead, -exact.sin(t * size)).scale(side);
    for (let i = 0; i < steps; i++) {
      const t = i / steps, p = place(t, new Vec3());
      if (sway) p.addScaled(aside, exact.sin(t * sway.waves * Math.PI * 2) * ease(t * 6) * ease((1 - t) * 6) * sway.reach);
      this.put(p, tips ? across(t, new Vec3()) : new Vec3().copy(this.up));
    }
    place(1, this.pos);
    const turned = across(1, new Vec3());
    heading(1, this.forward);
    if (tips) this.up.copy(turned);
    else this.left.copy(turned);
    return this;
  }
}
