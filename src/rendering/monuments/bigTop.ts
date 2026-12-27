import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3 } from '../../math/vec3';
import { standBox, strut } from '../islands';
import type { MeshBuilder } from '../meshBuilder';
import { LIGHT_BLENDING } from '../wetRoad';
import type { Bulbs } from './bulbs';
import { livingSkin } from './monument';

/** La carpa: dónde está, lo que mide por abajo, a qué altura quedan los faldones y la punta del mástil, y los mástiles de alrededor que levantan la lona. */
export const TENT = { x: -2600, z: 7700, radius: 3150, eaves: 260, peak: 3700, masts: 8, ring: 0.6, lift: 760 } as const;
const STAKES = 16;
const STRIPES = 32;
const SCARLET = 0x7a1620;
const IRON = 0x2c2632;
const GOLD = 0xffb52e;
const PINK = 0xff3f8e;

const mastAt = (k: number): readonly [number, number] => { const a = ((k + 0.5) / TENT.masts) * Math.PI * 2; return [Math.cos(a) * TENT.radius * TENT.ring, Math.sin(a) * TENT.radius * TENT.ring]; };

/** Altura de la lona: una punta en el mástil del centro y otra, más baja, en cada uno de los de alrededor; entre medias, cuelga. */
export function canvasHeight(dx: number, dz: number): number {
  const t = 1 - Math.min(1, Math.hypot(dx, dz) / TENT.radius);
  let tent = 0;
  for (let k = 0; k < TENT.masts; k++) { const [mx, mz] = mastAt(k); tent = Math.max(tent, Math.exp(-Math.hypot(dx - mx, dz - mz) / 420)); }
  return TENT.eaves + (TENT.peak - TENT.eaves) * (0.3 * t + 0.7 * t ** 3.4) + TENT.lift * tent;
}

/** Lona a rayas, encendida desde dentro: se le notan las costuras, los pliegues y las sombras de lo que pasa detrás. */
const CANVAS = `
  vec2 from = vPlace.xz - vec2( ${TENT.x.toFixed(1)}, ${TENT.z.toFixed(1)} );
  float turn = atan( from.y, from.x ) / 6.2832 + 0.5, stripe = turn * ${STRIPES.toFixed(1)}, in_ = fract( stripe ), soft = fwidth( stripe ) + 0.01;
  float far = length( vToEye ), away = length( from ) / ${TENT.radius.toFixed(1)}, high = ( vPlace.y - ${TENT.eaves.toFixed(1)} ) / ${(TENT.peak - TENT.eaves).toFixed(1)};
  float pale = step( 0.5, fract( stripe * 0.5 ) ), seam = 1.0 - smoothstep( 0.02, 0.02 + soft, min( in_, 1.0 - in_ ) );
  vec3 cloth = mix( vec3( 0.3, 0.012, 0.03 ), vec3( 0.36, 0.27, 0.2 ), pale );
  vec3 side = normalize( vSide );
  float key = 0.5 + 0.5 * dot( side, normalize( vec3( - 0.5, 0.6, 0.62 ) ) ), fold = 0.86 + 0.14 * sin( stripe * 25.13 ) * smoothstep( 0.25, 0.9, away );
  color = cloth * ( 0.12 + 0.36 * key * key ) * fold;
  // La luz de dentro: más fuerte abajo, donde está la pista, y con sombras enormes que dan vueltas.
  float show = 0.62 + 0.38 * drift( vec2( turn * 14.0 - time * 0.35, high * 5.0 + time * 0.11 ) );
  float inner = exp( - max( 0.0, high ) * 3.0 ) * show;
  color += cloth * vec3( 2.0, 1.15, 0.55 ) * inner * ( 0.8 + 0.2 * sin( time * 1.3 ) );
  color *= 1.0 - 0.55 * seam * ( 1.0 - smoothstep( 6000.0, 16000.0, far ) );`;

