import * as THREE from 'three';
import type { Random } from '../../generator/courseCode';
import type { Living } from '../cityLife';
import { HOLOGRAM } from './dragons';

/** Un cardumen: de dónde a dónde salta, lo que se abre a los lados, hasta dónde sube y cuántas van. */
export interface Shoal { readonly from: THREE.Vector3; readonly to: THREE.Vector3; readonly aside: readonly [number, number]; readonly height: number; readonly count: number }

/** Lo que tarda una carpa en ir y volver a salir, en segundos, y qué parte de ese tiempo está a la vista. */
const PERIOD = 4.2;
const ALOFT = 0.62;
/** Lo que se hunden por debajo de donde salen: aparecen y desaparecen en el vacío. */
const DIVE = 420;

/** Carpa mirando hacia +z, de unas dos unidades de largo: cuerpo, aletas y una cola de velo. `uv.x` va de la cabeza a la cola y `uv.y` dice si es aleta. */
function carpGeometry(): THREE.BufferGeometry {
  const position: number[] = [], uv: number[] = [];
  const put = (x: number, y: number, z: number, fin: number): void => { position.push(x, y, z); uv.push((1 - z) / 2.6, fin); };
  const rings: ReadonlyArray<readonly [number, number, number]> = [[1, 0.02, 0.03], [0.84, 0.16, 0.18], [0.5, 0.27, 0.32], [0.1, 0.29, 0.35], [-0.35, 0.2, 0.25], [-0.75, 0.08, 0.12]], sides = 8;
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) {
    const spot = ([z, wide, tall]: readonly [number, number, number], n: number): [number, number, number, number] => { const a = (n / sides) * Math.PI * 2; return [Math.cos(a) * wide, Math.sin(a) * tall, z, 0]; };
    const a = spot(rings[i - 1], k), b = spot(rings[i], k), c = spot(rings[i], k + 1), d = spot(rings[i - 1], k + 1);
    for (const p of [a, c, b, a, d, c]) put(...p);
  }
  const fin = (...points: ReadonlyArray<readonly [number, number, number]>): void => { for (const [x, y, z] of points) put(x, y, z, 1); };
  for (const y of [1, -1]) { fin([0, 0.02, -0.68], [0, y * 0.5, -1.3], [0, y * 0.12, -1.12]); fin([0, 0.02, -0.68], [0, y * 0.5, -1.3], [0, y * 0.62, -1.6]); }
  fin([0, 0.3, 0.4], [0, 0.62, 0.02], [0, 0.22, -0.42]);
  for (const x of [1, -1]) { fin([x * 0.22, -0.08, 0.5], [x * 0.72, -0.3, 0.1], [x * 0.24, -0.12, 0.2]); fin([x * 0.16, -0.12, -0.2], [x * 0.42, -0.36, -0.55], [x * 0.14, -0.12, -0.42]); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Carpas de luz que saltan por donde se ataja: enseñan el camino por el aire sin un solo cartel. */
export function createCarps(shoals: readonly Shoal[], random: Random): Living {
  const time = { value: 0 }, from: number[] = [], to: number[] = [], traits: number[] = [];
  for (const shoal of shoals) for (let i = 0; i < shoal.count; i++) {
    const way = new THREE.Vector3().subVectors(shoal.to, shoal.from), aside = new THREE.Vector3(way.z, 0, -way.x).normalize(), [near, far] = shoal.aside;
    // A los dos lados del vuelo de las naves, nunca en medio.
    const off = (i % 2 ? 1 : -1) * (near + (far - near) * random()), slip = (random() - 0.5) * 0.16;
    const a = shoal.from.clone().addScaledVector(aside, off).addScaledVector(way, slip), b = shoal.to.clone().addScaledVector(aside, off * 1.05).addScaledVector(way, slip);
    from.push(a.x, a.y, a.z);
    to.push(b.x, b.y, b.z);
    traits.push((i + random() * 0.6) / shoal.count, shoal.height * (0.8 + 0.4 * random()), 78 + 58 * random(), random());
  }
  const base = carpGeometry(), geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  geometry.setAttribute('uv', base.getAttribute('uv'));
  geometry.setAttribute('origin', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
  geometry.setAttribute('goal', new THREE.InstancedBufferAttribute(new Float32Array(to), 3));
  geometry.setAttribute('traits', new THREE.InstancedBufferAttribute(new Float32Array(traits), 4));
  geometry.instanceCount = traits.length / 4;
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    ...HOLOGRAM, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { time },
    vertexShader: `
attribute vec3 origin;
attribute vec3 goal;
attribute vec4 traits;
uniform float time;
varying vec2 vUv;
varying vec3 vSide;
varying vec3 vToEye;
varying vec3 vSkin;
varying float vShow;
void main() {
  float turn = fract( time / ${PERIOD.toFixed(1)} - traits.x ), t = min( 1.0, turn / ${ALOFT.toFixed(2)} ), arch = 4.0 * t * ( 1.0 - t );
  vec3 way = goal - origin, spot = origin + way * t + vec3( 0.0, traits.y * arch - ${DIVE.toFixed(1)} * ( 1.0 - arch ), 0.0 );
  vec3 along = normalize( way + vec3( 0.0, ( traits.y + ${DIVE.toFixed(1)} ) * 4.0 * ( 1.0 - 2.0 * t ), 0.0 ) ), side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), along ) ), over = cross( along, side );
  // Colea: cuanto más atrás, más.
  float tail = max( 0.0, 0.5 - position.z ), sway = sin( time * 15.0 + traits.w * 40.0 - tail * 2.2 ) * tail * tail * 0.17;
  vec3 local = side * ( position.x + sway ) + over * position.y + along * position.z;
  vec3 world = spot + local * traits.z;
  vUv = uv;
  vSkin = position + traits.w * 7.0;
  vSide = side * normal.x + over * normal.y + along * normal.z;
  vToEye = cameraPosition - world;
  vShow = smoothstep( 0.0, 0.14, t ) * ( 1.0 - smoothstep( 0.86, 1.0, t ) ) * step( turn, ${ALOFT.toFixed(2)} );
  gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
}`,
    fragmentShader: `
uniform float time;
varying vec2 vUv;
varying vec3 vSide;
varying vec3 vToEye;
varying vec3 vSkin;
varying float vShow;
void main() {
  if ( vShow < 0.01 ) discard;
  float far = length( vToEye ), rim = 1.0 - abs( dot( normalize( vSide ), vToEye / far ) );
  // Manchas de oro sobre blanco, como las de estanque.
  float patch_ = smoothstep( -0.1, 0.25, sin( vSkin.z * 5.2 + vSkin.x * 2.0 ) + 0.5 * sin( vSkin.y * 9.0 + vSkin.z * 3.1 ) );
  vec3 tone = mix( vec3( 1.0, 0.6, 0.3 ), vec3( 1.0, 0.16, 0.02 ), patch_ );
  vec3 light = tone * ( vUv.y > 0.5 ? 0.2 + 0.42 * vUv.x : 0.5 + 1.3 * rim * rim ) * ( 0.85 + 0.15 * sin( gl_FragCoord.y * 1.6 - time * 9.0 ) );
  gl_FragColor = vec4( light, vUv.y > 0.5 ? 0.18 : 0.5 ) * vShow;
  #include <colorspace_fragment>
}`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const group = new THREE.Group();
  group.add(mesh);
  return { group, animate(seconds) { time.value = seconds % (PERIOD * 200); } };
}
