import * as THREE from 'three';
import type { Living } from '../cityLife';

/** Puntos en los que se guarda el camino: van a la misma distancia, así que avanzar por ellos es avanzar a velocidad constante. */
const SAMPLES = 1024;
const SEGMENTS = 260;
const SIDES = 14;
/** Aletas del lomo: cuántas, y lo que levantan respecto al grueso del cuerpo. */
const FINS = 74;
const FIN_TALL = 0.62;
/** Dónde van los dos pares de patas, en partes del cuerpo. */
const LEGS = [0.17, 0.52] as const;

export interface DragonPlan {
  /** Por dónde nada, en círculo. */
  readonly path: readonly THREE.Vector3[];
  /** Largo y grueso del cuerpo, y lo que avanza por segundo. */
  readonly length: number;
  readonly girth: number;
  readonly speed: number;
  /** En qué parte del camino empieza, de 0 a 1. */
  readonly from?: number;
  /** Color del lomo y del vientre, en luz lineal. */
  readonly back: THREE.Color;
  readonly belly: THREE.Color;
}

/** Holograma: suma su luz y tapa a medias lo que tiene detrás, para que se lea contra las ventanas encendidas. No toca la marca del asfalto mojado. */
export const HOLOGRAM = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

/** Lo que tienen en común el cuerpo, la cabeza y las patas: canto encendido, líneas de barrido y algún corte de la señal. */
const LIGHT = `
uniform float time;
uniform vec3 back;
uniform vec3 belly;
varying vec3 vSide;
varying vec3 vToEye;
varying vec3 vWorld;
vec4 hologram( float pale, float relief, float glow ) {
  float far = length( vToEye ), rim = 1.0 - abs( dot( normalize( vSide ), vToEye / far ) );
  float scan = 0.82 + 0.18 * sin( vWorld.y * 0.11 - time * 7.0 ), skip = step( 0.986, fract( sin( floor( time * 9.0 ) * 12.9898 ) * 43758.5453 ) );
  vec3 tone = mix( back, belly, pale );
  vec3 light = tone * ( 0.12 + 0.42 * relief + 1.15 * rim * rim ) + mix( tone, vec3( 1.0 ), 0.35 ) * glow;
  // De cerca se abre: se pasa a través de él sin quedarse a ciegas.
  float near = smoothstep( 140.0, 700.0, far );
  return vec4( light * scan * ( 1.0 - 0.6 * skip ) * mix( 0.25, 1.0, near ), ( 0.58 + 0.3 * rim ) * near );
}`;

const FINISH = `
  gl_FragColor = skin;
  #include <colorspace_fragment>`;

/** El camino, en una textura que lee el sombreador, y también a mano para poner la cabeza y las patas. */
class Path {
  readonly texture: THREE.DataTexture;
  readonly length: number;
  private readonly spots: THREE.Vector3[];