/** La lona, sus faldones y la pared, los mástiles, los vientos y las guirnaldas. */
export function raiseTent(group: THREE.Group, solid: MeshBuilder, glow: MeshBuilder, bulbs: Bulbs, time: { value: number }, ground: number): void {
  const { x, z, radius, eaves } = TENT, around = STRIPES * 4, rings = 26, position: number[] = [], index: number[] = [];
  // De la punta a los faldones, apretando los anillos donde la lona se empina.
  for (let i = 0; i <= rings; i++) for (let k = 0; k < around; k++) {
    const r = radius * (i / rings) ** 1.25, a = (k / around) * Math.PI * 2, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    position.push(x + dx, canvasHeight(dx, dz), z + dz);
  }
  // Faldón de ondas, y la pared hasta el suelo.
  for (const [r, h] of [[radius * 1.012, null], [radius * 0.95, eaves - 60], [radius * 0.95, ground]] as const) for (let k = 0; k < around; k++) {
    const a = (k / around) * Math.PI * 2, wave = eaves - 90 - 130 * Math.abs(Math.sin((k / 4) * Math.PI));
    position.push(x + Math.cos(a) * r, h ?? wave, z + Math.sin(a) * r);
  }
  const quad = (i: number, j: number, k: number): void => { const n = (k + 1) % around, a = i * around + k, b = i * around + n, c = j * around + n, d = j * around + k; index.push(a, b, c, a, c, d); };
  for (let i = 0; i <= rings; i++) for (let k = 0; k < around; k++) quad(i, i + 1, k);
  for (let k = 0; k < around; k++) quad(rings + 2, rings + 3, k);
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((position.length / 3) * 2).fill(0), 2));
  cloth.setIndex(index);
  cloth.computeVertexNormals();
  group.add(new THREE.Mesh(cloth, livingSkin(time, CANVAS, THREE.DoubleSide)));

  // Mástil mayor, con su corona de luces y una estrella en la punta; y los de alrededor, con banderola.
  const top = canvasHeight(0, 0);
  strut(solid, new Vec3(x, top - 200, z), new Vec3(x, top + 900, z), 58, IRON);
  for (const [h, w] of [[40, 330], [150, 230], [250, 150]] as const) { standBox(solid, x, top + h, z, w, 34, w, SCARLET); standBox(glow, x, top + h + 10, z, w + 10, 12, w + 10, GOLD); }
  for (let k = 0; k < TENT.masts; k++) {
    const [mx, mz] = mastAt(k), y = canvasHeight(mx, mz), head = new Vec3(x + mx, y + 330, z + mz);
    strut(solid, new Vec3(x + mx, y - 120, z + mz), head, 34, IRON);
    standBox(glow, x + mx, y + 330, z + mz, 46, 46, 46, k % 2 ? PINK : GOLD);
    const tip = new Vec3(head.x + 260, head.y - 95, head.z + 40), low = new Vec3(head.x, head.y - 190, head.z);
    for (const [a, b, c] of [[head, tip, low], [low, tip, head]] as const) glow.tri(a, b, c, k % 2 ? 0xb02a5e : 0xb0741c);
    // Guirnaldas: del mástil mayor a los de alrededor, y de ellos a los postes de fuera.
    bulbs.string(new Vec3(x, top + 700, z), head, 260, 105, GOLD, 40);
    for (const side of [-0.5, 0.5]) {
      const a = ((k + 0.5 + side) / TENT.masts) * Math.PI * 2 + (side * Math.PI) / STAKES, post = new Vec3(x + Math.cos(a) * radius * 1.24, eaves + 420, z + Math.sin(a) * radius * 1.24);
      strut(solid, new Vec3(post.x, ground, post.z), post, 34, IRON);
      standBox(glow, post.x, post.y, post.z, 52, 52, 52, k % 2 ? GOLD : PINK);
      bulbs.string(head, post, 330, 105, k % 2 ? GOLD : 0xff9a4a, 38);
    }
  }
  // Los faldones, ribeteados, y una franja de bombillas por cada costura de la lona.
  for (let k = 0; k < STRIPES * 4; k++) {
    const a = (k / (STRIPES * 4)) * Math.PI * 2;
    bulbs.put({ x: x + Math.cos(a) * radius * 1.02, y: eaves - 40, z: z + Math.sin(a) * radius * 1.02 }, k % 2 ? PINK : GOLD, k / 8, 44);
  }
  for (let k = 0; k < STRIPES; k += 2) for (let i = 1; i < 12; i++) {
    const a = (k / STRIPES) * Math.PI * 2, r = (radius * (12 - i)) / 12, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    bulbs.put({ x: x + dx, y: canvasHeight(dx, dz) + 24, z: z + dz }, GOLD, i / 5, 30);
  }

  // Estrella de cinco puntas, de pie en lo alto.
  const star = (r0: number, r1: number, i: number): readonly [number, number] => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, Math.sin(a) * r]; };
  for (let i = 0; i < 10; i++) {
    const [a0, b0] = star(330, 135, i), [a1, b1] = star(330, 135, i + 1), y = top + 1130;
    for (const lean of [0, Math.PI / 2]) {
      const c = Math.cos(lean), s = Math.sin(lean);
      strut(glow, new Vec3(x + a0 * c, y + b0, z + a0 * s), new Vec3(x + a1 * c, y + b1, z + a1 * s), 26, lean ? PINK : GOLD);
    }
  }
}

