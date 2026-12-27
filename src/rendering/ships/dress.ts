import type { Color } from 'three';
import { seededRandom } from '../../math/random';
import type { Panel, QuadSoup } from './refine';

/**
 * Piezas en relieve para las naves vistas de cerca: planchas atornilladas, registros, rejillas, nervios y, a popa, maquinaria. Salen solas
 * de cada diseño: se buscan las planchas grandes que no tienen nada encima, ni pintado ni apoyado, y se reparten por el hueco. Llevan
 * el color de la plancha donde van, así que el dibujo y la librea de cada nave se siguen leyendo igual.
 */

/** Recibe cada triángulo: coordenadas, normales, de qué cuadrilátero toma el color, cuánto se aclara y, si no es el de la plancha, su color. */
export type Trim = (points: Float64Array, normals: Float64Array, quad: number, bright: number, color: Color | null) => void;

export interface Metals { readonly light: Color; readonly mid: Color; readonly dark: Color; readonly black: Color }

/** Lado de las casillas con que se mira qué parte de una plancha está libre, y lo que se deja sin tocar junto a otra pieza. */
const CELL = 0.42;
const CLEAR = 0.34;
/** Lo que puede sobresalir una pieza de al lado para contar como apoyada en la plancha, y a partir de dónde una de enfrente la tapa. */
const REACH = 2.4;
const HIDDEN = 4.5;
/** Hueco y plancha más pequeños que se visten. */
const LEAST = 1.15;
const LEAST_AREA = 4.2;
/** Una plancha más torcida que esto no lleva nada: las piezas no asentarían. */
const TWIST = 1.1;

type Point = readonly [s: number, t: number];

export function dress(panels: readonly Panel[], soups: readonly QuadSoup[], dressable: (quad: number) => boolean, metals: Metals, emit: Trim): void {
  const all = soups.reduce((sum, { positions }) => sum + positions.length / 18, 0), quads = new Float64Array(all * 12), middle = new Float64Array(all * 4);
  let n = 0;
  for (const { positions: p } of soups) for (let i = 0; i < p.length; i += 18, n++) {
    for (let k = 0; k < 3; k++) { quads[n * 12 + k] = p[i + k]; quads[n * 12 + 3 + k] = p[i + 3 + k]; quads[n * 12 + 6 + k] = p[i + 6 + k]; quads[n * 12 + 9 + k] = p[i + 15 + k]; }
    let far = 0;
    for (let k = 0; k < 3; k++) middle[n * 4 + k] = (quads[n * 12 + k] + quads[n * 12 + 3 + k] + quads[n * 12 + 6 + k] + quads[n * 12 + 9 + k]) / 4;
    for (let c = 0; c < 4; c++) {
      const dx = quads[n * 12 + c * 3] - middle[n * 4], dy = quads[n * 12 + c * 3 + 1] - middle[n * 4 + 1], dz = quads[n * 12 + c * 3 + 2] - middle[n * 4 + 2];
      far = Math.max(far, dx * dx + dy * dy + dz * dz);
    }
    middle[n * 4 + 3] = Math.sqrt(far);
  }
  for (const panel of panels) if (dressable(panel.quad)) new Cladding(panel, quads, middle, metals, emit).fill();
}

/** Una plancha y lo que se le pone. Las de babor se trabajan en espejo, para que la nave salga igual por los dos lados. */
class Cladding {
  private readonly p = new Float64Array(12);
  private readonly shade = new Float64Array(12);
  private readonly side: 1 | -1;
  private readonly wide: number;
  private readonly tall: number;
  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;
  /** Lo que la plancha torcida se aparta de la superficie sobre la que se reparten las piezas. */
  private readonly slack: number;
  private readonly fits: boolean;
  private readonly random: () => number;
  private readonly points = new Float64Array(9);
  private readonly normals = new Float64Array(9);

