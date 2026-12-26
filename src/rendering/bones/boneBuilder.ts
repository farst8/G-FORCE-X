import * as THREE from 'three';
import { valueNoise } from '../../math/noise';
import { Vec3, clamp, lerp } from '../../math/vec3';
import { HAZE } from '../monuments/monument';

/** Grueso de un hueso en un punto: a lo ancho y a lo fino. */
export type Girth = readonly [wide: number, thin: number];

export interface ShaftOptions {
  /** Lados de la sección. */
  readonly sides?: number;
  /** Hacia dónde queda lo ancho; sin él, hacia arriba. */
  readonly broad?: Vec3;
  /** Rugosidad de la superficie, respecto al grueso. */
  readonly rough?: number;
  /** Puntos que se añaden entre cada dos del camino. */
  readonly between?: number;
  /** Parte del hueso que falta: de ahí en adelante está partido. */
  readonly snapped?: number;
}

/** Decide si un trozo de superficie se queda, por el punto medio de la cara. */
export type KeepBone = (x: number, y: number, z: number) => boolean;

const bumps = valueNoise(1701), pits = valueNoise(1702);

/** Curva suave por una serie de valores (Catmull-Rom). */
const spline = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Huesos de una pieza, con la luz continua entre caras. `uv` lleva lo gastado que está cada punto y su sitio a lo largo. */
export class BoneBuilder {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly index: number[] = [];
  private seed = 0;

  get isEmpty(): boolean { return this.index.length === 0; }