  constructor(points: readonly THREE.Vector3[]) {
    const curve = new THREE.CatmullRomCurve3([...points], true, 'centripetal');
    curve.arcLengthDivisions = 2000;
    this.length = curve.getLength();
    this.spots = Array.from({ length: SAMPLES }, (_, i) => curve.getPointAt(i / SAMPLES));
    this.texture = new THREE.DataTexture(new Float32Array(this.spots.flatMap(({ x, y, z }) => [x, y, z, 1])), SAMPLES, 1, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** @param at en puntos del camino, desde el primero */
  at(at: number, out: THREE.Vector3): THREE.Vector3 {
    const i = Math.floor(at), wrap = (k: number): THREE.Vector3 => this.spots[((k % SAMPLES) + SAMPLES) % SAMPLES];
    return out.lerpVectors(wrap(i), wrap(i + 1), at - i);
  }
}

/** Grueso del cuerpo de la cabeza a la cola, de 0 a 1. La misma cuenta va en el sombreador. */
const thickness = (t: number): number => (0.62 + 0.38 * Math.min(1, t / 0.14)) * Math.pow(Math.max(0, 1 - t), 0.55);

function bodyGeometry(): THREE.BufferGeometry {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  // `position`: a qué altura del cuerpo, y el punto de la sección, de radio 1. `uv.y` dice si es piel (0) o aleta (de 0 a 1, más 1).
  for (let i = 0; i <= SEGMENTS; i++) for (let k = 0; k <= SIDES; k++) {
    const a = (k / SIDES) * Math.PI * 2;
    position.push(i / SEGMENTS, Math.cos(a), Math.sin(a));
    uv.push(k / SIDES, 0);
    if (i < SEGMENTS && k < SIDES) { const p = i * (SIDES + 1) + k, q = p + SIDES + 1; index.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  for (let i = 0; i < FINS; i++) {
    const from = 0.02 + (i / FINS) * 0.95, wide = 0.95 / FINS, first = position.length / 3, tall = 1 + FIN_TALL * (i % 3 === 0 ? 1.25 : 0.85);
    // Un triángulo inclinado hacia la cola, que se ve por los dos lados.
    position.push(from, 0, 0.92, from + wide * 0.96, 0, 0.92, from + wide * 1.25, 0, tall);
    uv.push(0.25, 1, 0.25, 1, 0.25, 2);
    index.push(first, first + 1, first + 2, first + 2, first + 1, first);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Malla de tubos y lascas con la que se arman la cabeza y las patas. `uv.x` es lo pálido y `uv.y` lo que brilla por sí mismo. */
class Sculpture {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];

  private corner(p: THREE.Vector3, pale: number, glow: number): void { this.position.push(p.x, p.y, p.z); this.uv.push(pale, glow); }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, pale: number, glow = 0): void { for (const p of [a, b, c]) this.corner(p, pale, glow); }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, pale: number, glow = 0): void { this.tri(a, b, c, pale, glow); this.tri(a, c, d, pale, glow); }

  /** Une secciones: cada una es un anillo de puntos, siempre con los mismos. */
  loft(rings: ReadonlyArray<readonly THREE.Vector3[]>, pale: (k: number) => number, glow = 0): void {
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < rings[i].length; k++) {
      const n = (k + 1) % rings[i].length;
      this.quad(rings[i - 1][k], rings[i][k], rings[i][n], rings[i - 1][n], pale(k), glow);
    }
  }

  /** Tubo que se afina a lo largo de una curva. */
  tube(points: readonly THREE.Vector3[], from: number, to: number, pale: number, glow = 0, steps = 10, sides = 5): void {
    const curve = new THREE.CatmullRomCurve3([...points]), up = new THREE.Vector3(0, 1, 0.13).normalize(), rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = curve.getPoint(t), along = curve.getTangent(t), side = new THREE.Vector3().crossVectors(along, up).normalize(), over = new THREE.Vector3().crossVectors(side, along), r = from + (to - from) * t;
      rings.push(Array.from({ length: sides }, (_, k) => { const a = (k / sides) * Math.PI * 2; return p.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(over, Math.sin(a) * r); }));
    }
    this.loft(rings, () => pale, glow);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.computeVertexNormals();
    return geometry;
  }
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Cabeza de dragón de río: hocico largo, quijada abierta, cuernos de dos puntas, bigotes y melena. Mira hacia +z y el cuello mide 0,62. */
function headGeometry(): THREE.BufferGeometry {
  const s = new Sculpture();
  /** Sección de la cabeza: ancho, techo y suelo, con los pómulos marcados. */
  const slice = (z: number, wide: number, top: number, low: number): THREE.Vector3[] =>
    [v(0, top, z), v(wide * 0.62, top * 0.86 + low * 0.14, z), v(wide, top * 0.35 + low * 0.65, z), v(wide * 0.7, low, z), v(-wide * 0.7, low, z), v(-wide, top * 0.35 + low * 0.65, z), v(-wide * 0.62, top * 0.86 + low * 0.14, z)];
  const pale = (k: number): number => (k === 3 ? 1 : k === 2 || k === 4 ? 0.45 : 0);
  s.loft([slice(-0.5, 0.62, 0.62, -0.6), slice(0, 0.8, 0.82, -0.42), slice(0.45, 0.82, 0.86, -0.2), slice(0.85, 0.6, 0.6, -0.1), slice(1.35, 0.44, 0.4, -0.06), slice(1.95, 0.46, 0.44, -0.08), slice(2.25, 0.4, 0.36, -0.12), slice(2.4, 0.18, 0.12, -0.1)], pale);
  // Quijada, colgando de la bisagra.
  const jaw = (z: number, wide: number, top: number, low: number, drop: number): THREE.Vector3[] => slice(z, wide, top - drop, low - drop);
  s.loft([jaw(-0.1, 0.6, -0.36, -0.66, 0), jaw(0.5, 0.52, -0.34, -0.62, 0.12), jaw(1.2, 0.36, -0.36, -0.58, 0.34), jaw(1.8, 0.3, -0.34, -0.54, 0.52), jaw(2.05, 0.14, -0.38, -0.48, 0.58)], (k) => (k === 0 ? 1 : 0.35));
  for (const x of [1, -1]) {
    // Colmillos, ojos, cejas, cuernos, orejas y bigotes.
    for (const [z, y, tall, wide] of [[2.05, -0.1, 0.42, 0.36], [1.6, -0.07, 0.24, 0.4], [1.25, -0.06, 0.2, 0.4]] as const) s.tri(v(x * wide, y, z + 0.08), v(x * wide, y, z - 0.08), v(x * wide * 0.92, y - tall, z), 1, 0.7);
    for (const [z, y, tall] of [[1.9, -0.86, 0.34], [1.45, -0.74, 0.2]] as const) s.tri(v(x * 0.26, y, z + 0.07), v(x * 0.26, y, z - 0.07), v(x * 0.27, y + tall, z), 1, 0.7);
    const eye = v(x * 0.62, 0.5, 0.72);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, b = ((k + 1) / 6) * Math.PI * 2, r = 0.17; s.tri(v(eye.x + x * 0.07, eye.y, eye.z + 0.03), v(eye.x, eye.y + Math.sin(a) * r, eye.z + Math.cos(a) * r), v(eye.x, eye.y + Math.sin(b) * r, eye.z + Math.cos(b) * r), 1, 3.2); }
    s.tube([v(x * 0.46, 0.66, 1.02), v(x * 0.72, 0.86, 0.6), v(x * 0.95, 1.2, 0.05)], 0.12, 0.02, 0.2, 0.25, 5, 4);
    s.tube([v(x * 0.34, 0.8, 0.2), v(x * 0.5, 1.45, -0.35), v(x * 0.78, 1.95, -1.15), v(x * 0.72, 2.5, -1.75)], 0.13, 0.025, 0.85, 0.35, 10, 5);
    s.tube([v(x * 0.56, 1.6, -0.55), v(x * 0.98, 1.85, -0.5), v(x * 1.18, 2.3, -0.62)], 0.08, 0.02, 0.85, 0.35, 5, 4);
    s.tube([v(x * 0.4, 0.14, 2.1), v(x * 1.05, 0.5, 2.3), v(x * 1.75, 0.2, 1.5), v(x * 1.95, 0.75, 0.2), v(x * 1.5, 0.35, -1.4), v(x * 1.75, 0.8, -2.9)], 0.055, 0.012, 0.9, 0.5, 22, 4);
    s.tri(v(x * 0.7, 0.5, 0.1), v(x * 0.66, 0.2, -0.1), v(x * 1.35, 0.75, -0.5), 0.3, 0.1);
    // Barbas bajo la quijada.
    for (const z of [0.6, 1.1, 1.6]) s.tri(v(x * 0.2, -0.95, z + 0.12), v(x * 0.2, -0.95, z - 0.14), v(x * 0.26, -1.65, z - 0.5), 0.8, 0.15);
  }
  // La melena: lenguas de luz que salen de la nuca y se echan hacia atrás.
  for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 13; k++) {
    const a = -0.75 + (k / 12) * (Math.PI + 1.5), r = 0.66 + ring * 0.05, z = 0.05 - ring * 0.34, long = 1.05 + 0.5 * Math.abs(Math.sin(k * 2.7 + ring * 1.9)), wide = 0.16;
    const spot = (angle: number, reach: number, back: number): THREE.Vector3 => v(Math.cos(angle) * reach, Math.sin(angle) * reach, z - back);
    s.tri(spot(a - wide, r, 0), spot(a + wide, r, 0), spot(a + 0.1, r + long * 0.5, long * 0.9), 0.55, 0.2);
    s.tri(spot(a + 0.1, r + long * 0.5, long * 0.9), spot(a + wide, r, 0), spot(a + 0.16, r + long * 0.44, long * 1.9), 0.75, 0.3);
  }
  return s.build();
}

