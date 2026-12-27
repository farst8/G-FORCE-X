import * as THREE from 'three';
import { Vec3 } from '../../math/vec3';
import { CIRCUS_PLACES } from '../../track/circusCircuit';
import type { Living } from '../cityLife';
import type { TrackClearance } from '../clearance';
import { standBox, strut } from '../islands';
import { MeshBuilder } from '../meshBuilder';
import { livingLight } from './monument';

/** Alrededor de la noria dan las dos volteretas. Su centro es el de ellas; el eje sale por los lados, por donde no hay calzada. */
export const WHEEL = { x: CIRCUS_PLACES.coil.x, y: CIRCUS_PLACES.coil.y + 1798, z: CIRCUS_PLACES.coil.z, radius: 960 } as const;
const HALF = 170;
const SPOKES = 16;
const RIM = 48;
const TURN = 0.085;
/** El eje asoma por fuera de la calzada, y ahí lo cogen dos pares de patas. */
const AXLE = 1500;
const STANCE = 1450;

const STEEL = 0x4a4258;
const DARK = 0x2a2536;
const GOLD = 0xffb52e;
const PINK = 0xff3f8e;
const CYAN = 0x4fd8ff;

/** Góndola colgada de su sitio en la rueda, con la ventana encendida. */
function gondola(): THREE.BufferGeometry {
  const solid = new MeshBuilder(), glow = new MeshBuilder(), sides = 8;
  const ring = (y: number, r: number, k: number): Vec3 => { const a = ((k + 0.5) / sides) * Math.PI * 2; return new Vec3(Math.cos(a) * r * 1.25, y, Math.sin(a) * r); };
  const band = (y0: number, r0: number, y1: number, r1: number, color: number, out: MeshBuilder): void => { for (let k = 0; k < sides; k++) out.quad(ring(y0, r0, k + 1), ring(y0, r0, k), ring(y1, r1, k), ring(y1, r1, k + 1), color); };
  band(-190, 22, -165, 62, 0xb8b0c4, solid);
  band(-165, 62, -118, 72, 0xffffff, solid);
  band(-118, 72, -72, 72, 0xffd08a, glow);
  band(-72, 80, -34, 34, 0xffffff, solid);
  band(-34, 34, -22, 4, 0xb8b0c4, solid);
  strut(solid, new Vec3(-HALF, 0, 0), new Vec3(HALF, 0, 0), 14, 0x8a8296);
  for (const s of [1, -1]) strut(solid, new Vec3(s * 60, 0, 0), new Vec3(s * 30, -44, 0), 10, 0x8a8296);
  return solid.build({ glow });
}