  /** Hueso largo: una sección ovalada que sigue un camino, cerrada por los dos cabos. */
  shaft(path: readonly Vec3[], girths: readonly Girth[], { sides = 10, broad = new Vec3(0, 1, 0), rough = 0.09, between = 4, snapped = 1 }: ShaftOptions = {}): this {
    const points: Vec3[] = [], sizes: Girth[] = [], worn: number[] = [], last = path.length - 1;
    const get = (i: number): Vec3 => path[clamp(i, 0, last)], size = (i: number): Girth => girths[clamp(i, 0, last)];
    for (let i = 0; i < last; i++) for (let k = 0; k < between; k++) {
      const t = k / between, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
      if ((i + t) / last > snapped) break;
      points.push(new Vec3(spline(a.x, b.x, c.x, d.x, t), spline(a.y, b.y, c.y, d.y, t), spline(a.z, b.z, c.z, d.z, t)));
      sizes.push([lerp(size(i)[0], size(i + 1)[0], t), lerp(size(i)[1], size(i + 1)[1], t)]);
      worn.push((i + t) / last);
    }
    if (snapped >= 1) { points.push(get(last)); sizes.push(size(last)); worn.push(1); }
    const n = points.length;
    if (n < 2) return this;
    const seed = (this.seed += 7.3), along = new Vec3(), aside = new Vec3(), over = new Vec3(), rows: number[] = [];
    for (let i = 0; i < n; i++) {
      along.subVectors(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      aside.crossVectors(along, broad);
      if (aside.length() < 0.05) aside.crossVectors(along, new Vec3(1, 0, 0));
      aside.normalize();
      over.crossVectors(aside, along).normalize();
      rows.push(this.positions.length / 3);
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a), [wide, thin] = sizes[i];
        const lump = 1 + rough * 2 * (bumps(i * 0.55 + seed, cos * 1.3 + 9 + sin * 1.7) - 0.5), p = new Vec3().copy(points[i]).addScaled(over, cos * wide * lump).addScaled(aside, sin * thin * lump);
        this.positions.push(p.x, p.y, p.z);
        this.uvs.push(worn[i], i * 0.31 + seed);
      }
    }
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides, a = rows[i] + k, b = rows[i] + next, c = rows[i + 1] + next, d = rows[i + 1] + k;
      this.index.push(a, c, b, a, d, c);
    }
    // Los cabos son romos; el que está partido acaba en astillas.
    for (const [end, row, way] of [[0, rows[0], -1], [n - 1, rows[n - 1], 1]] as const) {
      const other = points[end === 0 ? 1 : n - 2], out = new Vec3().subVectors(points[end], other).normalize(), [wide, thin] = sizes[end], broken = snapped < 1 && way > 0, tip = this.positions.length / 3;
      const p = new Vec3().copy(points[end]).addScaled(out, Math.min(wide, thin) * (broken ? -0.7 : 0.45));
      this.positions.push(p.x, p.y, p.z);
      this.uvs.push(broken ? 2 : end === 0 ? 0 : 1, seed);
      if (broken) for (let k = 0; k < sides; k++) {
        const splinter = Math.min(wide, thin) * 1.5 * pits(k * 3.7 + seed, 4);
        this.positions[(row + k) * 3] += out.x * splinter; this.positions[(row + k) * 3 + 1] += out.y * splinter; this.positions[(row + k) * 3 + 2] += out.z * splinter;
      }
      for (let k = 0; k < sides; k++) { const next = (k + 1) % sides; if (way < 0) this.index.push(tip, row + k, row + next); else this.index.push(tip, row + next, row + k); }
    }
    return this;
  }

  /** Bulto redondeado: una cabeza de hueso, un nudillo. */
  knob(at: Vec3, radius: number, stretch: Vec3 = new Vec3(1, 1, 1)): this {
    const rings = 7, sides = 11, first = this.positions.length / 3, seed = (this.seed += 5.1);
    for (let i = 0; i <= rings; i++) for (let k = 0; k < sides; k++) {
      const v = (i / rings) * Math.PI, a = (k / sides) * Math.PI * 2, r = radius * (0.93 + 0.14 * bumps(i * 0.8 + seed, Math.cos(a) * 1.4 + 6 + Math.sin(a)));
      this.positions.push(at.x + Math.sin(v) * Math.cos(a) * r * stretch.x, at.y + Math.cos(v) * r * stretch.y, at.z + Math.sin(v) * Math.sin(a) * r * stretch.z);
      this.uvs.push(0.5, i * 0.3 + seed);
    }
    for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides, a = first + i * sides + k, b = first + i * sides + next, c = a + sides, d = b + sides;
      this.index.push(a, b, d, a, d, c);
    }
    return this;
  }

  /**
   * Lámina curva con grueso: `at(u, v)` da el punto de fuera y `inner`, el de dentro. Los trozos que `keep` descarta son agujeros, y los cantos se cierran.
   * Con `u` creciendo hacia la izquierda de `v`, la cara de fuera es la que mira hacia u × v.
   */
  shell(nu: number, nv: number, at: (u: number, v: number) => Vec3, inner: (u: number, v: number) => Vec3, keep: KeepBone = () => true): this {
    const seed = (this.seed += 3.9), row = nu + 1, base = this.positions.length / 3, grid: Vec3[] = [];
    for (const side of [at, inner]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = side(i / nu, j / nv);
      grid.push(p);
      this.positions.push(p.x, p.y, p.z);
      this.uvs.push(side === at ? 0.5 : 0.95, j * 0.35 + i * 0.12 + seed);
    }
    const deep = row * (nv + 1), there: boolean[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = grid[j * row + i], c = grid[(j + 1) * row + i + 1];
      there.push(keep((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2));
    }
    const has = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nu && j < nv && there[j * nu + i];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (!has(i, j)) continue;
      const a = base + j * row + i, b = a + 1, c = b + row, d = a + row;
      this.index.push(a, b, c, a, c, d, a + deep, c + deep, b + deep, a + deep, d + deep, c + deep);
      // Cantos: donde al lado no hay nada.
      for (const [free, p, q] of [[!has(i, j - 1), a, b], [!has(i + 1, j), b, c], [!has(i, j + 1), c, d], [!has(i - 1, j), d, a]] as const) if (free) this.edge(p, q, deep);
    }
    return this;
  }

  /** El canto de una lámina, con vértices propios para que la luz no se doble en la arista. */
  private edge(p: number, q: number, deep: number): void {
    const first = this.positions.length / 3;
    for (const i of [p, q, q + deep, p + deep]) {
      this.positions.push(this.positions[i * 3], this.positions[i * 3 + 1], this.positions[i * 3 + 2]);
      this.uvs.push(1.6, this.uvs[i * 2 + 1]);
    }
    this.index.push(first, first + 2, first + 1, first, first + 3, first + 2);
  }

  /** Puntos de todas las caras, para comprobar que nada se mete donde corren las naves. */
  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** De dónde viene la luz y de qué color es: la de la corona, la del cielo y la del horizonte encendido, que da por debajo. */
export interface BoneLight { readonly from: readonly [number, number, number]; readonly key: number; readonly sky: number; readonly glow: number; /** Altura del agua: por debajo y cerca hay algas. */ readonly sea: number }