/** Un par de patas cortas, dobladas hacia atrás, con cuatro garras abiertas. Miran hacia +z y salen de un cuerpo de radio 1. */
function legsGeometry(): THREE.BufferGeometry {
  const s = new Sculpture();
  for (const x of [1, -1]) {
    s.tube([v(x * 0.7, -0.3, 0.3), v(x * 1.35, -0.75, -0.2), v(x * 1.55, -1.25, -0.65)], 0.36, 0.2, 0.1, 0, 5, 6);
    s.tube([v(x * 1.55, -1.2, -0.65), v(x * 1.6, -1.6, 0.05), v(x * 1.65, -1.85, 0.6)], 0.22, 0.13, 0.25, 0, 5, 6);
    for (const [dx, dz] of [[-0.42, 0.5], [-0.12, 0.72], [0.22, 0.68], [0.5, 0.4]]) s.tube([v(x * 1.65, -1.85, 0.6), v(x * (1.65 + dx * 0.7), -1.8, 0.6 + dz * 0.8), v(x * (1.65 + dx), -2.2, 0.6 + dz)], 0.1, 0.015, 0.9, 0.5, 4, 4);
    // Mechón de fuego en el codo.
    for (const k of [0, 1, 2]) s.tri(v(x * 1.5, -1.05 - k * 0.12, -0.55), v(x * 1.62, -1.3 - k * 0.1, -0.6), v(x * (1.7 + k * 0.1), -0.7 - k * 0.32, -1.7 + k * 0.2), 0.7, 0.3);
  }
  return s.build();
}