  constructor(private readonly panel: Panel, private readonly quads: Float64Array, private readonly middle: Float64Array, private readonly metals: Metals, private readonly emit: Trim) {
    const { corners, normals } = panel;
    this.side = corners[0] + corners[3] + corners[6] + corners[9] < -0.04 ? -1 : 1;
    for (let c = 0; c < 4; c++) {
      const from = (this.side < 0 ? (4 - c) % 4 : c) * 3;
      for (let k = 0; k < 3; k++) {
        const flip = k === 0 ? this.side : 1;
        this.p[c * 3 + k] = corners[from + k] * flip;
        this.shade[c * 3 + k] = normals[from + k] * flip;
      }
    }
    const p = this.p, gap = (a: number, b: number): number => Math.sqrt((p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2);
    this.wide = (gap(0, 3) + gap(9, 6)) / 2;
    this.tall = (gap(3, 6) + gap(0, 9)) / 2;
    const ax = p[6] - p[0], ay = p[7] - p[1], az = p[8] - p[2], bx = p[9] - p[3], by = p[10] - p[4], bz = p[11] - p[5];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, size = Math.sqrt(x * x + y * y + z * z) || 1;
    this.nx = x / size; this.ny = y / size; this.nz = z / size;
    const twist = Math.abs((p[3] - p[0]) * this.nx + (p[4] - p[1]) * this.ny + (p[5] - p[2]) * this.nz) * 2;
    this.slack = twist / 4;
    // Las que miran al suelo no se ven nunca.
    this.fits = Math.min(this.wide, this.tall) > LEAST && size / 2 > LEAST_AREA && twist < TWIST && this.ny > -0.35;
    const seed = (value: number): number => Math.round(value * 8);
    this.random = seededRandom((seed(p[0] + p[6]) * 73856093) ^ (seed(p[1] + p[7]) * 19349663) ^ (seed(p[2] + p[8]) * 83492791));
  }

  fill(): void {
    if (!this.fits) return;
    const nx = Math.min(44, Math.max(3, Math.ceil(this.wide / CELL))), ny = Math.min(44, Math.max(3, Math.ceil(this.tall / CELL))), taken = this.occupied(nx, ny);
    if (!taken) return;
    const aft = this.nz > 0.6 && this.dim();
    for (let turn = 0; turn < 5; turn++) {
      const box = largest(taken, nx, ny, this.wide / nx, this.tall / ny);
      if (!box) return;
      const [i0, j0, i1, j1] = box, w = ((i1 - i0) / nx) * this.wide, h = ((j1 - j0) / ny) * this.tall;
      if (Math.min(w, h) < (aft ? 0.8 : LEAST) || w * h < 2) return;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) taken[j * nx + i] = 1;
      this.share(i0 / nx, j0 / ny, i1 / nx, j1 / ny, aft);
    }
  }

  private dim(): boolean { return this.panel.light < 0.09; }

