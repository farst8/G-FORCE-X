import * as THREE from 'three';
import { Vec3, lerp } from '../../math/vec3';
import { STARWHEEL_MARKS, WHEEL, wheelPart } from '../../track/starwheelCircuit';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import type { TrackClearance } from '../clearance';
import { strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { HAZE, livingLight } from '../monuments/monument';
import { hullSkin, solarSkin } from './skins';
import { rimAt } from './wheelRim';

const DEG = Math.PI / 180;
/** Los radios, por su ángulo en el aro. El de 270 es por el que se corre. */
const SPOKES = [30, 90, 150, 210, 270, 330] as const;
const RIDDEN = 270;
/** Radio del tubo por el que se corre: su suelo va a la altura del eje, y el centro, esto más arriba. */
const TUBE = 760 / Math.PI;
/** El cubo: un tambor con el eje tumbado. */
const DRUM = { inner: 2050, outer: 2420, front: -980, back: 1150, door: 560 } as const;
/** La jaula del eje: radio, dónde empieza y dónde acaba, y separación entre aros. */
const CAGE = { radius: 1560, from: -2300, to: -10100, pitch: 975 } as const;
/** Paneles solares: a qué altura del eje, y cuánto miden. */
const PANELS = [-3750, -5700, -7650] as const;
const PANEL = { near: 2300, far: 9300, wide: 1500 } as const;

const STEEL = 0x3a3f4c;
const WHITE = 0x8e94a2;
const ORANGE = 0xb4521c;
const CYAN = 0x4fd8f0;
const AMBER = 0xffa23c;

/** Punto alrededor del eje de la rueda. */
const about = (degrees: number, r: number, z: number): Vec3 => new Vec3(Math.sin(degrees * DEG) * r, WHEEL.height - Math.cos(degrees * DEG) * r, z);

/** El cubo de la rueda, los radios, el eje con su jaula y los paneles solares. */
export function createHub(track: Track, clearance: TrackClearance, time: { value: number }): { readonly group: THREE.Group; readonly beacons: readonly THREE.Vector3[] } {
  const group = new THREE.Group(), solid = new MeshBuilder(), glow = new MeshBuilder(), shell = new MeshBuilder(), beacons: THREE.Vector3[] = [], metal = mixedMaterial(), hull = hullSkin(time), f = createFrame();
  metal.defines = { ...metal.defines, HAZE };
  const N = 60;

  // El tambor: por dentro y por fuera, con una puerta para el radio por el que se llega.
  const atDoor = (deg: number, z: number): boolean => Math.abs(((deg - RIDDEN + 6 + 540) % 360) - 180) < 15 && Math.abs(z) < DRUM.door;
  const rows = [DRUM.front, -DRUM.door, 0, DRUM.door, DRUM.back] as const;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * 360, b = ((k + 1) / N) * 360;
    for (let j = 0; j + 1 < rows.length; j++) {
      const [z0, z1] = [rows[j], rows[j + 1]], u = (deg: number, r: number): number => deg * DEG * r;
      if (atDoor((a + b) / 2, (z0 + z1) / 2)) continue;
      shell.quad(about(a, DRUM.inner, z1), about(b, DRUM.inner, z1), about(b, DRUM.inner, z0), about(a, DRUM.inner, z0), 0xffffff, [[u(a, DRUM.inner), z1 + 9000], [u(b, DRUM.inner), z1 + 9000], [u(b, DRUM.inner), z0 + 9000], [u(a, DRUM.inner), z0 + 9000]]);
      shell.quad(about(a, DRUM.outer, z0), about(b, DRUM.outer, z0), about(b, DRUM.outer, z1), about(a, DRUM.outer, z1), 0xffffff, [[u(a, DRUM.outer), z0 + 5000], [u(b, DRUM.outer), z0 + 5000], [u(b, DRUM.outer), z1 + 5000], [u(a, DRUM.outer), z1 + 5000]]);
    }
    // El canto de delante, abierto, y la tapa de atrás.
    solid.quad(about(a, DRUM.outer, DRUM.front), about(a, DRUM.inner, DRUM.front), about(b, DRUM.inner, DRUM.front), about(b, DRUM.outer, DRUM.front), k % 4 ? STEEL : ORANGE);
    strut(glow, about(a, DRUM.inner + 40, DRUM.front - 14), about(b, DRUM.inner + 40, DRUM.front - 14), 26, k % 2 ? CYAN : AMBER);
    for (const [r0, r1, z0, z1] of [[DRUM.outer, 1500, DRUM.back, DRUM.back + 260], [1500, 700, DRUM.back + 260, DRUM.back + 120]] as const) {
      const uv = (r: number, deg: number): readonly [number, number] => [deg * DEG * 1800, r + 15000];
      shell.quad(about(a, r0, z0), about(b, r0, z0), about(b, r1, z1), about(a, r1, z1), 0xffffff, [uv(r0, a), uv(r0, b), uv(r1, b), uv(r1, a)]);
      const lip = r0 === DRUM.outer ? 60 : 0;
      shell.quad(about(b, r0 - lip, z0 - 60), about(a, r0 - lip, z0 - 60), about(a, r1, z1 - 60), about(b, r1, z1 - 60), 0xffffff, [uv(r0, b), uv(r0, a), uv(r1, a), uv(r1, b)]);
    }
  }
  // La lámpara del fondo: un sol pequeño que alumbra el cubo.
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(1080, 48), livingLight(time, `
  float r = length( vUv - 0.5 ) * 2.0, spin = atan( vUv.y - 0.5, vUv.x - 0.5 );
  float core = smoothstep( 0.62, 0.5, r ), rays = 0.6 + 0.4 * drift( vec2( spin * 9.0 + 40.0, time * 0.7 ) );
  color = vec3( 1.0, 0.72, 0.4 ) * ( core * ( 0.7 + 0.5 * drift( vUv * 14.0 + time * 0.4 ) ) + pow( max( 0.0, 1.0 - r ), 1.6 ) * rays * 0.5 );`));
  lamp.position.set(0, WHEEL.height, DRUM.back + 40);
  lamp.rotation.y = Math.PI;
  group.add(lamp);

  // Radios. Cerca del aro se abren en dos patas, para no pisar la calle.
  for (const deg of SPOKES) {
    const ridden = deg === RIDDEN, half = ridden ? 430 : 210, aside = about(deg + 90, 1, 0), sway = new Vec3(aside.x, aside.y - WHEEL.height, 0), corner = (r: number, i: number, wide = half): Vec3 => about(deg, r, (i & 1 ? 1 : -1) * wide).addScaled(sway, (i & 2 ? 1 : -1) * wide - (ridden ? TUBE : 0));
    const bays = 9, top = ridden ? 4150 : 4260;
    for (let k = 0; k < bays; k++) {
      const r0 = lerp(DRUM.outer - 20, top, k / bays), r1 = lerp(DRUM.outer - 20, top, (k + 1) / bays);
      for (const i of [0, 1, 2, 3]) strut(solid, corner(r0, i), corner(r1, i), 58, WHITE);
      for (const [i, j] of [[0, 1], [1, 3], [3, 2], [2, 0]] as const) {
        const [from, to] = k % 2 ? [corner(r0, i), corner(r1, j)] : [corner(r0, j), corner(r1, i)];
        strut(solid, from, to, 30, STEEL);
        strut(solid, corner(r1, i), corner(r1, j), 40, k % 3 === 2 ? ORANGE : STEEL);
        if (ridden && k % 2 === 0) strut(glow, corner(r1, i, half - 36), corner(r1, j, half - 36), 16, CYAN);
      }
      if (ridden) continue;
      // Por dentro sube un ascensor, con sus ventanas.
      const w = half * 0.62, tube = (r: number, i: number): Vec3 => corner(r, i, w);
      for (const [i, j] of [[0, 1], [1, 3], [3, 2], [2, 0]] as const) {
        const u = deg * 100 + i * w * 2, n = new Vec3().subVectors(new Vec3().lerpVectors(corner(r0, i), corner(r0, j), 0.5), about(deg, r0, 0)).normalize();
        const uv = [[u, r0], [u + w * 2, r0], [u + w * 2, r1], [u, r1]] as const, face = [tube(r0, i), tube(r0, j), tube(r1, j), tube(r1, i)] as const, turn = new Vec3().crossVectors(new Vec3().subVectors(face[1], face[0]), new Vec3().subVectors(face[3], face[0]));
        if (turn.dot(n) > 0) shell.quad(...face, 0xffffff, uv); else shell.quad(face[0], face[3], face[2], face[1], 0xffffff, [uv[0], uv[3], uv[2], uv[1]]);
      }
    }
    if (ridden) { for (const i of [0, 1, 2, 3]) strut(solid, corner(top, i), rimAt(deg + (i & 2 ? 6 : -9), (i & 1 ? 1 : -1) * 2150, 4900), 62, WHITE); continue; }
    for (const side of [1, -1]) for (const lean of [-3, 3]) strut(solid, about(deg, top, side * half), rimAt(deg + lean, side * 2200, 4900), 74, lean > 0 ? WHITE : ORANGE);
    beacons.push(new THREE.Vector3(...Object.values(about(deg, DRUM.outer + 60, 0)) as [number, number, number]));
  }

  // El eje: por fuera del cilindro por el que se corre, una jaula de aros atada con largueros.
  const sides = 12, hoops = Math.round((CAGE.from - CAGE.to) / CAGE.pitch), z = (k: number): number => lerp(CAGE.from, CAGE.to, k / hoops);
  for (let k = 0; k <= hoops; k++) for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 360 + 15, b = ((i + 1) / sides) * 360 + 15;
    strut(solid, about(a, CAGE.radius, z(k)), about(b, CAGE.radius, z(k)), 74, i % 3 ? WHITE : ORANGE);
    if (i % 2 === 0) strut(glow, about(a + 4, CAGE.radius - 46, z(k)), about(b - 4, CAGE.radius - 46, z(k)), 24, k % 2 ? AMBER : CYAN);
    if (k < hoops && i % 3 === 0) strut(solid, about(a, CAGE.radius, z(k)), about(a, CAGE.radius, z(k + 1)), 52, STEEL);
    if (k < hoops && i % 3 === 0) strut(solid, about(a, CAGE.radius, z(k)), about(a + (k % 2 ? 90 : -90) / 3, CAGE.radius, z(k + 1)), 26, STEEL);
  }
  for (let i = 0; i < 6; i++) strut(solid, about(i * 60 + 15, CAGE.radius, CAGE.from), about(i * 60 + 15, DRUM.inner + 180, DRUM.front), 60, WHITE);
  for (const k of [0, hoops]) beacons.push(...[45, 135, 225, 315].map((a) => { const p = about(a, CAGE.radius + 60, z(k)); return new THREE.Vector3(p.x, p.y, p.z); }));

  // Paneles, a los dos lados: grandes velas azules sujetas a la jaula.
  const cells = new MeshBuilder();
  for (const at of PANELS) for (const side of [1, -1]) {
    const lean = side * 0.34, across = new Vec3(0, Math.sin(lean), Math.cos(lean)), p = (x: number, w: number): Vec3 => new Vec3(side * x, WHEEL.height, at).addScaled(across, w * PANEL.wide * 0.5);
    strut(solid, new Vec3(side * (CAGE.radius - 20), WHEEL.height, at), new Vec3(side * (PANEL.far + 120), WHEEL.height, at), 70, WHITE);
    for (let k = 0; k < 4; k++) {
      const x0 = lerp(PANEL.near, PANEL.far, k / 4) + 60, x1 = lerp(PANEL.near, PANEL.far, (k + 1) / 4) - 60;
      for (const half of [1, -1]) {
        const lo = half > 0 ? 0.08 : -1, hi = half > 0 ? 1 : -0.08;
        cells.quad(p(x0, lo), p(x1, lo), p(x1, hi), p(x0, hi), 0xffffff, [[x0, lo * 750], [x1, lo * 750], [x1, hi * 750], [x0, hi * 750]]);
        for (const [u, v] of [[p(x0, lo), p(x1, lo)], [p(x0, hi), p(x1, hi)], [p(x0, lo), p(x0, hi)], [p(x1, lo), p(x1, hi)]]) strut(solid, u, v, 26, STEEL);
      }
    }
    beacons.push(new THREE.Vector3(side * (PANEL.far + 160), WHEEL.height + 40, at));
  }
  group.add(new THREE.Mesh(cells.build(), solarSkin(time, THREE.DoubleSide)));

  // Aros de guía en el picado del final del eje.
  const { dive, foot } = STARWHEEL_MARKS;
  for (let k = 0; k <= 6; k++) {
    track.sample(track.wrap(track.fromPlan(wheelPart(lerp(dive + 500, foot - 500, k / 6)))), f);
    const { pos, basis: { left, up } } = f, r = 860, n = 16, p = (i: number, d: number): Vec3 => new Vec3().copy(pos).addScaled(left, Math.cos((i / n) * Math.PI * 2) * d).addScaled(up, 150 + Math.sin((i / n) * Math.PI * 2) * d);
    for (let i = 0; i < n; i++) if (!clearance.crosses(p(i, r), p(i + 1, r))) { strut(solid, p(i, r), p(i + 1, r), 58, i % 4 ? WHITE : ORANGE); strut(glow, p(i + 0.12, r - 36), p(i + 0.88, r - 36), 20, i < n / 2 ? CYAN : AMBER); }
  }
  group.add(new THREE.Mesh(solid.build({ glow }), metal), new THREE.Mesh(shell.build(), hull));
  return { group, beacons };
}
