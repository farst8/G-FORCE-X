import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3 } from '../../math/vec3';
import { HYPERION_HEARTS, HYPERION_MARKS, hyperionPart } from '../../track/hyperionCircuit';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { createBeacons } from '../cityLife';
import { TrackClearance } from '../clearance';
import { strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { glowTexture } from '../textures';
import type { Monument, MonumentPlan } from './monument';
import { HAZE, livingLight, livingSkin } from './monument';

/** Los dos soles: radio de cada uno, a qué distancia del centro giran y en cuántos segundos dan la vuelta. */
const SUNS = [{ radius: 900, away: 1250, hot: 0 }, { radius: 640, away: 1750, hot: 1 }] as const;
const PERIOD = 46;
/** Los tres aros de la jaula, uno dentro de otro: radio, grueso, y hacia dónde y cuánto giran. */
const CAGE = [
  { radius: 3850, thick: 180, axis: [1, 0, 0.25], speed: 0.05, tilt: 0.5 }, { radius: 3430, thick: 145, axis: [0.2, 0.2, 1], speed: -0.07, tilt: 1.1 }, { radius: 3060, thick: 115, axis: [0.5, 1, 0], speed: 0.1, tilt: 1.5 },
] as const;
/** Hasta dónde llega el aro mayor con sus bloques. */
export const CAGE_REACH = CAGE[0].radius + CAGE[0].thick * 1.6;
/** Los conductos por dentro de los sacacorchos: radio de la jaula, el que le queda donde el otro sacacorchos le pasa al lado, el del chorro, y lo que asoman por arriba y por abajo. */
const DUCT = { cage: 560, waist: 300, core: 170, above: 1500, below: 900, bay: 420 } as const;
/** Rocas del anillo que cruza la pista: cuántas, y a qué distancia de la calzada empiezan y acaban. */
const ROCKS = { count: 460, near: 1200, far: 7600, clear: 700 } as const;

const STEEL = 0x4a423c;
const DARK = 0x221d1b;
const GOLD = 0xb07a2c;
const FIRE = 0xffb03c;
const PALE = 0xfff0cc;

/** Granulación que hierve, manchas más oscuras y un borde encendido. `hot` va del oro al blanco azulado. */
const plasma = (hot: number): string => `
  vec3 up = normalize( vSide );
  float facing = max( 0.0, dot( up, normalize( vToEye ) ) );
  vec2 p = vec2( atan( up.z, up.x ) * 3.0, up.y * 6.0 );
  vec3 q = up * 5.0;
  float cells = drift( q.xy * 2.0 + time * 0.13 + 40.0 ) * drift( q.yz * 2.0 - time * 0.11 + 60.0 ) + drift( q.zx * 2.0 + time * 0.09 + 80.0 ) * 0.5;
  float fine = drift( q.xy * 7.0 - time * 0.4 + 90.0 ) * 0.5 + drift( q.yz * 7.0 + time * 0.36 + 20.0 ) * 0.5;
  float heat = clamp( 1.25 * cells - 0.12 + 0.6 * ( fine - 0.5 ), 0.0, 1.0 );
  vec3 ember = mix( vec3( 0.85, 0.2, 0.02 ), vec3( 0.25, 0.4, 1.0 ), ${hot.toFixed(1)} ), high = mix( vec3( 1.0, 0.72, 0.26 ), vec3( 0.8, 0.92, 1.0 ), ${hot.toFixed(1)} );
  color = mix( ember, high, heat ) * ( 0.5 + 0.75 * heat ) + ember * pow( 1.0 - facing, 2.5 ) * 1.4;`;

/** La jaula de aros, los dos soles y los conductos que llevan su luz por el centro de los sacacorchos. */
export const SUNS_CORE: MonumentPlan = {
  raise(track: Track): Monument {
    const group = new THREE.Group(), time = { value: 0 }, f = createFrame(), clearance = new TrackClearance(track), solid = new MeshBuilder(), glow = new MeshBuilder(), beacons: THREE.Vector3[] = [];
    const height = (mark: number): number => track.sample(track.fromPlan(hyperionPart(mark)), f).pos.y, { curve, helices } = HYPERION_HEARTS;
    const heart = new THREE.Vector3(curve.x, (height(HYPERION_MARKS.curve) + height(HYPERION_MARKS.curveEnd)) / 2 + 500, curve.z);
    const metal = mixedMaterial();
    metal.defines = { ...metal.defines, HAZE };

    // Los soles, cada uno con su corona, y el puente de fuego entre los dos.
    const pair = new THREE.Group(), map = glowTexture();
    pair.position.copy(heart);
    pair.rotation.set(0.35, 0, 0.22);
    const spin = new THREE.Group();
    pair.add(spin);
    SUNS.forEach(({ radius, away, hot }, i) => {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), livingSkin(time, plasma(hot))), x = i ? -away : away;
      ball.position.x = x;
      spin.add(ball);
      for (const [size, opacity] of [[4.6, 0.85], [9.5, 0.4]] as const) {
        const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: hot ? 0x8fb8ff : 0xff9a3c, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        corona.position.x = x;
        corona.scale.setScalar(radius * size);
        spin.add(corona);
      }
    });
    const [a, b] = SUNS, gap = a.away + b.away - a.radius * 0.7 - b.radius * 0.7;
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(300, 380, gap, 24, 8, true).rotateZ(Math.PI / 2).translate((a.away - a.radius * 0.7 + -b.away + b.radius * 0.7) / 2, 0, 0), livingLight(time, `
  float flow = drift( vec2( vUv.x * 6.0 + 30.0, vUv.y * 5.0 - time * 2.2 + 60.0 ) ), facing = abs( dot( normalize( vSide ), normalize( vToEye ) ) );
  color = mix( vec3( 1.0, 0.45, 0.1 ), vec3( 0.6, 0.75, 1.0 ), vUv.y ) * pow( flow, 2.0 ) * 2.2 * facing;`));
    spin.add(bridge);
    group.add(pair);

    // La jaula: aros de acero con costillas de oro y luces por la cara de dentro.
    const hoops = CAGE.map(({ radius, thick, axis, speed, tilt }) => {
      const body = new MeshBuilder(), lamps = new MeshBuilder(), n = 96, at = (i: number, r: number, y = 0): Vec3 => new Vec3(Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r);
      for (let i = 0; i < n; i++) {
        for (const y of [-thick, thick]) strut(body, at(i, radius, y), at(i + 1, radius, y), thick * 0.62, i % 8 ? STEEL : GOLD);
        strut(body, at(i, radius, i % 2 ? thick : -thick), at(i + 1, radius, i % 2 ? -thick : thick), thick * 0.24, DARK);
        if (i % 8 === 0) { strut(body, at(i, radius - thick, 0), at(i, radius + thick * 1.6, 0), thick * 1.5, GOLD); strut(lamps, at(i, radius - thick * 1.25, 0), at(i, radius - thick, 0), thick * 0.9, PALE); }
        if (i % 8 !== 7) strut(lamps, at(i + 0.1, radius - thick * 0.36, thick), at(i + 0.9, radius - thick * 0.36, thick), thick * 0.14, i % 16 < 8 ? FIRE : PALE);
        if (i % 8 !== 7) strut(lamps, at(i + 0.1, radius + thick * 0.36, -thick), at(i + 0.9, radius + thick * 0.36, -thick), thick * 0.14, FIRE);
      }
      const hoop = new THREE.Mesh(body.build({ glow: lamps }), metal), turn = new THREE.Vector3(...axis).normalize();
      hoop.position.copy(heart);
      group.add(hoop);
      return (seconds: number): void => { hoop.quaternion.setFromAxisAngle(turn, tilt + seconds * speed); };
    });

    // Los conductos: un chorro de luz dentro de una celosía, en el eje de cada sacacorchos.
    const flow = livingLight(time, `
  float facing = abs( dot( normalize( vSide ), normalize( vToEye ) ) ), run = vPlace.y / 700.0 + time * 1.7, twist = drift( vec2( vUv.x * 8.0 + 20.0, run * 2.0 + 50.0 ) );
  color = mix( vec3( 1.0, 0.5, 0.12 ), vec3( 1.0, 0.86, 0.55 ), twist ) * pow( facing, 1.4 ) * ( 0.5 + 0.9 * pow( 0.5 + 0.5 * cos( 6.2832 * run ), 6.0 ) ) * smoothstep( 0.0, 0.08, vUv.y ) * smoothstep( 1.0, 0.92, vUv.y );`);
    const spans = [[HYPERION_MARKS.helix, HYPERION_MARKS.between], [HYPERION_MARKS.second, HYPERION_MARKS.glassEnd]].map(([from, to]) => [height(to) - DUCT.below, height(from) + DUCT.above] as const);
    helices.forEach(({ x, z }, k) => {
      const [y0, y1] = spans[k], [low, high] = spans[1 - k], reach = (y: number): number => (y > low + DUCT.below - 500 && y < high - DUCT.above + 1100 ? DUCT.waist : DUCT.cage), bays = Math.round((y1 - y0) / DUCT.bay), at = (turn: number, r: number, y: number): Vec3 => new Vec3(x + Math.cos(turn) * r, y, z + Math.sin(turn) * r), sides = 8;
      const free = (p: Vec3, q: Vec3): boolean => !clearance.crosses(p, q);
      for (let j = 0; j <= bays; j++) {
        const y = y0 + ((y1 - y0) * j) / bays, top = y + (y1 - y0) / bays, r = reach(y);
        for (let i = 0; i < sides; i++) {
          const t0 = (i / sides) * Math.PI * 2, t1 = ((i + 1) / sides) * Math.PI * 2, corner = at(t0, r, y), next = at(t1, r, y), over = at(t0, reach(top), top), cross = at(t1, reach(top), top);
          if (free(corner, next)) { strut(solid, corner, next, j % 3 ? 44 : 78, j % 3 ? STEEL : GOLD); if (j % 3 === 0) strut(glow, at(t0 + 0.05, r + 42, y), at(t1 - 0.05, r + 42, y), 14, FIRE); }
          if (j === bays) continue;
          if (free(corner, over)) strut(solid, corner, over, 40, STEEL);
          if ((i + j) % 2 && free(corner, cross)) strut(solid, corner, cross, 22, DARK);
        }
      }
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(DUCT.core, DUCT.core, y1 - y0 + 900, 20, 1, true).translate(x, (y0 + y1) / 2, z), flow);
      jet.renderOrder = 3;
      group.add(jet);
      beacons.push(new THREE.Vector3(x, y1 + 480, z), new THREE.Vector3(x, y0 - 480, z));
    });
    group.add(new THREE.Mesh(solid.build({ glow }), metal));

    group.add(createRocks(track, heart));
    const lights = createBeacons(beacons);
    group.add(lights.group);
    const reach = CAGE[0].radius;
    return {
      group,
      animate(seconds) {
        time.value = seconds % 900;
        spin.rotation.y = (seconds / PERIOD) * Math.PI * 2;
        for (const turn of hoops) turn(seconds);
        lights.animate(seconds);
      },
      // Quien se cae hacia dentro de la gran curva acaba en el fuego.
      contains: ({ x, y, z }) => Math.hypot(x - heart.x, y - heart.y, z - heart.z) < reach * 0.55,
    };
  },
};