  /** Qué casillas tienen algo pintado, apoyado o clavado; null si la plancha queda tapada por otra pieza. */
  private occupied(nx: number, ny: number): Uint8Array | null {
    const { p, quads, middle } = this, taken = new Uint8Array(nx * ny), total = middle.length / 4;
    const cx = (p[0] + p[3] + p[6] + p[9]) / 4, cy = (p[1] + p[4] + p[7] + p[10]) / 4, cz = (p[2] + p[5] + p[8] + p[11]) / 4;
    const reach = Math.max(Math.sqrt((p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2), Math.sqrt((p[3] - cx) ** 2 + (p[4] - cy) ** 2 + (p[5] - cz) ** 2), Math.sqrt((p[6] - cx) ** 2 + (p[7] - cy) ** 2 + (p[8] - cz) ** 2), Math.sqrt((p[9] - cx) ** 2 + (p[10] - cy) ** 2 + (p[11] - cz) ** 2));
    // Ejes de la plancha: a lo ancho y a lo alto, con el origen en su centro.
    let ux = p[3] - p[0] + p[6] - p[9], uy = p[4] - p[1] + p[7] - p[10], uz = p[5] - p[2] + p[8] - p[11];
    const lean = ux * this.nx + uy * this.ny + uz * this.nz;
    ux -= lean * this.nx; uy -= lean * this.ny; uz -= lean * this.nz;
    const long = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= long; uy /= long; uz /= long;
    const vx = this.ny * uz - this.nz * uy, vy = this.nz * ux - this.nx * uz, vz = this.nx * uy - this.ny * ux;
    const cells = new Float64Array(nx * ny * 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const s = (i + 0.5) / nx, t = (j + 0.5) / ny, a = (1 - s) * (1 - t), b = s * (1 - t), c = s * t, d = (1 - s) * t;
      const x = p[0] * a + p[3] * b + p[6] * c + p[9] * d - cx, y = p[1] * a + p[4] * b + p[7] * c + p[10] * d - cy, z = p[2] * a + p[5] * b + p[8] * c + p[11] * d - cz;
      cells[(j * nx + i) * 2] = x * ux + y * uy + z * uz;
      cells[(j * nx + i) * 2 + 1] = x * vx + y * vy + z * vz;
    }
    // Entre qué valores queda cada columna y cada fila, para saltárselas enteras.
    const spans = new Float64Array((nx + ny) * 2);
    for (let i = 0; i < nx; i++) { const a = cells[i * 2], b = cells[((ny - 1) * nx + i) * 2]; spans[i * 2] = Math.min(a, b) - CLEAR; spans[i * 2 + 1] = Math.max(a, b) + CLEAR; }
    for (let j = 0; j < ny; j++) { const a = cells[j * nx * 2 + 1], b = cells[(j * nx + nx - 1) * 2 + 1], k = (nx + j) * 2; spans[k] = Math.min(a, b) - CLEAR; spans[k + 1] = Math.max(a, b) + CLEAR; }
    const U = new Float64Array(4), V = new Float64Array(4), H = new Float64Array(4), own = this.panel.quad;
    for (let q = 0; q < total; q++) {
      if (q === own) continue;
      const mx = middle[q * 4] * this.side - cx, my = middle[q * 4 + 1] - cy, mz = middle[q * 4 + 2] - cz, r = middle[q * 4 + 3], up = mx * this.nx + my * this.ny + mz * this.nz;
      if (up < -r - 0.1 || up > r + HIDDEN || mx * mx + my * my + mz * mz > (reach + r + HIDDEN) ** 2) continue;
      let lowU = 1e9, highU = -1e9, lowV = 1e9, highV = -1e9, low = 1e9, high = -1e9;
      for (let c = 0; c < 4; c++) {
        const x = quads[q * 12 + c * 3] * this.side - cx, y = quads[q * 12 + c * 3 + 1] - cy, z = quads[q * 12 + c * 3 + 2] - cz;
        U[c] = x * ux + y * uy + z * uz; V[c] = x * vx + y * vy + z * vz; H[c] = x * this.nx + y * this.ny + z * this.nz;
        lowU = Math.min(lowU, U[c]); highU = Math.max(highU, U[c]); lowV = Math.min(lowV, V[c]); highV = Math.max(highV, V[c]); low = Math.min(low, H[c]); high = Math.max(high, H[c]);
      }
      if (high < -0.08 - this.slack || low > HIDDEN) continue;
      // De frente y encima del centro: la plancha está dentro de otra pieza o tapada por ella.
      if (low > 0.5 && lowU < 0 && highU > 0 && lowV < 0 && highV > 0 && (inside(U, V, H, 0, 1, 2, 0, 0) !== null || inside(U, V, H, 0, 2, 3, 0, 0) !== null)) return null;
      if (low > REACH) continue;
      let i0 = 0, i1 = nx;
      while (i0 < i1 && (spans[i0 * 2] > highU || spans[i0 * 2 + 1] < lowU)) i0++;
      while (i1 > i0 && (spans[i1 * 2 - 2] > highU || spans[i1 * 2 - 1] < lowU)) i1--;
      if (i0 === i1) continue;
      for (let j = 0; j < ny; j++) {
        if (spans[(nx + j) * 2] > highV || spans[(nx + j) * 2 + 1] < lowV) continue;
        for (let i = j * nx + i0; i < j * nx + i1; i++) {
          if (taken[i]) continue;
          const u = cells[i * 2], w = cells[i * 2 + 1];
          if (u < lowU - CLEAR || u > highU + CLEAR || w < lowV - CLEAR || w > highV + CLEAR) continue;
          const over = inside(U, V, H, 0, 1, 2, u, w) ?? inside(U, V, H, 0, 2, 3, u, w);
          if (over !== null ? over > -0.08 - this.slack && over < REACH : close(U, V, H, u, w, this.slack)) taken[i] = 1;
        }
      }
    }
    return taken;
  }

  /** Reparte un hueco: lo parte mientras sea grande y pone una pieza en cada trozo. */
  private share(s0: number, t0: number, s1: number, t1: number, aft: boolean): void {
    const w = (s1 - s0) * this.wide, h = (t1 - t0) * this.tall, most = aft ? 1.8 + this.random() * 1.8 : 5 + this.random() * 4.5;
    if (Math.max(w, h) > most && Math.max(w, h) > Math.min(w, h) * (aft ? 1 : 1.25)) {
      const cut = 0.34 + this.random() * 0.32, gap = aft ? 0.05 : 0.12;
      if (w > h) {
        const s = s0 + (s1 - s0) * cut, d = gap / this.wide;
        this.share(s0, t0, s - d, t1, aft); this.share(s + d, t0, s1, t1, aft);
      } else {
        const t = t0 + (t1 - t0) * cut, d = gap / this.tall;
        this.share(s0, t0, s1, t - d, aft); this.share(s0, t + d, s1, t1, aft);
      }
      return;
    }
    if (Math.min(w, h) < 0.55) return;
    if (aft) this.machine(s0, t0, s1, t1, w, h);
    else this.piece(s0, t0, s1, t1, w, h);
  }

  /** Una pieza del casco, según el sitio que haya. */
  private piece(s0: number, t0: number, s1: number, t1: number, w: number, h: number): void {
    const dice = this.random(), small = Math.min(w, h), tone = 0.93 + this.random() * 0.14, ds = 1 / this.wide, dt = 1 / this.tall;
    if (dice < 0.24) return;
    if (small > 1.6 && this.panel.light < 0.5 && dice < 0.27) {
      this.vent(s0 + 0.15 * ds, t0 + 0.15 * dt, s1 - 0.15 * ds, t1 - 0.15 * dt);
      return;
    }
    if (small > 1.3 && dice < 0.4) {
      // Registro: tapa hundida en su marco, con un tornillo por esquina y el tirador.
      this.slab(s0, t0, s1, t1, 0.2, 0.34, tone);
      const m = Math.min(0.5, small * 0.2);
      this.slab(s0 + m * ds, t0 + m * dt, s1 - m * ds, t1 - m * dt, 0.38, 0.3, tone * 1.05);
      for (const s of [s0 + m * 0.5 * ds, s1 - m * 0.5 * ds]) for (const t of [t0 + m * 0.5 * dt, t1 - m * 0.5 * dt]) this.bolt(s, t, 0.15, 0.2);
      return;
    }
    if (dice < 0.5) {
      // Nervios a lo largo, sobre la plancha desnuda.
      const along = w > h, count = Math.min(4, Math.max(2, Math.floor(small / 0.85)));
      for (let i = 0; i < count; i++) {
        const at = (i + 0.5) / count, half = 0.17;
        if (along) { const t = t0 + (t1 - t0) * at; this.slab(s0, t - half * dt, s1, t + half * dt, 0.3, 0.1, tone); }
        else { const s = s0 + (s1 - s0) * at; this.slab(s - half * ds, t0, s + half * ds, t1, 0.3, 0.1, tone); }
      }
      return;
    }
    this.slab(s0, t0, s1, t1, 0.2 + this.random() * 0.12, Math.min(0.7, small * 0.22) * (this.random() < 0.6 ? 1 : 0.3), tone);
    if (small > 2.2 && this.random() < 0.45) {
      // Una segunda tapa, más pequeña, a un lado.
      const s = s0 + (s1 - s0) * (0.16 + this.random() * 0.3), t = t0 + (t1 - t0) * (0.16 + this.random() * 0.3);
      this.slab(s, t, s + (s1 - s0) * 0.36, t + (t1 - t0) * 0.36, 0.5, 0.2, tone * 0.95);
    }
  }

  /** Popa: cajas, tuberías y aletas de refrigeración, en metal oscuro. */
  private machine(s0: number, t0: number, s1: number, t1: number, w: number, h: number): void {
    const { light, mid, dark } = this.metals, dice = this.random(), tone = 0.7 + this.random() * 0.4;
    if (dice < 0.14) return;
    if (dice < 0.4) {
      const along = w > h, count = Math.max(2, Math.round((along ? w : h) / 0.42));
      for (let i = 0; i < count; i++) {
        const a = (i + 0.2) / count, b = (i + 0.7) / count;
        if (along) this.slab(s0 + (s1 - s0) * a, t0, s0 + (s1 - s0) * b, t1, 0.55, 0, tone, mid);
        else this.slab(s0, t0 + (t1 - t0) * a, s1, t0 + (t1 - t0) * b, 0.55, 0, tone, mid);
      }
      return;
    }
    const tall = 0.3 + this.random() * 0.6;
    this.slab(s0, t0, s1, t1, tall, Math.min(w, h) * 0.18, tone, dice < 0.75 ? dark : mid);
    const s = (s0 + s1) / 2, t = (t0 + t1) / 2, q = 0.22;
    if (dice > 0.55) this.slab(s - (s1 - s0) * q, t - (t1 - t0) * q, s + (s1 - s0) * q, t + (t1 - t0) * q, tall + 0.28, Math.min(w, h) * 0.1, tone, dice > 0.85 ? light : mid);
  }

  /** Rejilla: marco en relieve, fondo oscuro y láminas inclinadas. */
  private vent(s0: number, t0: number, s1: number, t1: number): void {
    const { black, mid } = this.metals, ds = 0.26 / this.wide, dt = 0.26 / this.tall, base = this.slack;
    const outer: Point[] = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]], rim: Point[] = [[s0 + ds * 0.5, t0 + dt * 0.5], [s1 - ds * 0.5, t0 + dt * 0.5], [s1 - ds * 0.5, t1 - dt * 0.5], [s0 + ds * 0.5, t1 - dt * 0.5]];
    const inner: Point[] = [[s0 + ds, t0 + dt], [s1 - ds, t0 + dt], [s1 - ds, t1 - dt], [s0 + ds, t1 - dt]];
    this.wall(outer, -0.06 - base, rim, 0.4 + base, 1.06, null);
    this.wall(rim, 0.4 + base, inner, 0.36 + base, 1.1, null);
    this.wall(inner, 0.36 + base, inner, 0.14 + base, 0.5, null);
    this.top(inner, 0.14 + base, 1, black);
    const along = (s1 - s0) * this.wide > (t1 - t0) * this.tall, count = Math.max(2, Math.min(9, Math.round(((along ? s1 - s0 : t1 - t0) * (along ? this.wide : this.tall) - 0.5) / 0.55)));
    for (let i = 0; i < count; i++) {
      const a = (i + 0.12) / count, b = (i + 0.72) / count, s = (k: number): number => inner[0][0] + (inner[1][0] - inner[0][0]) * k, t = (k: number): number => inner[0][1] + (inner[2][1] - inner[0][1]) * k;
      const blade: Point[] = along ? [[s(a), t(0)], [s(b), t(0)], [s(b), t(1)], [s(a), t(1)]] : [[s(0), t(a)], [s(1), t(a)], [s(1), t(b)], [s(0), t(b)]];
      this.face(blade, along ? [0.2, 0.36, 0.36, 0.2] : [0.2, 0.2, 0.36, 0.36], 0.62, mid);
    }
  }

  /** Placa con el canto achaflanado y las esquinas cortadas a `cut`. */
  private slab(s0: number, t0: number, s1: number, t1: number, height: number, cut: number, bright: number, color: Color | null = null): void {
    const w = (s1 - s0) * this.wide, h = (t1 - t0) * this.tall, c = Math.min(cut, w * 0.4, h * 0.4), lean = Math.min(height * 0.62, w * 0.3, h * 0.3), ring = (by: number): Point[] => {
      const a = by / this.wide, b = by / this.tall, x = (c + by * 0.4) / this.wide, y = (c + by * 0.4) / this.tall, l = s0 + a, r = s1 - a, d = t0 + b, u = t1 - b;
      return c < 0.06 ? [[l, d], [r, d], [r, u], [l, u]] : [[l + x - a, d], [r - x + a, d], [r, d + y - b], [r, u - y + b], [r - x + a, u], [l + x - a, u], [l, u - y + b], [l, d + y - b]];
    };
    const base = ring(0), top = ring(lean);
    this.wall(base, -0.06 - this.slack, top, height + this.slack, bright * 1.08, color);
    this.top(top, height + this.slack, bright, color);
  }

  private bolt(s: number, t: number, radius: number, from: number): void {
    const ring = (r: number): Point[] => Array.from({ length: 5 }, (_, i): Point => [s + (Math.cos((i / 5) * Math.PI * 2) * r) / this.wide, t + (Math.sin((i / 5) * Math.PI * 2) * r) / this.tall]);
    this.wall(ring(radius), from + this.slack - 0.04, ring(radius * 0.7), from + this.slack + 0.12, 0.8, this.metals.mid);
    this.top(ring(radius * 0.7), from + this.slack + 0.12, 1, this.metals.mid);
  }

  /** Faldón entre dos contornos a distinta altura. */
  private wall(low: readonly Point[], from: number, high: readonly Point[], to: number, bright: number, color: Color | null): void {
    for (let i = 0; i < low.length; i++) {
      const j = (i + 1) % low.length;
      this.flat(this.at(low[i], from), this.at(low[j], from), this.at(high[j], to), bright, color);
      this.flat(this.at(low[i], from), this.at(high[j], to), this.at(high[i], to), bright, color);
    }
  }

  /** Tapa de un contorno, con la misma luz que la plancha de debajo. */
  private top(ring: readonly Point[], height: number, bright: number, color: Color | null): void {
    for (let i = 1; i < ring.length - 1; i++) {
      [ring[0], ring[i], ring[i + 1]].forEach((point, k) => {
        this.points.set(this.at(point, height), k * 3);
        const [s, t] = point, a = (1 - s) * (1 - t), b = s * (1 - t), c = s * t, d = (1 - s) * t, n = this.shade;
        const x = n[0] * a + n[3] * b + n[6] * c + n[9] * d, y = n[1] * a + n[4] * b + n[7] * c + n[10] * d, z = n[2] * a + n[5] * b + n[8] * c + n[11] * d, size = Math.sqrt(x * x + y * y + z * z) || 1;
        this.normals[k * 3] = x / size; this.normals[k * 3 + 1] = y / size; this.normals[k * 3 + 2] = z / size;
      });
      this.send(bright, color);
    }
  }

  /** Cuadrilátero con una altura en cada esquina. */
  private face(ring: readonly Point[], heights: readonly number[], bright: number, color: Color | null): void {
    const [a, b, c, d] = ring.map((point, i) => this.at(point, heights[i] + this.slack));
    this.flat(a, b, c, bright, color);
    this.flat(a, c, d, bright, color);
  }

  private flat(a: readonly number[], b: readonly number[], c: readonly number[], bright: number, color: Color | null): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, size = Math.sqrt(x * x + y * y + z * z);
    if (size < 1e-6) return;
    this.points.set(a, 0); this.points.set(b, 3); this.points.set(c, 6);
    for (let k = 0; k < 9; k += 3) { this.normals[k] = x / size; this.normals[k + 1] = y / size; this.normals[k + 2] = z / size; }
    this.send(bright, color);
  }

  private at([s, t]: Point, height: number): readonly [number, number, number] {
    const p = this.p, a = (1 - s) * (1 - t), b = s * (1 - t), c = s * t, d = (1 - s) * t;
    return [
      p[0] * a + p[3] * b + p[6] * c + p[9] * d + this.nx * height,
      p[1] * a + p[4] * b + p[7] * c + p[10] * d + this.ny * height,
      p[2] * a + p[5] * b + p[8] * c + p[11] * d + this.nz * height,
    ];
  }

  private send(bright: number, color: Color | null): void {
    const { points, normals } = this;
    if (this.side < 0) {
      // De vuelta a su lado: se niega la x y se invierte el giro del triángulo.
      for (const list of [points, normals]) {
        for (let k = 0; k < 3; k++) { const keep = list[3 + k]; list[3 + k] = list[6 + k]; list[6 + k] = keep; }
        for (let k = 0; k < 9; k += 3) list[k] = -list[k];
      }
    }
    this.emit(points, normals, this.panel.quad, bright, color);
  }
}