const BEAMS = 6;
const BEAM_STEPS = 10;
/** Cañones de luz que barren las nubes desde alrededor de la carpa. Cada haz es una cinta que siempre mira a la cámara. */
export function createSearchlights(time: { value: number }, ground: number): THREE.Mesh {
  const place: number[] = [], index: number[] = [];
  for (let b = 0; b < BEAMS; b++) for (let i = 0; i <= BEAM_STEPS; i++) for (const side of [-1, 1]) place.push(b, i / BEAM_STEPS, side);
  for (let b = 0; b < BEAMS; b++) for (let i = 0; i < BEAM_STEPS; i++) { const a = (b * (BEAM_STEPS + 1) + i) * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...LIGHT_BLENDING, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { time },
    vertexShader: `
uniform float time;
varying vec2 vBeam;
varying vec3 vTone;
varying float vEye;
void main() {
  float n = position.x, t = position.y, a = ( n + 0.25 ) / ${BEAMS.toFixed(1)} * 6.2832;
  vec3 foot = vec3( ${TENT.x.toFixed(1)} + cos( a ) * ${(TENT.radius * 1.32).toFixed(1)}, ${(ground + 60).toFixed(1)}, ${TENT.z.toFixed(1)} + sin( a ) * ${(TENT.radius * 1.32).toFixed(1)} );
  float sway = a + 0.7 * sin( time * 0.17 + n * 2.1 ), lean = 0.42 + 0.3 * sin( time * 0.23 + n * 1.7 );
  vec3 way = vec3( cos( sway ) * sin( lean ), cos( lean ), sin( sway ) * sin( lean ) ), spot = foot + way * t * 13000.0;
  vec3 side = normalize( cross( way, cameraPosition - spot ) );
  vBeam = vec2( position.z, t );
  vTone = mod( n, 3.0 ) < 0.5 ? vec3( 1.0, 0.8, 0.5 ) : mod( n, 3.0 ) < 1.5 ? vec3( 1.0, 0.4, 0.7 ) : vec3( 0.55, 0.7, 1.0 );
  vEye = length( cameraPosition - spot );
  gl_Position = projectionMatrix * viewMatrix * vec4( spot + side * position.z * ( 70.0 + 620.0 * t ), 1.0 );
}`,
    fragmentShader: `
varying vec2 vBeam;
varying vec3 vTone;
varying float vEye;
void main() {
  float across = 1.0 - vBeam.x * vBeam.x;
  gl_FragColor = vec4( vTone * across * across * pow( 1.0 - vBeam.y, 1.6 ) * 0.17 * smoothstep( 300.0, 2600.0, vEye ), 1.0 );
  #include <colorspace_fragment>
}`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

const SHELLS = 5;
const SPARKS = 130;
/** Lo que tarda un cohete en subir, abrirse y apagarse, en segundos. */
const SHELL_LIFE = 6.5;
/** Fuegos artificiales por encima de la carpa. Todo sale del reloj: cada cohete sube, se abre y cae, y el siguiente ya va por otro sitio y de otro color. */
export function createFireworks(time: { value: number }): THREE.Points {
  const random = seededRandom(1889), way: number[] = [], spark: number[] = [];
  for (let k = 0; k < SHELLS; k++) for (let i = 0; i < SPARKS; i++) {
    const up = random() * 2 - 1, a = random() * Math.PI * 2, flat = Math.sqrt(1 - up * up);
    way.push(Math.cos(a) * flat, up, Math.sin(a) * flat);
    spark.push(k, random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(way, 3));
  geometry.setAttribute('spark', new THREE.Float32BufferAttribute(spark, 2));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...LIGHT_BLENDING, uniforms: { time },
    vertexShader: `
attribute vec2 spark;
uniform float time;
varying vec3 vTone;
float chance( float n ) { return fract( sin( n * 91.345 ) * 47453.5453 ); }
void main() {
  float turn = time / ${SHELL_LIFE.toFixed(1)} + spark.x / ${SHELLS.toFixed(1)}, seed = floor( turn ) * 7.0 + spark.x * 3.0 + 1.0, t = fract( turn );
  float a = chance( seed ) * 6.2832, out_ = 900.0 + 3200.0 * chance( seed + 0.3 );
  vec3 burst = vec3( ${TENT.x.toFixed(1)} + cos( a ) * out_, ${(TENT.peak + 2300).toFixed(1)} + 2200.0 * chance( seed + 0.7 ), ${TENT.z.toFixed(1)} + sin( a ) * out_ );
  // Sube una quinta parte de su vida, con la estela detrás; luego se abre deprisa, frena y cae.
  float rise = t / 0.2, open = max( 0.0, t - 0.2 ) / 0.8, reach = 1500.0 * ( 0.75 + 0.5 * chance( seed + 0.9 ) ) * ( 1.0 - exp( - open * 5.5 ) ) * mix( 1.0, spark.y, 0.22 );
  vec3 spot = open > 0.0 ? burst + position * reach - vec3( 0.0, 1500.0 * open * open, 0.0 ) : burst - vec3( 0.0, 3600.0 * pow( 1.0 - max( 0.0, rise - spark.y * 0.16 ), 2.0 ), 0.0 );
  vec4 view = viewMatrix * vec4( spot, 1.0 );
  gl_Position = projectionMatrix * view;
  float far = max( 1.0, - view.z );
  gl_PointSize = clamp( 60.0 * projectionMatrix[ 1 ][ 1 ] * 900.0 / far, 2.0, 22.0 );
  float hue = chance( seed + 0.5 );
  vec3 tone = hue < 0.28 ? vec3( 1.0, 0.62, 0.18 ) : hue < 0.52 ? vec3( 1.0, 0.2, 0.45 ) : hue < 0.76 ? vec3( 0.3, 0.75, 1.0 ) : vec3( 0.45, 1.0, 0.4 );
  float flicker = 0.6 + 0.4 * sin( time * 34.0 + spark.y * 90.0 );
  vTone = open > 0.0 ? mix( vec3( 1.0, 0.95, 0.8 ), tone, smoothstep( 0.0, 0.12, open ) ) * pow( 1.0 - open, 1.5 ) * mix( 1.0, flicker, smoothstep( 0.25, 0.7, open ) ) * 1.3 : vec3( 1.0, 0.7, 0.35 ) * 0.16 * ( 1.0 - spark.y );
  vTone *= exp( - far * 0.00003 );
}`,
    fragmentShader: `
varying vec3 vTone;
void main() {
  gl_FragColor = vec4( vTone * pow( max( 0.0, 1.0 - length( gl_PointCoord - 0.5 ) * 2.0 ), 1.4 ), 1.0 );
  #include <colorspace_fragment>
}`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}
