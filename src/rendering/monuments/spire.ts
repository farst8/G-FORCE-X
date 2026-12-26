import * as THREE from 'three';
import { Vec3 } from '../../math/vec3';
import { VORTEX_HEART } from '../../track/vortexCircuit';
import { createBeacons } from '../cityLife';
import { TrackClearance } from '../clearance';
import { strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import type { Monument, MonumentPlan } from './monument';
import { HAZE, livingLight, livingSkin, pullCloser } from './monument';

/** Alto de la aguja sobre el suelo, vueltas que da sobre sí misma, y su silueta: fracción de la altura y radio. */
const TALL = 11200;
const TURNS = 1.35;
const OUTLINE = [[0, 2500], [0.07, 2050], [0.2, 1360], [0.38, 980], [0.55, 1120], [0.68, 1380], [0.76, 1060], [0.9, 470], [1, 90]] as const;
const LOBES = 5;
const SIDES = 100;
const LEVELS = 72;
/** El remolino de nubes: de la punta hacia fuera, abriéndose. */
const FUNNEL = { from: 260, to: 12500, rise: 2700, rings: 34, sides: 80 } as const;

const STEEL = 0x2a2838;
const DARK = 0x15131f;
const VIOLET = 0xb06bff;
const ROSE = 0xff4fb0;
const ICE = 0x7fe0ff;

/** Planchas oscuras con oficinas encendidas en los valles, y el filo de cada aspa ardiendo: pulsos que suben por la espiral. */
const SKIN = `
  float far = length( vToEye ), lobe = abs( fract( vUv.x * ${LOBES.toFixed(1)} ) - 0.5 ) * 2.0, blade = 1.0 - lobe, high = vPlace.y - vUv.y * 0.0;
  vec3 up = normalize( vSide );
  float key = max( 0.0, dot( up, normalize( vec3( 0.12, 0.45, -1.0 ) ) ) ), under = 0.5 - 0.5 * up.y;
  vec2 plate = vec2( vUv.x * 90.0, high / 96.0 ), cell = floor( plate ), in_ = fract( plate );
  float seam = min( min( in_.x, 1.0 - in_.x ) * 1.6, min( in_.y, 1.0 - in_.y ) ), clear = 1.0 - smoothstep( 2600.0, 9000.0, far );
  color = vec3( 0.075, 0.07, 0.1 ) * ( 0.75 + 0.5 * chance( cell ) ) * mix( 1.0, 0.5 + 0.5 * smoothstep( 0.0, 0.05, seam ), clear ) * ( 0.35 + 1.2 * key ) + vec3( 0.05, 0.015, 0.05 ) * under;
  float floor_ = step( 0.52, chance( vec2( cell.y, 5.0 ) ) ), valley = smoothstep( 0.35, 0.75, lobe );
  float pane = step( 0.55, chance( floor( vec2( vUv.x * 720.0, high / 32.0 ) ) ) ) * step( 0.3, fract( vUv.x * 720.0 ) ) * step( 0.4, fract( high / 32.0 ) );
  vec3 lamp = mix( vec3( 1.0, 0.45, 0.8 ), vec3( 0.45, 0.75, 1.0 ), step( 0.6, chance( vec2( cell.y, 9.0 ) ) ) );
  color += lamp * floor_ * valley * mix( 0.14, pane * 0.8, clear );
  float run = high / 2600.0 - time * 0.55, beat = pow( max( 0.0, 0.5 + 0.5 * cos( 6.2832 * run ) ), 10.0 ), edge = smoothstep( 0.86, 0.97, blade ), halo = smoothstep( 0.55, 1.0, blade );
  color += mix( vec3( 0.42, 0.1, 1.0 ), vec3( 1.0, 0.16, 0.6 ), 0.5 + 0.5 * sin( high / 1700.0 ) ) * ( edge * ( 0.5 + 2.0 * beat ) + halo * halo * 0.12 * ( 0.4 + beat ) );`;

/** Nubes en espiral con el temporal por dentro. Se hacen transparentes en los bordes y a lo lejos. */
function funnel(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { time },
    vertexShader: `
varying vec3 vPlace;
varying float vOut;
varying vec3 vToEye;
void main() {
  vPlace = position;
  vOut = uv.y;
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vToEye = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: `
uniform float time;
varying vec3 vPlace;
varying float vOut;
varying vec3 vToEye;
float chance( vec2 p ) { return fract( sin( dot( mod( p, 977.0 ), vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }
float drift( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( chance( i ), chance( i + vec2( 1.0, 0.0 ) ), f.x ), mix( chance( i + vec2( 0.0, 1.0 ) ), chance( i + 1.0 ), f.x ), f.y );
}
float cloud( vec2 p ) { return drift( p ) * 0.5 + drift( p * 2.1 + 17.0 ) * 0.28 + drift( p * 4.6 + 31.0 ) * 0.15 + drift( p * 9.7 + 47.0 ) * 0.07; }
void main() {
  // Los brazos salen de torcer el plano más cuanto más cerca del centro; todo junto gira despacio.
  float away = length( vPlace.xz ), turn = - 2.6 * log( away / 1000.0 ) + time * 0.09, c = cos( turn ), s = sin( turn );
  vec2 p = mat2( c, - s, s, c ) * vPlace.xz / 1500.0 + 300.0;
  float body = cloud( p ), arms = 0.5 + 0.5 * sin( 3.0 * atan( vPlace.z, vPlace.x ) - 7.8 * log( away / 1000.0 ) + time * 0.27 + body * 3.0 );
  float cover = smoothstep( 0.3, 0.68, body * 0.72 + arms * 0.36 );
  float core = exp( - away / 1900.0 );
  // Relámpagos por dentro: alumbran un trozo, laten y se van.
  float slot = floor( time * 0.8 ), late = fract( time * 0.8 ), place = chance( vec2( slot, 3.0 ) ) * 6.2832, reach = 1500.0 + 7000.0 * chance( vec2( slot, 7.0 ) );
  vec2 strike = vec2( cos( place ), sin( place ) ) * reach;
  float flash = exp( - dot( vPlace.xz - strike, vPlace.xz - strike ) / 4.2e6 ) * exp( - late * 5.0 ) * smoothstep( 0.0, 0.05, late );
  vec3 color = mix( vec3( 0.02, 0.012, 0.045 ), vec3( 0.16, 0.085, 0.3 ), body * body * 1.5 );
  color += vec3( 0.55, 0.16, 0.9 ) * core * ( 0.35 + body ) + vec3( 0.3, 0.05, 0.22 ) * arms * body * 0.55 + vec3( 0.62, 0.66, 1.0 ) * flash * ( 0.3 + body ) * 1.3;
  float gone = 1.0 - smoothstep( 16000.0, 23500.0, length( vToEye ) );
  gl_FragColor = vec4( color, cover * 0.94 * smoothstep( 0.0, 0.05, vOut ) * ( 1.0 - smoothstep( 0.55, 1.0, vOut ) ) * gone );
  #include <colorspace_fragment>
}`,
  });
}

const reachAt = (t: number): number => {
  const k = Math.max(1, OUTLINE.findIndex(([at]) => at >= t)), [t0, r0] = OUTLINE[k - 1], [t1, r1] = OUTLINE[k], s = (t - t0) / (t1 - t0), e = s * s * (3 - 2 * s);
  return r0 + (r1 - r0) * e;
};

/** La aguja: cinco aspas de acero retorcidas alrededor de las que se enrosca el tubo de hielo, y encima, el ciclón al que da nombre. */
export const SPIRE: MonumentPlan = {
  clear: [{ from: new THREE.Vector2(VORTEX_HEART.x - 1, VORTEX_HEART.z), to: new THREE.Vector2(VORTEX_HEART.x + 1, VORTEX_HEART.z), room: 2900 }],
  raise(track, ground): Monument {
    const group = new THREE.Group(), time = { value: 0 }, clearance = new TrackClearance(track), solid = new MeshBuilder(), glow = new MeshBuilder();
    const heart = VORTEX_HEART, middle = new THREE.Vector3(heart.x, ground + TALL * 0.6, heart.z);
    const at = (turn: number, r: number, y: number): Vec3 => new Vec3(heart.x + Math.cos(turn) * r, ground + y, heart.z + Math.sin(turn) * r);

    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (let j = 0; j <= LEVELS; j++) for (let i = 0; i <= SIDES; i++) {
      const t = j / LEVELS, u = i / SIDES, blade = Math.abs(((u * LOBES) % 1) - 0.5) * 2, r = reachAt(t) * (1 - 0.46 * (1 - (1 - blade) ** 1.6)), a = u * Math.PI * 2 + t * TURNS * Math.PI * 2, { x, y, z } = at(a, r, t * TALL);
      positions.push(x, y, z);
      uvs.push(u, t);
      if (j < LEVELS && i < SIDES) { const k = j * (SIDES + 1) + i; indices.push(k, k + SIDES + 1, k + 1, k + 1, k + SIDES + 1, k + SIDES + 2); }
    }
    const body = new THREE.BufferGeometry();
    body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    body.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    body.setIndex(indices);
    body.computeVertexNormals();
    group.add(new THREE.Mesh(body, livingSkin(time, SKIN, THREE.DoubleSide)));

    // Aros que la abrazan, sujetos a las aspas, con sus luces a tramos.
    for (const [t, gap, thick] of [[0.13, 420, 120], [0.32, 360, 90], [0.47, 420, 100], [0.62, 520, 130], [0.8, 340, 80]] as const) {
      const r = reachAt(t) + gap, y = t * TALL, n = 60;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        if (clearance.crosses(at(a0, r + thick, y), at(a1, r + thick, y))) continue;
        strut(solid, at(a0, r, y), at(a1, r, y), thick, i % 3 ? STEEL : DARK);
        if (i % 6 !== 5) strut(glow, at(a0 + 0.012, r + thick * 0.56, y), at(a1 - 0.012, r + thick * 0.56, y), thick * 0.2, i % 12 < 6 ? VIOLET : t > 0.5 ? ICE : ROSE);
      }
      for (let k = 0; k < LOBES; k++) { const a = ((k + 0.5) / LOBES + t * TURNS) * Math.PI * 2; for (const lean of [-0.09, 0.09]) strut(solid, at(a, reachAt(t) * 0.86, y - 160), at(a + lean, r, y), thick * 0.4, STEEL); }
    }
    const metal = mixedMaterial();
    metal.defines = { ...metal.defines, HAZE };
    group.add(new THREE.Mesh(solid.build({ glow }), metal));

    // El remolino, y el hilo de luz que lo une con la punta.
    const cone = new THREE.LatheGeometry(Array.from({ length: FUNNEL.rings + 1 }, (_, i) => {
      const t = i / FUNNEL.rings, r = FUNNEL.from * (FUNNEL.to / FUNNEL.from) ** t;
      return new THREE.Vector2(r, FUNNEL.rise * (1 - (1 - t) ** 1.7));
    }), FUNNEL.sides);
    const storm = new THREE.Mesh(cone, funnel(time));
    storm.position.set(heart.x, ground + TALL * 0.965, heart.z);
    storm.renderOrder = -5;
    storm.frustumCulled = false;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(420, 90, 4600, 24, 1, true).translate(heart.x, ground + TALL * 0.985 + 2300, heart.z), livingLight(time, `
  float facing = abs( dot( normalize( vSide ), normalize( vToEye ) ) ), run = fract( vPlace.y / 900.0 - time * 1.6 );
  color = mix( vec3( 0.75, 0.4, 1.0 ), vec3( 1.0, 0.5, 0.85 ), vUv.y ) * pow( facing, 2.0 ) * ( 0.35 + 0.5 * smoothstep( 0.6, 1.0, run ) ) * pow( max( 0.0, 1.0 - vUv.y ), 1.3 );`));
    beam.renderOrder = 3;
    group.add(storm, beam);

    const beacons = createBeacons([0.13, 0.47, 0.62].flatMap((t) => [0, 1, 2, 3].map((k) => { const { x, y, z } = at((k / 4) * Math.PI * 2, reachAt(t) + 640, t * TALL); return new THREE.Vector3(x, y, z); })));
    group.add(beacons.group);
    return {
      group,
      animate(seconds, camera) { time.value = seconds % 900; pullCloser(group, middle, camera); beacons.animate(seconds); },
      contains({ x, y, z }) {
        const t = (y - ground) / TALL;
        return t < 1 && Math.hypot(x - heart.x, z - heart.z) < reachAt(Math.max(0, t)) * 0.9;
      },
    };
  },
};
