import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3 } from '../../math/vec3';
import { MeshBuilder } from '../meshBuilder';
import { packGeometry } from '../packGeometry';
import type { Paint } from '../palette';
import { PALETTE } from '../palette';
import type { Metals } from './dress';
import { dress } from './dress';
import type { QuadSoup } from './refine';
import { refine } from './refine';

/** Sección transversal: profundidad y contorno, del lomo a la panza. */
export interface Section { readonly z: number; readonly outline: ReadonlyArray<readonly [number, number]> }

/** `wide`: semiancho de una tobera en ranura; sin él es redonda. */
export interface Nozzle { readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly wide?: number }

/** Centro, semiancho y semialto de la banda de motor. */
export interface EngineBar { readonly y: number; readonly z: number; readonly halfWidth: number; readonly halfHeight: number }

/** Con qué brillo se acaba la pintura (FINISHES, en shipyard/catalogue.ts), y qué colores son pintura: los metales, las gomas y el cristal se quedan como son. */
export interface Coating { readonly finish: number; readonly paints: ReadonlySet<number> }

/** Arco eléctrico entre un punto y su simétrico. */
export interface EnergyArc { readonly x: number; readonly y: number; readonly z: number }

/** Diseño de una nave: morro hacia -Z, unas 66 unidades de largo. */
export interface ShipDesign {
  /** Las dos primeras toberas dejan la estela. */
  readonly nozzles: readonly Nozzle[];
  /** Banda de luz continua que cruza la popa. */
  readonly bar?: EngineBar;
  readonly arc?: EnergyArc;
  /** Color de su fuego, si no es el de siempre. */
  readonly flame?: number;
  /** Luz de neón bajo la panza, que se derrama por la pista. */
  readonly under?: number;
  /** Pintura de fábrica. */
  readonly paint: Paint;
  build(livery: Paint): THREE.BufferGeometry;
}

export const v = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** Unidades de casco que cubre una repetición de la textura de paneles. */
const PANEL_SIZE = 46;

/** Trazos de cada cifra, en una rejilla de 2 de ancho por 4 de alto: x0, y0, x1, y1. */
const STROKES = { a: [0, 0, 2, 0.6], b: [1.4, 0, 2, 2.3], c: [1.4, 1.7, 2, 4], d: [0, 3.4, 2, 4], e: [0, 1.7, 0.6, 4], f: [0, 0, 0.6, 2.3], g: [0, 1.7, 2, 2.3] } as const;
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abcdfg'];

/** Lo que lleva el cristal en el cuarto componente del color: detrás del último acabado de la pintura (FINISHES, en shipyard/catalogue.ts). */
const GLASS = 7;

/** Caras de lo torneado visto de cerca. */
const ROUND_SIDES = 22;

/** Los metales de las piezas en relieve. */
const METALS: Metals = { light: new THREE.Color(PALETTE.metal), mid: new THREE.Color(PALETTE.metalDark), dark: new THREE.Color(PALETTE.hullDark), black: new THREE.Color(PALETTE.dark) };

/** Punto de un perfil de revolución: profundidad y radio. */
export type Turn = readonly [z: number, radius: number];

/** Si las naves que se montan ahora son para verlas de cerca. */
let closeUp = false;

/** Monta una nave con todo el detalle (`fine`) o con las planchas justas, para cuando está lejos. */
export function withDetail<T>(fine: boolean, make: () => T): T {
  const before = closeUp;
  closeUp = fine;
  try { return make(); } finally { closeUp = before; }
}

export class ShipBuilder {
  /** Con todo el detalle: más caras en lo redondo, cantos biselados y luz continua. */
  readonly fine = closeUp;
  readonly mesh = new MeshBuilder();
  /** Piezas que brillan con luz propia. */
  readonly light = new MeshBuilder();
  /** Colores que son cristal: se ven lisos y con el cielo reflejado, sin las juntas de la chapa. */
  readonly glasses = new Set<number>([PALETTE.cockpit, PALETTE.cockpitDeep, PALETTE.cockpitLight]);