/** Hielo y roca de los anillos, repartidos alrededor de la pista en una capa ladeada: al correr, se ven pasar a distintas distancias. */
function createRocks(track: Track, heart: THREE.Vector3): THREE.InstancedMesh {
  const random = seededRandom(733), geometry = new THREE.IcosahedronGeometry(1, 1), place = geometry.getAttribute('position'), f = createFrame(), p = new Vec3();
  for (let i = 0; i < place.count; i++) {
    // Cada vértice, siempre con el mismo bulto: las caras que lo comparten no se separan.
    const [x, y, z] = [place.getX(i), place.getY(i), place.getZ(i)], bump = 0.86 + 0.15 * Math.sin(x * 4.1 + 1.3) * Math.cos(z * 3.3 + y * 2.7) + 0.07 * Math.sin(y * 7.0 + x * 3);
    place.setXYZ(i, x * bump, y * bump * 0.8, z * bump);
  }
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  material.defines = { HAZE };
  const rocks = new THREE.InstancedMesh(geometry, material, ROCKS.count), matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), tone = new THREE.Color();
  // Lo que ocupa la pista: discos en lo plano y, en los tubos, la esfera que los llena.
  const taken = [track, ...(track.side ? [track.side.track] : [])].flatMap((way) => Array.from({ length: Math.floor(way.length / 150) }, (_, i) => {
    const { pos: { x, y, z }, basis: { up }, bend, halfWidth } = way.sample(i * 150, f), radius = Math.abs(bend) > 3 ? (2 * halfWidth) / bend : 0;
    return [x + up.x * radius, y + up.y * radius, z + up.z * radius, radius ? Math.abs(radius) : halfWidth] as const;
  }));
  let placed = 0;
  for (let tries = 0; placed < ROCKS.count && tries < ROCKS.count * 40; tries++) {
    track.sample(random() * track.length, f);
    const a = random() * Math.PI * 2, away = ROCKS.near + (ROCKS.far - ROCKS.near) * random() ** 1.4, size = 22 + 130 * random() ** 6 * (away / ROCKS.near);
    p.copy(f.pos);
    p.x += Math.cos(a) * away; p.z += Math.sin(a) * away; p.y += (random() - 0.62) * 2600;
    const blocked = taken.some(([x, y, z, r]) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < (r + size * 1.1 + ROCKS.clear) ** 2);
    if (blocked || Math.hypot(p.x - heart.x, p.y - heart.y, p.z - heart.z) < CAGE[0].radius + 400 + size) continue;
    turn.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    matrix.compose(new THREE.Vector3(p.x, p.y, p.z), turn, new THREE.Vector3(size, size * (0.7 + random() * 0.5), size));
    rocks.setMatrixAt(placed, matrix);
    rocks.setColorAt(placed, tone.setHex([0x8a7460, 0x6e6258, 0xa89070, 0xc8bca4][Math.floor(random() * 4)]).multiplyScalar(0.42 + random() * 0.4));
    placed++;
  }
  rocks.count = placed;
  rocks.computeBoundingSphere();
  return rocks;
}