/** La noria: dos aros con sus radios, veinte góndolas que cuelgan siempre derechas y un espectáculo de luz que corre por los radios. */
export function createWheel(solid: MeshBuilder, glow: MeshBuilder, clearance: TrackClearance, ground: number, material: THREE.Material, time: { value: number }): Living {
  const { x, y, z, radius } = WHEEL, group = new THREE.Group(), turning = new THREE.Group(), frame = new MeshBuilder(), lamps = new MeshBuilder();
  const at = (side: number, r: number, turn: number): Vec3 => new Vec3(side, Math.sin(turn * Math.PI * 2) * r, Math.cos(turn * Math.PI * 2) * r);
  for (const side of [HALF, -HALF]) {
    for (let i = 0; i < RIM; i++) {
      strut(frame, at(side, radius, i / RIM), at(side, radius, (i + 1) / RIM), 30, STEEL);
      strut(lamps, at(side * 1.12, radius + 6, (i + 0.08) / RIM), at(side * 1.12, radius + 6, (i + 0.92) / RIM), 13, i % 2 ? GOLD : PINK);
      if (i % 2 === 0) strut(frame, at(side, radius * 0.62, i / RIM), at(side, radius * 0.62, (i + 2) / RIM), 18, DARK);
      if (side > 0 && i % 3 === 0) strut(frame, at(side, radius, i / RIM), at(-side, radius, i / RIM), 14, DARK);
    }
    for (let k = 0; k < SPOKES; k++) {
      strut(frame, at(side * 0.7, 70, k / SPOKES), at(side, radius, k / SPOKES), 17, STEEL);
      strut(frame, at(side, radius * 0.62, k / SPOKES), at(side, radius, (k + 0.5) / SPOKES), 11, DARK);
      strut(frame, at(side, radius * 0.62, (k + 1) / SPOKES), at(side, radius, (k + 0.5) / SPOKES), 11, DARK);
    }
    for (let k = 0; k < 12; k++) { strut(frame, at(side * 0.75, 95, k / 12), at(side * 0.75, 95, (k + 1) / 12), 90, DARK); strut(lamps, at(side * 1.02, 95, k / 12), at(side * 1.02, 95, (k + 1) / 12), 22, CYAN); }
  }
  turning.add(new THREE.Mesh(frame.build({ glow: lamps }), material));

  // El espectáculo: un disco de luz entre los dos aros. Los radios se encienden en abanicos, ondas y pétalos, y cambian cada pocos segundos.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.97, 64).rotateY(Math.PI / 2), livingLight(time, `
  vec2 p = ( vUv - 0.5 ) * 2.0;
  float r = length( p ), a = atan( p.y, p.x ) / 6.2832 + 0.5, ray = a * 64.0, in_ = abs( fract( ray ) - 0.5 ) * 2.0;
  // Cada radio es una tira de luces del mismo grosor de punta a punta.
  float wide = 0.011 * 64.0 / ( 6.2832 * max( r, 0.12 ) ), soft = fwidth( ray ) * 2.0 + 0.02, line = 1.0 - smoothstep( wide, wide + soft, 1.0 - in_ );
  float show = floor( mod( time / 7.0, 3.0 ) ), blend_ = smoothstep( 0.0, 0.12, fract( time / 7.0 ) ) * ( 1.0 - smoothstep( 0.9, 1.0, fract( time / 7.0 ) ) );
  float waves = pow( 0.5 + 0.5 * cos( 6.2832 * ( r * 2.6 - time * 0.55 ) ), 2.0 );
  float petals = smoothstep( 0.05, - 0.05, r - 0.55 - 0.42 * cos( 6.2832 * ( a * 8.0 + time * 0.12 ) ) );
  float swirl = pow( 0.5 + 0.5 * cos( 6.2832 * ( a * 4.0 + r * 1.3 - time * 0.4 ) ), 2.0 );
  float lit = show < 0.5 ? waves : show < 1.5 ? petals : swirl;
  vec3 warm = mix( vec3( 1.0, 0.16, 0.42 ), vec3( 1.0, 0.62, 0.12 ), r ), cold = mix( vec3( 0.45, 0.18, 1.0 ), vec3( 0.16, 0.75, 1.0 ), r );
  vec3 tone = show < 0.5 ? mix( warm, cold, 0.5 + 0.5 * sin( time * 0.5 + r * 4.0 ) ) : show < 1.5 ? mix( cold, warm, petals ) : mix( warm, cold, swirl );
  float close = smoothstep( 260.0, 1500.0, length( vToEye ) );
  color = tone * ( line * ( 0.06 + 1.05 * lit * blend_ ) + 0.085 * lit * blend_ ) * smoothstep( 0.1, 0.16, r ) * close;`));
  disc.renderOrder = 4;
  turning.add(disc);
  turning.position.set(x, y, z);
  group.add(turning);

  const pods = new THREE.InstancedMesh(gondola(), material, 20), tone = new THREE.Color(), place = new THREE.Matrix4();
  for (let i = 0; i < pods.count; i++) pods.setColorAt(i, tone.set([0x8a1a2c, 0xa86a14, 0x24507e, 0x5a2a86][i % 4]));
  pods.frustumCulled = false;
  group.add(pods);

  // Eje y patas: por fuera de las dos volteretas.
  strut(solid, new Vec3(x - AXLE - 120, y, z), new Vec3(x + AXLE + 120, y, z), 120, DARK);
  for (const s of [1, -1]) {
    const hub = new Vec3(x + s * AXLE, y, z);
    standBox(solid, hub.x, hub.y - 130, hub.z, 190, 260, 260, STEEL, DARK);
    standBox(glow, hub.x + s * 98, hub.y - 60, hub.z, 8, 120, 120, GOLD);
    for (const end of [1, -1]) {
      const foot = new Vec3(hub.x + s * 260, ground, z + end * STANCE);
      if (clearance.crosses(hub, foot)) continue;
      strut(solid, hub, foot, 120, STEEL);
      strut(glow, new Vec3(hub.x + s * 66, hub.y - 120, z + end * 40), new Vec3(foot.x + s * 66, foot.y, foot.z), 12, end > 0 ? PINK : GOLD);
      for (let k = 1; k < 6; k++) {
        const a = new Vec3().lerpVectors(hub, foot, k / 6);
        if (end > 0) strut(solid, a, new Vec3(a.x, a.y, 2 * z - a.z), 44, DARK);
        strut(solid, a, new Vec3().lerpVectors(hub, new Vec3(foot.x, foot.y, z - end * STANCE), (k + 1) / 6), 26, DARK);
      }
    }
  }
  return {
    group,
    animate(seconds) {
      const turn = seconds * TURN;
      turning.rotation.x = -turn;
      for (let i = 0; i < pods.count; i++) {
        const a = turn + (i / pods.count) * Math.PI * 2;
        pods.setMatrixAt(i, place.makeTranslation(x, y + Math.sin(a) * radius, z + Math.cos(a) * radius));
      }
      pods.instanceMatrix.needsUpdate = true;
    },
  };
}