const TURN = new THREE.Matrix4();

/** Dragón de luz que nada por un camino cerrado: el cuerpo entero sigue a la cabeza, como el de una serpiente. */
export class Dragon implements Living {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly head = { value: 0 };
  private readonly path: Path;
  private readonly skull: THREE.Mesh;
  private readonly legs: THREE.Mesh[];
  /** Puntos del camino que ocupa el cuerpo, y los que avanza por segundo. */
  private readonly span: number;
  private readonly pace: number;
  private readonly here = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly aside = new THREE.Vector3();
  private readonly over = new THREE.Vector3();

  constructor(private readonly plan: DragonPlan) {
    this.path = new Path(plan.path);
    this.span = (plan.length / this.path.length) * SAMPLES;
    this.pace = (plan.speed / this.path.length) * SAMPLES;
    const shared = { time: this.time, back: { value: plan.back }, belly: { value: plan.belly } };
    const body = new THREE.Mesh(bodyGeometry(), new THREE.ShaderMaterial({
      ...HOLOGRAM, side: THREE.FrontSide,
      uniforms: { ...shared, head: this.head, path: { value: this.path.texture }, span: { value: this.span }, girth: { value: plan.girth } },
      vertexShader: `
uniform highp sampler2D path;
uniform float head;
uniform float span;
uniform float girth;
varying vec2 vUv;
varying float vAlong;
varying vec3 vSide;
varying vec3 vToEye;
varying vec3 vWorld;
vec3 spot( float at ) {
  float i = floor( at );
  int k = int( mod( i, ${SAMPLES.toFixed(1)} ) );
  return mix( texelFetch( path, ivec2( k, 0 ), 0 ).xyz, texelFetch( path, ivec2( k + 1 == ${SAMPLES} ? 0 : k + 1, 0 ), 0 ).xyz, at - i );
}
void main() {
  float t = position.x, at = head - t * span;
  vec3 along = normalize( spot( at + 3.0 ) - spot( at - 3.0 ) ), side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), along ) ), over = cross( along, side );
  float thick = ( 0.62 + 0.38 * min( 1.0, t / 0.14 ) ) * pow( max( 0.0, 1.0 - t ), 0.55 ) * girth;
  vec3 out_ = side * position.y + over * position.z, world = spot( at ) + out_ * thick;
  vUv = uv;
  vAlong = t * span;
  vSide = uv.y > 0.5 ? side : normalize( out_ );
  vWorld = world;
  vToEye = cameraPosition - world;
  gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
}`,
      fragmentShader: `
varying vec2 vUv;
varying float vAlong;
${LIGHT}
void main() {
  vec4 skin;
  if ( vUv.y > 0.5 ) skin = hologram( 0.35, 0.5 + 0.5 * vUv.y, 0.28 * ( vUv.y - 1.0 ) );
  else {
    // Escamas al tresbolillo, y el vientre a bandas.
    float low = smoothstep( 0.1, 0.17, abs( fract( vUv.x + 0.25 ) - 0.5 ) - 0.27 ), row = vAlong * ${(this.path.length / SAMPLES / 62).toFixed(4)};
    vec2 scale = vec2( vUv.x * 18.0 + 0.5 * mod( floor( row ), 2.0 ), fract( row ) );
    float edge = length( vec2( ( fract( scale.x ) - 0.5 ) * 1.05, scale.y * 0.62 ) ), plate = 1.0 - smoothstep( 0.42, 0.62, edge ), lip = smoothstep( 0.4, 0.5, edge ) * plate;
    float band = smoothstep( 0.08, 0.2, fract( row * 0.5 ) ), clear = 1.0 - smoothstep( 1500.0, 5200.0, length( vToEye ) );
    float relief = mix( 0.45, mix( 0.25 + 0.35 * plate + 0.9 * lip, band * 0.8, low ), clear );
    // Una ola de luz lo recorre de la cabeza a la cola.
    float wave = pow( 0.5 + 0.5 * cos( vAlong * 0.09 - time * 3.2 ), 9.0 );
    skin = hologram( low, relief, 0.32 * wave * ( 0.4 + relief ) );
  }${FINISH}
}`,
    }));
    const part = (geometry: THREE.BufferGeometry): THREE.Mesh => new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      ...HOLOGRAM, side: THREE.DoubleSide, forceSinglePass: true, uniforms: shared,
      vertexShader: `
varying vec2 vUv;
varying vec3 vSide;
varying vec3 vToEye;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vSide = mat3( modelMatrix ) * normal;
  vWorld = world.xyz;
  vToEye = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: `
varying vec2 vUv;
${LIGHT}
void main() {
  vec4 skin = hologram( vUv.x, 0.6, vUv.y );${FINISH}
}`,
    }));
    this.skull = part(headGeometry());
    const pair = legsGeometry();
    this.legs = LEGS.map(() => part(pair));
    body.frustumCulled = false;
    for (const mesh of [body, this.skull, ...this.legs]) { mesh.renderOrder = 3; this.group.add(mesh); }
    for (const mesh of [this.skull, ...this.legs]) mesh.matrixAutoUpdate = false;
    this.animate(0);
  }

  animate(seconds: number): void {
    this.time.value = seconds % 900;
    this.head.value = (seconds * this.pace + (this.plan.from ?? 0) * SAMPLES) % SAMPLES;
    this.place(this.skull, 0, this.plan.girth);
    this.legs.forEach((legs, i) => this.place(legs, LEGS[i], this.plan.girth * thickness(LEGS[i])));
  }

  /** Pone una pieza sobre el espinazo, mirando hacia donde nada. */
  private place(mesh: THREE.Mesh, t: number, size: number): void {
    const { here, along, aside, over, path } = this, at = this.head.value - t * this.span;
    path.at(at + 3, along).sub(path.at(at - 3, here)).normalize();
    aside.set(0, 1, 0).cross(along).normalize();
    over.crossVectors(along, aside);
    path.at(at, here);
    mesh.matrix.makeBasis(aside, over, along).multiply(TURN.makeScale(size, size, size)).setPosition(here);
    mesh.matrixWorldNeedsUpdate = true;
  }
}