  /** Da por cristal un color, y lo devuelve. */
  glass(color: number): number { this.glasses.add(color); return color; }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: number): void { this.mesh.quad(a, b, c, d, color); }

  /** Añade una copia de otra pieza, movida `dx` hacia un lado. */
  graft({ mesh, light }: ShipBuilder, dx: number): void {
    this.mesh.graft(mesh, dx);
    this.light.graft(light, dx);
  }

  /** Dibuja la cara y su simétrica. */
  both(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: number): void {
    const m = (p: Vec3): Vec3 => v(-p.x, p.y, p.z);
    this.quad(a, b, c, d, color);
    this.quad(m(a), m(d), m(c), m(b), color);
  }

  /** Une secciones consecutivas. `color(tramo, tira)` elige el color de cada panel. */
  loft(sections: readonly Section[], color: (segment: number, strip: number) => number, cx = 0): void {
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i], b = sections[i + 1];
      for (let k = 0; k < a.outline.length - 1; k++) {
        const p = (s: Section, j: number): Vec3 => v(cx + s.outline[j][0], s.outline[j][1], s.z);
        const face = [p(a, k), p(b, k), p(b, k + 1), p(a, k + 1)] as const;
        this.both(...face, color(i, k));
      }
    }
  }

  /** Pieza simétrica respecto a su propio eje, en `cx`, y sin pareja al otro lado de la nave. */
  loftAt(cx: number, sections: readonly Section[], color: (segment: number, strip: number) => number): void {
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i], b = sections[i + 1];
      for (let k = 0; k < a.outline.length - 1; k++) {
        for (const side of [1, -1]) {
          const p = (s: Section, j: number): Vec3 => v(cx + side * s.outline[j][0], s.outline[j][1], s.z);
          this.quad(p(a, k), p(b, k), p(b, k + 1), p(a, k + 1), color(i, k));
        }
      }
    }
  }

  /** Góndola a cada lado, con centro en `x` y `-x`. */
  pods(sections: readonly Section[], x: number, color: (segment: number, strip: number) => number): void {
    for (const side of [1, -1]) {
      this.loft(sections.map((s) => ({ z: s.z, outline: s.outline.map(([px, py]) => [px * side, py] as const) })), color, x);
    }
  }

  /** Placa y su simétrica: cuatro esquinas de la cara superior (en orden) y grosor hacia abajo. */
  plate(corners: readonly [Vec3, Vec3, Vec3, Vec3], thickness: number, top: number, side: number, under = side): void {
    const low = corners.map((p) => v(p.x, p.y - thickness, p.z));
    this.both(...corners, top);
    this.both(low[3], low[2], low[1], low[0], under);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.both(corners[i], low[i], low[j], corners[j], side);
    }
  }

  boxes(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top = color): void {
    for (const side of x === 0 ? [1] : [1, -1]) {
      this.mesh.box((i, j, k) => v(side * x + (i - 0.5) * w, y + (j - 0.5) * h, z + (k - 0.5) * d), color, top);
    }
  }

  /** Caja suelta, sin simétrica. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top = color): void {
    this.mesh.box((i, j, k) => v(x + (i - 0.5) * w, y + (j - 0.5) * h, z + (k - 0.5) * d), color, top);
  }

  /** Luz de posición o panel luminoso, y su simétrico si no está en el centro. */
  lamp(x: number, y: number, z: number, w: number, h: number, d: number, color: number, mirror = true): void {
    for (const side of mirror && x !== 0 ? [1, -1] : [1]) {
      this.light.box((i, j, k) => v(side * x + (i - 0.5) * w, y + (j - 0.5) * h, z + (k - 0.5) * d), color);
    }
  }

  /** Cara luminosa y su simétrica. */
  glow(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: number): void {
    const m = (p: Vec3): Vec3 => v(-p.x, p.y, p.z);
    this.light.quad(a, b, c, d, color);
    this.light.quad(m(a), m(d), m(c), m(b), color);
  }

  /** Cuerpo de revolución a lo largo de la nave, con `n` caras. `squash` lo aplasta en vertical. */
  turned(x: number, y: number, profile: readonly Turn[], n: number, color: (segment: number, face: number) => number, mirror = true, squash = 1): void {
    // De cerca, cada cara se parte en varias que siguen el círculo; los colores siguen yendo por caras de las de siempre.
    const parts = this.fine && n >= 8 ? Math.ceil(ROUND_SIDES / n) : 1;
    for (const side of mirror && x !== 0 ? [1, -1] : [1]) {
      const at = ([z, r]: Turn, i: number): Vec3 => {
        const a = ((i / parts + 0.5) / n) * Math.PI * 2;
        return v(side * (x + Math.sin(a) * r), y + Math.cos(a) * r * squash, z);
      };
      for (let k = 0; k < profile.length - 1; k++) {
        for (let i = 0; i < n * parts; i++) this.quad(at(profile[k], i), at(profile[k + 1], i), at(profile[k + 1], i + 1), at(profile[k], i + 1), color(k, Math.floor(i / parts)));
      }
    }
  }

  /** Viga de sección rectangular entre dos puntos, y su simétrica. */
  beam(a: Vec3, b: Vec3, w: number, h: number, color: number, top = color, mirror = true, target = this.mesh): void {
    const along = new Vec3().subVectors(b, a).normalize();
    const across = new Vec3().crossVectors(along, Math.abs(along.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize();
    const up = new Vec3().crossVectors(across, along);
    for (const side of mirror ? [1, -1] : [1]) {
      target.box((i, j, k) => {
        const p = new Vec3().copy(k ? b : a).addScaled(across, (i - 0.5) * w).addScaled(up, (j - 0.5) * h);
        return v(p.x * side, p.y, p.z);
      }, color, top);
    }
  }

  /** Tubería o cable que pasa por varios puntos. */
  pipe(points: readonly Vec3[], thickness: number, color: number, mirror = true): void {
    if (this.fine) this.tube(points, thickness * 0.56, thickness * 0.56, color, mirror);
    else for (let i = 0; i < points.length - 1; i++) this.beam(points[i], points[i + 1], thickness, thickness, color, color, mirror);
  }

  /** Tubo redondo de una pieza, con los codos a inglete y las puntas cerradas. @param w, h media anchura y medio grueso */
  tube(points: readonly Vec3[], w: number, h: number, color: number, mirror = true, sides = 8): void {
    const last = points.length - 1, along = points.map((_, i) => new Vec3().subVectors(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]).normalize());
    const across = new Vec3().crossVectors(along[0], Math.abs(along[0].y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize();
    const rings = points.map((p, i) => {
      // El mismo costado de un codo al siguiente: el tubo dobla sin retorcerse.
      across.addScaled(along[i], -across.dot(along[i])).normalize();
      const up = new Vec3().crossVectors(across, along[i]), turn = i === 0 || i === last ? 1 : Math.max(0.5, new Vec3().subVectors(p, points[i - 1]).normalize().dot(along[i]));
      return Array.from({ length: sides }, (_, k) => {
        const a = (k / sides) * Math.PI * 2;
        return new Vec3().copy(p).addScaled(across, (Math.cos(a) * w) / turn).addScaled(up, Math.sin(a) * h);
      });
    });
    const face = (p: readonly [Vec3, Vec3, Vec3, Vec3]): void => (mirror ? this.both(...p, color) : this.quad(...p, color));
    for (let i = 0; i < last; i++) for (let k = 0; k < sides; k++) face([rings[i][k], rings[i + 1][k], rings[i + 1][(k + 1) % sides], rings[i][(k + 1) % sides]]);
    for (const [ring, order] of [[rings[0], 1], [rings[last], -1]] as const) for (let k = 1; k < sides - 1; k += 2) {
      const p = [ring[0], ring[k], ring[k + 1], ring[Math.min(k + 2, sides - 1)]] as const;
      face(order > 0 ? p : [p[0], p[3], p[2], p[1]]);
    }
  }

  /** Dorsal: cifras planas. `right` y `down` miden una cuarta parte del alto de la cifra. */
  number(text: string, origin: Vec3, right: Vec3, down: Vec3, color: number, target = this.mesh): void {
    [...text].forEach((digit, i) => {
      const at = (x: number, y: number): Vec3 => new Vec3().copy(origin).addScaled(right, x + i * 2.7).addScaled(down, y);
      for (const key of DIGITS[Number(digit)]) {
        const [x0, y0, x1, y1] = STROKES[key as keyof typeof STROKES];
        target.quad(at(x0, y0), at(x0, y1), at(x1, y1), at(x1, y0), color);
      }
    });
  }

  /** Maquinaria a la vista: cajas pequeñas repartidas por una superficie horizontal. */
  greebles(x: readonly [number, number], z: readonly [number, number], y: number, count: number, seed: number, colors: readonly number[], mirror = true): void {
    const random = seededRandom(seed);
    for (let i = 0; i < count; i++) {
      const w = 0.7 + random() * 1.9, d = 0.7 + random() * 2.8, h = 0.4 + random() * 1.1;
      const at = (range: readonly [number, number], size: number): number => range[0] + size / 2 + random() * Math.max(0, range[1] - range[0] - size);
      const px = at(x, w), pz = at(z, d), color = colors[Math.floor(random() * colors.length)];
      if (mirror) this.boxes(px, y + h / 2, pz, w, h, d, color);
      else this.box(px, y + h / 2, pz, w, h, d, color);
    }
  }

  /** Anillo con cara trasera: aro exterior, boca y fondo hundido. */
  nozzle(x: number, y: number, z: number, radius: number): void {
    if (this.fine) {
      const { metal, metalDark, dark } = PALETTE;
      bell(this, x, y, z, radius, { shell: [[-5, 1.32], [-4.4, 1.34], [-4.2, 1.52], [-3.2, 1.52], [-3, 1.4], [-1.4, 1.42]], coat: (k) => (k === 1 || k === 2 || k === 3 ? metalDark : metal), lip: 1.12, end: 0.8, petals: [metal, metalDark], throat: dark, blades: metalDark });
      return;
    }
    const n = 10;
    const ring = (r: number, dz: number, i: number): Vec3 => {
      const a = (i / n) * Math.PI * 2;
      return v(x + Math.cos(a) * r, y + Math.sin(a) * r, z + dz);
    };
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      this.quad(ring(radius * 1.32, -5, i), ring(radius * 1.32, -5, j), ring(radius * 1.45, -1.5, j), ring(radius * 1.45, -1.5, i), PALETTE.metal);
      this.quad(ring(radius * 1.45, -1.5, i), ring(radius * 1.45, -1.5, j), ring(radius * 1.12, 0.8, j), ring(radius * 1.12, 0.8, i), i % 2 ? PALETTE.metalDark : PALETTE.metal);
      this.quad(ring(radius * 1.12, 0.8, i), ring(radius * 1.12, 0.8, j), ring(radius * 0.8, -2.5, j), ring(radius * 0.8, -2.5, i), PALETTE.dark);
      if (i % 2) this.quad(ring(0, -2.5, 0), ring(radius * 0.8, -2.5, i - 1), ring(radius * 0.8, -2.5, i), ring(radius * 0.8, -2.5, j), PALETTE.dark);
    }
  }

  /** Carcasa de la banda de motor: marco oscuro hundido, con láminas verticales, donde se apoya la luz. */
  engineBar({ y, z, halfWidth: w, halfHeight: h }: EngineBar): void {
    this.boxes(0, y + h + 0.7, z - 1.6, w * 2 + 2, 1.4, 4.4, PALETTE.metalDark, PALETTE.metal);
    this.boxes(0, y - h - 0.7, z - 1.6, w * 2 + 2, 1.4, 4.4, PALETTE.metalDark);
    this.boxes(w + 0.6, y, z - 1.6, 1.2, h * 2, 4.4, PALETTE.metalDark);
    this.boxes(0, y, z - 2.6, w * 2, h * 2, 1, PALETTE.glass, PALETTE.white);
    const fins = Math.floor(w / 4);
    for (let i = 1; i <= fins; i++) this.boxes((i * w) / (fins + 1), y, z - 1.4, 0.5, h * 2, 2, PALETTE.metalDark);
  }

  /**
   * Cierra la malla: oclusión fingida (las partes bajas y los huecos reciben menos luz), coordenadas de la
   * textura de paneles y, en el cuarto componente del color, qué es cada cara: 0 si tiene luz propia, 1 si no, y de ahí en adelante la
   * pintura con otro acabado.
   */
  finish(coating?: Coating): THREE.BufferGeometry {
    const tone = new THREE.Color(), keyOf = (r: number, g: number, b: number): string => `${r} ${g} ${b}`;
    const keysOf = (hues: Iterable<number>): Set<string> => new Set([...hues].map((color) => { tone.set(color); return keyOf(tone.r, tone.g, tone.b); }));
    const paints = keysOf(coating && coating.finish > 0 ? coating.paints : []), glasses = keysOf(this.glasses);
    const positions: number[] = [], colors: number[] = [], uvs: number[] = [], normals: number[] = [];
    for (const [{ soup }, glows] of [[this.mesh, false], [this.light, true]] as const) {
      const { colors: c } = soup, kinds = new Float32Array(c.length / 24);
      for (let q = 0; q < kinds.length; q++) {
        const key = keyOf(c[q * 24], c[q * 24 + 1], c[q * 24 + 2]);
        kinds[q] = glows ? 0 : glasses.has(key) ? GLASS : coating && paints.has(key) ? 1 + coating.finish : 1;
      }
      const add = (points: ArrayLike<number>, slopes: ArrayLike<number>, across: number, quad: number, bright: number, own: THREE.Color | null = null): void => {
        const red = own ? own.r : c[quad * 24], green = own ? own.g : c[quad * 24 + 1], blue = own ? own.b : c[quad * 24 + 2], kind = own ? 1 : kinds[quad];
        for (let i = 0; i < 9; i += 3) {
          const x = points[i], y = points[i + 1], z = points[i + 2], k = glows ? 1 : bright * Math.min(1.08, Math.max(0.55, 0.62 + (y + 3) * 0.045));
          positions.push(x, y, z);
          normals.push(slopes[i], slopes[i + 1], slopes[i + 2]);
          colors.push(red * k, green * k, blue * k, kind);
          uvs.push((across === 1 ? y + 11 : Math.abs(x)) / PANEL_SIZE, (across === 2 ? y : z) / PANEL_SIZE);
        }
      };
      if (this.fine) {
        const panels = refine(soup, (points, slopes, quad, bright) => add(points, slopes, facing(points), quad, bright));
        if (!glows) dress(panels, [soup, this.light.soup], (quad) => kinds[quad] !== GLASS, METALS, (points, slopes, quad, bright, own) => add(points, slopes, facing(points), quad, bright, own));
      } else flatten(soup, (points, slopes, across, quad) => add(points, slopes, across, quad, 1));
    }
    return packGeometry({ positions, colors, uvs, normals }, true);
  }
}

/** Por dónde se proyecta la textura sobre un triángulo: 0 desde arriba, 1 de costado y 2 de frente. */
function facing(p: ArrayLike<number>): number {
  const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
  const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
  return ny >= nx && ny >= nz ? 0 : nx >= nz ? 1 : 2;
}

/** La nave tal como se escribió, plancha a plancha, para verla de lejos. Cada cuadrilátero son seis vértices, y todos proyectan como su primer triángulo. */
function flatten({ positions: p }: QuadSoup, emit: (points: Float64Array, normals: Float64Array, across: number, quad: number) => void): void {
  const points = new Float64Array(9), normals = new Float64Array(9);
  let across = 0;
  for (let i = 0; i < p.length; i += 9) {
    for (let k = 0; k < 9; k++) points[k] = p[i + k];
    if (i % 18 === 0) across = facing(points);
    const ax = points[3] - points[0], ay = points[4] - points[1], az = points[5] - points[2], bx = points[6] - points[0], by = points[7] - points[1], bz = points[8] - points[2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, size = Math.sqrt(nx * nx + ny * ny + nz * nz);
    // Los cuadriláteros que acaban en punta dejan un triángulo sin superficie.
    if (size < 1e-9) continue;
    for (let k = 0; k < 9; k += 3) { normals[k] = nx / size; normals[k + 1] = ny / size; normals[k + 2] = nz / size; }
    emit(points, normals, across, Math.floor(i / 18));
  }
}

/** Una tobera de cerca, con las medidas en radios de tobera. */
export interface Bell {
  /** Perfil del cuerpo, de proa a popa: a qué distancia de la boca y con qué radio. La distancia va en unidades. */
  readonly shell: readonly Turn[];
  readonly coat: (segment: number, face: number) => number;
  /** Radio de la boca, y cuánto queda por detrás de `z`. */
  readonly lip: number;
  readonly end: number;
  /** Los pétalos que la cierran, alternos. */
  readonly petals: readonly [number, number];
  readonly throat: number;
  readonly blades: number;
}

/** Tobera de cerca: cuerpo torneado con su aro, corona de pétalos con holgura entre uno y otro, garganta con anillos, turbina y cono. */
export function bell(b: ShipBuilder, x: number, y: number, z: number, radius: number, { shell, coat, lip, end, petals, throat, blades }: Bell): void {
  const put = (profile: readonly Turn[], n: number, color: (k: number, i: number) => number): void => b.turned(x, y, profile.map(([dz, r]) => [z + dz, r * radius] as const), n, color, false);
  const [from, wide] = shell[shell.length - 1], deep = Math.min(from, -2) - 1.2, inner = lip * 0.86, at = (a: number, r: number, dz: number): Vec3 => v(x + Math.sin(a) * r * radius, y + Math.cos(a) * r * radius, z + dz);
  put(shell, 12, coat);
  // Bajo los pétalos, el forro oscuro; por dentro, la garganta escalonada hasta la turbina.
  put([[from, wide * 0.97], [end - 0.25, lip * 0.97], [end - 0.1, inner], [from * 0.5 + end * 0.5, inner * 0.95], [from * 0.5 + end * 0.5 - 0.1, inner * 0.86], [deep, inner * 0.8]], 12, (k) => (k === 3 ? blades : throat));
  const n = 12, step = (Math.PI * 2) / n, thick = 0.05;
  for (let i = 0; i < n; i++) {
    const a = i * step + step * 0.08, c = (i + 1) * step - step * 0.08, m = (a + c) / 2, color = petals[i % 2];
    for (const [p, q] of [[a, m], [m, c]] as const) {
      b.quad(at(p, wide + thick, from), at(p, lip + thick, end), at(q, lip + thick, end), at(q, wide + thick, from), color);
      b.quad(at(p, lip + thick, end), at(p, lip * 0.93, end), at(q, lip * 0.93, end), at(q, lip + thick, end), petals[1]);
    }
    for (const side of [a, c]) b.quad(at(side, wide + thick, from), at(side, wide * 0.95, from), at(side, lip * 0.93, end), at(side, lip + thick, end), throat);
  }
  // Turbina: álabes torcidos alrededor de un cono.
  const vanes = 14, turn = (Math.PI * 2) / vanes, size = inner * 0.8, pitch = radius * 0.16;
  for (let i = 0; i < vanes; i++) {
    const a = i * turn, c = a + turn * 0.86;
    b.quad(at(a, 0.2, deep), at(a, size, deep), at(c, size, deep + pitch), at(c, 0.2, deep + pitch * 0.5), i % 2 ? blades : throat);
  }
  put([[deep - 0.05, size], [deep - 0.1, 0.05]], 8, () => throat);
  put([[deep, 0.26], [deep + radius * 0.22, 0.24], [deep + radius * 0.55, 0.03]], 8, (k) => (k ? blades : petals[1]));
}

/** Contorno de ocho puntos: lomo, hombro, canto, faldón y panza. */
export const outline = (w: number, top: number, side: number, bottom: number, spine = 0.22): Section['outline'] => [
  [0, top], [w * spine, top], [w * 0.68, side + (top - side) * 0.62], [w, side + 0.6],
  [w, side - 0.6], [w * 0.7, bottom], [0, bottom],
];

/** Góndola de motor, centrada en x = 0. */
export const podOutline = (w: number, top: number, bottom: number): Section['outline'] => {
  const mid = (top + bottom) / 2;
  return [
    [0, top], [w * 0.55, top], [w, mid + (top - mid) * 0.4], [w, mid - (mid - bottom) * 0.4], [w * 0.55, bottom], [0, bottom],
  ];
};