/** Altura de un triángulo sobre un punto de la plancha, o null si no cae encima. */
function inside(U: Float64Array, V: Float64Array, H: Float64Array, a: number, b: number, c: number, u: number, v: number): number | null {
  const d = (V[b] - V[c]) * (U[a] - U[c]) + (U[c] - U[b]) * (V[a] - V[c]);
  if (Math.abs(d) < 1e-6) return null;
  const x = ((V[b] - V[c]) * (u - U[c]) + (U[c] - U[b]) * (v - V[c])) / d, y = ((V[c] - V[a]) * (u - U[c]) + (U[a] - U[c]) * (v - V[c])) / d, z = 1 - x - y;
  return x < 0 || y < 0 || z < 0 ? null : x * H[a] + y * H[b] + z * H[c];
}

/** Si algún borde de un cuadrilátero pasa cerca de ese punto, a la altura de la plancha. */
function close(U: Float64Array, V: Float64Array, H: Float64Array, u: number, v: number, slack: number): boolean {
  for (let a = 0; a < 4; a++) {
    const b = (a + 1) % 4, x = U[b] - U[a], y = V[b] - V[a], size = x * x + y * y, k = size < 1e-9 ? 0 : Math.min(1, Math.max(0, ((u - U[a]) * x + (v - V[a]) * y) / size));
    const dx = U[a] + x * k - u, dy = V[a] + y * k - v, height = H[a] + (H[b] - H[a]) * k;
    if (dx * dx + dy * dy < CLEAR * CLEAR && height > -0.08 - slack && height < REACH) return true;
  }
  return false;
}

/** El mayor rectángulo de casillas libres: columna y fila de una esquina y de la contraria (sin incluirla). */
function largest(taken: Uint8Array, nx: number, ny: number, cw: number, ch: number): readonly [number, number, number, number] | null {
  const heights = new Int32Array(nx), stack: number[] = [];
  let best: readonly [number, number, number, number] | null = null, most = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) heights[i] = taken[j * nx + i] ? 0 : heights[i] + 1;
    stack.length = 0;
    for (let i = 0; i <= nx; i++) {
      const h = i === nx ? 0 : heights[i];
      while (stack.length > 0 && heights[stack[stack.length - 1]] >= h) {
        const tall = heights[stack.pop() as number], left = stack.length > 0 ? stack[stack.length - 1] + 1 : 0;
        // Se prefieren los huecos anchos a las tiras: cuenta más el lado corto.
        const w = (i - left) * cw, d = tall * ch, worth = w * d * Math.min(1, Math.min(w, d) / 1.6);
        if (tall > 0 && worth > most) { most = worth; best = [left, j - tall + 1, i, j + 1]; }
      }
      stack.push(i);
    }
  }
  return best;
}