/** Hueso viejo a la intemperie: poros, grietas a lo largo, churretes de humedad y un cerco de algas a la altura del agua. */
export function boneMaterial({ from, key, sky, glow, sea }: BoneLight, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial {
  const color = (hex: number): { value: THREE.Color } => ({ value: new THREE.Color(hex) });
  return new THREE.ShaderMaterial({
    fog: true, side, defines: { HAZE },
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), key: color(key), sky: color(sky), glow: color(glow), from: { value: new THREE.Vector3(...from).normalize() }, sea: { value: sea } },
    vertexShader: `
varying vec2 vUv;
varying vec3 vPlace;
varying vec3 vSide;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vPlace = position;
  vSide = normal;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: `
uniform vec3 key;
uniform vec3 sky;
uniform vec3 glow;
uniform vec3 from;
uniform float sea;
varying vec2 vUv;
varying vec3 vPlace;
varying vec3 vSide;
#include <fog_pars_fragment>
float chance( vec2 p ) { return fract( sin( dot( mod( p, 977.0 ), vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }
float drift( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( chance( i ), chance( i + vec2( 1.0, 0.0 ) ), f.x ), mix( chance( i + vec2( 0.0, 1.0 ) ), chance( i + 1.0 ), f.x ), f.y );
}
/** Dibujo sobre la superficie sin costuras: visto desde los tres ejes y mezclado según hacia dónde mira. */
float skin( vec3 p, vec3 w ) { return drift( p.zy ) * w.x + drift( p.xz ) * w.y + drift( p.xy ) * w.z; }
void main() {
  vec3 normal = normalize( vSide ), w = abs( normal );
  if ( ! gl_FrontFacing ) normal = - normal;
  w = w * w / max( 0.001, dot( w, w ) );
  float far = length( vPlace - cameraPosition ), near = 1.0 - smoothstep( 1500.0, 5200.0, far );
  float broad = skin( vPlace / 420.0, w ), grain = mix( 0.5, skin( vPlace / 46.0, w ), near ), pore = mix( 0.5, skin( vPlace / 9.0 + 7.0, w ), 1.0 - smoothstep( 400.0, 1600.0, far ) );
  vec3 bone = mix( vec3( 0.42, 0.36, 0.27 ), vec3( 0.86, 0.8, 0.67 ), smoothstep( 0.2, 0.75, broad * 0.6 + grain * 0.4 ) );
  bone *= 0.82 + 0.3 * pore;
  // Grietas: hilos oscuros donde el ruido cruza su punto medio.
  float crack = 1.0 - smoothstep( 0.0, 0.022, abs( skin( vPlace / vec3( 95.0, 150.0, 95.0 ) + 31.0, w ) - 0.5 ) );
  bone *= 1.0 - 0.55 * crack * near * smoothstep( 0.5, 0.72, skin( vPlace / 260.0 + 3.0, w ) );
  // Churretes que escurren por las caras de pie.
  float run = drift( vec2( ( vPlace.x + vPlace.z ) / 60.0, vPlace.y / 900.0 ) ), steep = 1.0 - w.y;
  bone = mix( bone, bone * vec3( 0.5, 0.47, 0.42 ), steep * smoothstep( 0.55, 0.9, run ) * 0.8 );
  // Donde el hueso es fino o está partido, asoma lo de dentro.
  bone *= mix( 1.0, 0.45, smoothstep( 1.1, 1.8, vUv.x ) );
  // Algas y limo hasta donde sube la marea.
  float wet = 1.0 - smoothstep( 40.0, 330.0 + 260.0 * broad, vPlace.y - sea );
  bone = mix( bone, mix( vec3( 0.06, 0.1, 0.075 ), vec3( 0.16, 0.2, 0.11 ), grain ), wet * 0.86 );
  float sun = max( 0.0, dot( normal, from ) ), rim = pow( max( 0.0, 1.0 - abs( dot( normal, normalize( cameraPosition - vPlace ) ) ) ), 3.0 );
  float against = max( 0.0, dot( normalize( vPlace - cameraPosition ), from ) );
  vec3 light = mix( glow * 0.62, sky, 0.5 + 0.5 * normal.y ) + key * ( sun * 1.15 + rim * against * against * 1.4 );
  // Hueco por debajo: junto al agua llega menos cielo.
  vec3 color = bone * light;
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
}
