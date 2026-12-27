import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3 } from '../../math/vec3';
import { DRAGON_PLACES } from '../../track/dragonCircuit';
import { placeLandmarks } from '../../track/landmarks';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { createBeacons } from '../cityLife';
import { TrackClearance } from '../clearance';
import { standBox, strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { roadHalf } from '../roadShape';
import { LIGHT_BLENDING } from '../wetRoad';
import type { Shoal } from './carps';
import { createCarps } from './carps';
import type { DragonPlan } from './dragons';
import { Dragon } from './dragons';
import type { Monument, MonumentPlan } from './monument';
import { HAZE, livingLight, livingSkin, turned } from './monument';

const { level: LEVEL, gate: GATE, scales: SCALES } = DRAGON_PLACES;
/** La puerta: a qué lado del vuelo van sus pilares, los de fuera, y a qué altura sobre la calzada empieza el dintel. Por debajo se vuela. */
const PILLAR = { aside: 1240, radius: 250, outer: 2240, slim: 150 } as const;
const LINTEL = 2350;
/** Pórticos de la calzada, donde irían los de neón: lo que se apartan del borde y lo altos que son. */
const PORTAL = { aside: 150, tall: 470 } as const;
const LANTERNS = 330;

const LACQUER = 0x7c1a12;
const EMBER = 0x4a100d;
const TILE = 0x23191f;
const RIDGE = 0x33232a;
const GOLD = 0xffa630;
const JADE = 0x3dffc0;

/** Laca roja con dos vetas de oro que suben enroscadas y se encienden por turnos. */
const SKIN = `
  float far = length( vToEye ), clear = 1.0 - smoothstep( 2600.0, 9000.0, far );
  float key = max( 0.0, dot( normalize( vSide ), normalize( vec3( -0.55, 0.4, 0.75 ) ) ) ), rim = pow( 1.0 - abs( dot( normalize( vSide ), vToEye / far ) ), 2.0 );
  float drum = fract( vPlace.y / 420.0 ), band = smoothstep( 0.0, 0.03, drum ) * ( 1.0 - smoothstep( 0.93, 0.96, drum ) );
  color = vec3( 0.13, 0.011, 0.008 ) * ( 0.22 + 1.1 * key ) * mix( 1.0, 0.4 + 0.6 * band, clear ) * ( 0.8 + 0.4 * chance( vec2( floor( vPlace.y / 420.0 ), 3.0 ) ) ) + vec3( 0.3, 0.05, 0.02 ) * rim * 0.4;
  float coil = fract( vUv.x * 2.0 + vPlace.y / 1500.0 ), vein = 1.0 - smoothstep( 0.028, 0.05, abs( coil - 0.5 ) ), halo = 1.0 - smoothstep( 0.0, 0.3, abs( coil - 0.5 ) );
  float run = pow( 0.5 + 0.5 * cos( 6.2832 * ( vPlace.y / 2300.0 - time * 0.22 ) ), 5.0 );
  color += vec3( 1.0, 0.36, 0.05 ) * ( vein * ( 0.3 + 1.5 * run ) + halo * halo * ( 0.02 + 0.13 * run ) );`;

/** Cascada de luz colgada del dintel: hilos que caen, más densa arriba, y ondas desde donde alguien la cruza. */
function falls(time: { value: number }, splash: { value: THREE.Vector4 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...LIGHT_BLENDING, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { time, splash },
    vertexShader: `
varying vec3 vPlace;
varying float vEye;
void main() {
  vPlace = position;
  vEye = length( cameraPosition - position );
  gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `
uniform float time;
uniform vec4 splash;
varying vec3 vPlace;
varying float vEye;
float chance( float n ) { return fract( sin( n * 91.345 ) * 47453.5453 ); }
float smooth_( float x ) { float i = floor( x ), f = fract( x ); return mix( chance( i ), chance( i + 1.0 ), f * f * ( 3.0 - 2.0 * f ) ); }
/** Hilos de agua: cada uno con su paso y su trozo encendido, que se deshace hacia arriba. */
float strand( float wide, float tall, float speed ) {
  float lane = floor( vPlace.z / wide ), in_ = abs( fract( vPlace.z / wide ) - 0.5 ) * 2.0;
  float drop = fract( vPlace.y / tall + time * speed * ( 0.75 + 0.5 * chance( lane ) ) + chance( lane + 31.0 ) * 7.0 );
  return ( 1.0 - in_ * in_ ) * smoothstep( 0.0, 0.05, drop ) * pow( 1.0 - drop, 2.2 ) * ( 0.3 + 0.7 * chance( lane + 7.0 ) );
}
void main() {
  float top = ${(LEVEL + LINTEL).toFixed(1)}, down = ( top - vPlace.y ) / ${(LINTEL + 1500).toFixed(1)}, side = 1.0 - smoothstep( ${(PILLAR.aside - PILLAR.radius - 160).toFixed(1)}, ${(PILLAR.aside - PILLAR.radius).toFixed(1)}, abs( vPlace.z ) );
  // Un velo que ondea, y los hilos por encima; de lejos los finos se funden con él.
  float veil = 0.55 * smooth_( vPlace.z / 130.0 + 0.8 * sin( vPlace.y / 700.0 + time * 0.8 ) ) + 0.45 * smooth_( vPlace.z / 47.0 + vPlace.y / 1900.0 + time * 0.5 );
  float close = 1.0 - smoothstep( 1800.0, 7000.0, vEye ), water = veil * veil * 0.42 + strand( 58.0, 1700.0, 1.0 ) * 0.7 + close * ( strand( 21.0, 1000.0, 1.45 ) * 0.7 + strand( 11.0, 560.0, 2.0 ) * 0.4 );
  // Por donde se vuela, más fina: hay que ver dónde se cae.
  float lane = exp( - pow( ( vPlace.y - ${(LEVEL + 420).toFixed(1)} ) / 620.0, 2.0 ) - pow( vPlace.z / 520.0, 2.0 ) );
  vec3 color = mix( vec3( 0.03, 0.62, 0.55 ), vec3( 0.6, 1.0, 0.92 ), clamp( water * water * 1.3, 0.0, 1.0 ) ) * ( 0.04 + 0.7 * water ) * ( 1.0 - 0.72 * lane );
  color += vec3( 0.6, 1.0, 0.9 ) * exp( - down * 26.0 ) * 0.7;
  float away = length( vPlace.yz - splash.xy ), late = splash.z, ring = exp( - pow( ( away - late * 1500.0 ) / ( 45.0 + 120.0 * late ), 2.0 ) ) + 0.5 * exp( - pow( ( away - late * 900.0 ) / ( 40.0 + 90.0 * late ), 2.0 ) );
  color += vec3( 0.7, 1.0, 0.92 ) * ring * splash.w;
  gl_FragColor = vec4( color * side * ( 1.0 - smoothstep( 0.55, 1.0, down ) ) * smoothstep( 60.0, 1100.0, vEye ), 1.0 );
  #include <colorspace_fragment>
}`,
  });
}

/** Tejado de aleros vueltos hacia arriba, con la cumbrera a lo largo de `z` girada `turn`. `half` es la mitad de su largo. */
function roof(solid: MeshBuilder, glow: MeshBuilder, x: number, y: number, z: number, half: number, deep: number, tall: number, turn = 0, steps = 14): void {
  const sin = Math.sin(turn), cos = Math.cos(turn), at = (a: number, h: number, l: number): Vec3 => new Vec3(x + a * cos + l * sin, y + h, z - a * sin + l * cos);
  const lift = (t: number): number => Math.abs(t) ** 3.2 * tall * 0.85, ridge = (t: number): number => tall + Math.abs(t) ** 4 * tall * 0.4;
  for (let i = 0; i < steps; i++) {
    const t0 = (i / steps) * 2 - 1, t1 = ((i + 1) / steps) * 2 - 1, l0 = t0 * half, l1 = t1 * half, tone = i % 2 ? TILE : RIDGE;
    for (const s of [1, -1]) {
      // Dos aguas en cada lado: empinada arriba y tendida en el alero.
      const top = [at(0, ridge(t0), l0 * 0.9), at(0, ridge(t1), l1 * 0.9)], mid = [at(s * deep * 0.5, tall * 0.42 + lift(t0) * 0.5, l0 * 0.96), at(s * deep * 0.5, tall * 0.42 + lift(t1) * 0.5, l1 * 0.96)], low = [at(s * deep, lift(t0), l0), at(s * deep, lift(t1), l1)];
      const face = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: number): void => { if (s > 0) solid.quad(a, b, c, d, color); else solid.quad(d, c, b, a, color); };
      face(mid[0], mid[1], top[1], top[0], tone);
      face(low[0], low[1], mid[1], mid[0], tone);
      const under = [at(s * deep * 0.94, lift(t0) - tall * 0.12, l0 * 0.99), at(s * deep * 0.94, lift(t1) - tall * 0.12, l1 * 0.99)];
      face(under[0], under[1], low[1], low[0], EMBER);
      face(at(0, -tall * 0.05, l0 * 0.94), at(0, -tall * 0.05, l1 * 0.94), under[1], under[0], EMBER);
      strut(glow, at(s * deep * 1.01, lift(t0) - tall * 0.05, l0), at(s * deep * 1.01, lift(t1) - tall * 0.05, l1), tall * 0.055, GOLD);
    }
    strut(solid, at(0, ridge(t0) + tall * 0.05, l0 * 0.92), at(0, ridge(t1) + tall * 0.05, l1 * 0.92), tall * 0.17, RIDGE);
  }
  for (const s of [1, -1]) strut(glow, at(0, ridge(1) + tall * 0.1, s * half * 0.92), at(0, ridge(1) + tall * 0.55, s * half * 0.98), tall * 0.1, JADE);
}

/** Los dragones de las almenas: a la ida, ondulando junto a los huecos que se saltan; a la vuelta, por encima de los dientes. */
function scalesPath(): THREE.Vector3[] {
  const { z, east, west, step } = SCALES, lane = z + 1420, points: THREE.Vector3[] = [];
  // En cada hueco asoma por encima de la calzada, y en cada trozo de pista se hunde.
  for (let x = east + 900; x > west - 900; x -= step / 6) {
    const beat = ((east - x) / step) * Math.PI * 2;
    points.push(new THREE.Vector3(x, LEVEL + 230 - 620 * Math.cos(beat + 0.35), lane + 130 * Math.sin(beat * 0.5)));
  }
  points.push(new THREE.Vector3(west - 2300, LEVEL + 900, lane - 100), new THREE.Vector3(west - 3300, LEVEL + 1900, z - 700), new THREE.Vector3(west - 2300, LEVEL + 2300, z - 2100));
  for (let i = 0; i <= 5; i++) points.push(new THREE.Vector3(west - 700 + ((east - west + 1400) * i) / 5, LEVEL + 2050 + (i % 2 ? 520 : 0), z - 2300 - (i % 2 ? 420 : 0)));
  points.push(new THREE.Vector3(east + 2400, LEVEL + 2300, z - 1500), new THREE.Vector3(east + 2700, LEVEL + 1500, z + 300), new THREE.Vector3(east + 1900, LEVEL + 700, lane - 60));
  return points;
}

/** El de la puerta: un ocho tumbado entre los pilares, siempre por encima de las naves. */
function gatePath(): THREE.Vector3[] {
  const n = 28;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return new THREE.Vector3(GATE.x + 900 * Math.sin(2 * a), LEVEL + LINTEL * 0.86 + 330 * Math.sin(3 * a + 0.6), GATE.z + 1950 * Math.cos(a));
  });
}

const drop = (x0: number, z0: number, x1: number, z1: number, room: number): NonNullable<MonumentPlan['clear']>[number] => ({ from: new THREE.Vector2(x0, z0), to: new THREE.Vector2(x1, z1), room });

/**
 * La Puerta del Dragón, de la leyenda: las carpas que consiguen saltar la cascada se vuelven dragones. Carpas en los atajos, dos dragones
 * que acompañan las almenas y, al final de la vuelta, la puerta, con su cascada de luz y otro dragón enroscado.
 */
export const DRAGON_GATE: MonumentPlan = {
  clear: [
    drop(GATE.x, -2700, GATE.x, 2700, 1500), drop(-9000, 0, GATE.x, 0, 650),
    drop(SCALES.east + 2600, SCALES.z + 1400, SCALES.west - 3200, SCALES.z + 1400, 760), drop(SCALES.east + 2600, SCALES.z - 2000, SCALES.west - 3200, SCALES.z - 2000, 1500),
  ],
  raise(track: Track, ground): Monument {
    const group = new THREE.Group(), time = { value: 0 }, splash = { value: new THREE.Vector4(0, 0, 9, 0) }, f = createFrame(), random = seededRandom(616);
    const solid = new MeshBuilder(), glow = new MeshBuilder(), clearance = new TrackClearance(track), foot = ground - 200, beam = LEVEL + LINTEL, { x, z } = GATE;

    // Pilares, con basa y capitel.
    const pillars = [PILLAR.aside, -PILLAR.aside].map((side) => ({ z: z + side, r: PILLAR.radius, top: beam + 900 })), posts = [PILLAR.outer, -PILLAR.outer].map((side) => ({ z: z + side, r: PILLAR.slim, top: beam - 500 }));
    const lacquer = livingSkin(time, SKIN);
    for (const { z: pz, r, top } of [...pillars, ...posts]) {
      group.add(new THREE.Mesh(turned([[r * 1.25, foot], [r * 1.1, foot + 900], [r, foot + 1600], [r, top]], 28, x, 0, pz), lacquer));
      for (const [y, grow] of [[LEVEL - 260, 1.42], [top - 260, 1.36], [top - 130, 1.62]] as const) { standBox(solid, x, y, pz, r * 2 * grow, 110, r * 2 * grow, EMBER, LACQUER); standBox(glow, x, y + 44, pz, r * 2 * grow + 10, 20, r * 2 * grow + 10, GOLD); }
    }
    // Dinteles de lado a lado, ménsulas, y tejados: dos encima de la puerta y uno, más bajo, en cada ala.
    standBox(solid, x, beam, z, 260, 330, PILLAR.aside * 2 + 900, LACQUER, EMBER);
    standBox(solid, x, beam + 620, z, 300, 260, PILLAR.aside * 2 + 1300, LACQUER, EMBER);
    for (const s of [1, -1]) {
      standBox(glow, x + s * 133, beam + 52, z, 6, 26, PILLAR.aside * 2 - 560, GOLD); standBox(glow, x + s * 133, beam + 252, z, 6, 26, PILLAR.aside * 2 - 560, GOLD);
      standBox(glow, x + s * 153, beam + 730, z, 6, 40, PILLAR.aside * 2 - 200, JADE);
      standBox(solid, x, beam - 620, z + s * (PILLAR.aside + PILLAR.outer) / 2, 200, 220, PILLAR.outer - PILLAR.aside + 500, LACQUER, EMBER);
      roof(solid, glow, x, beam - 380, z + s * (PILLAR.outer + 40), 760, 470, 240);
      for (let k = -4; k <= 4; k++) { const bz = z + k * 330; strut(solid, new Vec3(x + s * 120, beam + 860, bz), new Vec3(x + s * 520, beam + 1060, bz), 86, k % 2 ? LACQUER : EMBER); }
    }
    roof(solid, glow, x, beam + 1080, z, 2350, 860, 430);
    standBox(solid, x, beam + 1380, z, 520, 380, 1900, LACQUER, EMBER);
    for (const s of [1, -1]) standBox(glow, x + s * 264, beam + 1540, z, 8, 70, 1700, GOLD);
    roof(solid, glow, x, beam + 1740, z, 1450, 640, 420);

    // La perla que persiguen los dragones, engarzada entre los dos dinteles.
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(200, 28, 18).translate(x, beam + 475, z), livingSkin(time, `
  float rim = 1.0 - abs( dot( normalize( vSide ), normalize( vToEye ) ) ), swirl = drift( vSide.yz * 3.0 + vec2( time * 0.35, drift( vSide.zx * 4.0 - time * 0.2 ) * 2.0 ) + 20.0 );
  color = mix( vec3( 0.5, 1.0, 0.85 ), vec3( 1.0, 0.85, 0.55 ), swirl ) * ( 0.7 + 0.9 * swirl + 1.1 * rim * rim );`));
    const halo = new THREE.Mesh(new THREE.CircleGeometry(900, 40), livingLight(time, `
  float away = length( vUv - 0.5 ) * 2.0;
  color = vec3( 0.5, 1.0, 0.82 ) * pow( max( 0.0, 1.0 - away ), 2.6 ) * ( 0.75 + 0.2 * sin( time * 1.7 ) );`));
    halo.position.set(x, beam + 475, z);
    halo.renderOrder = 4;

    // La cascada, de pilar a pilar.
    const wide = (PILLAR.aside - PILLAR.radius * 0.7) * 2, tall = LINTEL + 1500, water = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall).rotateY(-Math.PI / 2).translate(x, beam - tall / 2, z), falls(time, splash));
    water.renderOrder = 4;
    group.add(pearl, halo, water);

    // Pórticos sobre la calzada: dos postes por fuera de los muros y un tejado por encima de todo.
    for (const { s: at, kind } of placeLandmarks(track, false, true)) {
      if (kind !== 'arch' && kind !== 'billboard') continue;
      track.sample(at, f);
      const half = roadHalf(track, 0, f) + PORTAL.aside, { pos, basis: { left } } = f, turn = Math.atan2(left.x, left.z);
      const spot = (side: number, up: number): Vec3 => new Vec3(pos.x + left.x * side, pos.y + up, pos.z + left.z * side);
      if ([half, -half].some((side) => clearance.crosses(spot(side, -200), spot(side, PORTAL.tall), at))) continue;
      for (const s of [1, -1]) {
        strut(solid, spot(s * half, -420), spot(s * half, PORTAL.tall + 60), 74, LACQUER);
        strut(solid, spot(s * half, -300), spot(s * (half - PORTAL.aside), -70), 46, EMBER);
        for (const up of [90, 330]) strut(glow, spot(s * half, up), spot(s * half, up + 16), 82, GOLD);
        // Farol colgado de cada esquina.
        const lamp = spot(s * (half - 74), PORTAL.tall - 118);
        standBox(glow, lamp.x, lamp.y, lamp.z, 44, 62, 44, 0xff5a1c);
        standBox(solid, lamp.x, lamp.y + 62, lamp.z, 54, 12, 54, EMBER); standBox(solid, lamp.x, lamp.y - 12, lamp.z, 54, 12, 54, EMBER);
        strut(solid, new Vec3(lamp.x, lamp.y + 70, lamp.z), new Vec3(lamp.x, lamp.y + 124, lamp.z), 8, EMBER);
      }
      strut(solid, spot(half + 120, PORTAL.tall), spot(-half - 120, PORTAL.tall), 62, LACQUER);
      strut(solid, spot(half + 40, PORTAL.tall + 120), spot(-half - 40, PORTAL.tall + 120), 46, LACQUER);
      strut(glow, spot(half - 60, PORTAL.tall - 34), spot(60 - half, PORTAL.tall - 34), 9, GOLD);
      const { x: rx, y: ry, z: rz } = spot(0, PORTAL.tall + 160);
      roof(solid, glow, rx, ry, rz, half + 210, 170, 96, turn, 8);
    }
    const metal = mixedMaterial();
    metal.defines = { ...metal.defines, HAZE };
    group.add(new THREE.Mesh(solid.build({ glow }), metal));

    // Los dragones, dos en las almenas y uno en la puerta, y las carpas por donde se vuela en los dos quiebros, a los lados de la calzada sin muros y delante de la puerta.
    const color = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    const plans: DragonPlan[] = [
      ...[0, 0.5].map((from) => ({ path: scalesPath(), length: 9800, girth: 175, speed: 1250, from, back: color(0.02, 0.72, 0.5), belly: color(0.5, 1, 0.72) })),
      { path: gatePath(), length: 6400, girth: 135, speed: 820, back: color(0.86, 0.1, 0.012), belly: color(0.95, 0.42, 0.07) },
    ];
    const dragons = plans.map((plan) => new Dragon(plan));
    const shoals = track.zones.leaps.flatMap(({ start, lateral, landing }, i): Shoal[] => {
      const { pos, basis: { left, forward } } = track.sample(start, f), from = new THREE.Vector3(pos.x + left.x * lateral, pos.y, pos.z + left.z * lateral), ahead = new THREE.Vector3(forward.x, 0, forward.z);
      if (!landing) return [0, 1, 2].map((k) => ({ from: from.clone().addScaledVector(ahead, 300 + k * 1500), to: from.clone().addScaledVector(ahead, 2100 + k * 1500), aside: [520, 820] as const, height: 420, count: 6 }));
      if (i > 0 && i < 4) return [];
      const { pos: goal } = track.sample(landing.s, f);
      return [{ from, to: new THREE.Vector3(goal.x, goal.y, goal.z), aside: [230, 480] as const, height: 560, count: 10 }];
    });
    const parts = [...dragons, createCarps(shoals, random)];

    // Farolillos que suben despacio desde las calles, lejos de la calzada.
    const spots: number[] = [];
    for (let tries = 0; tries < 6000 && spots.length < LANTERNS * 3; tries++) {
      const px = -15000 + random() * 31000, pz = -16500 + random() * 23000;
      if (nearRoad(px, pz)) continue;
      spots.push(px, random(), pz);
    }
    const lanterns = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, ...LIGHT_BLENDING, uniforms: { time },
      vertexShader: `
uniform float time;
varying float vGlow;
void main() {
  float rise = fract( position.y + time * ( 0.008 + 0.006 * fract( position.y * 17.0 ) ) );
  vec3 world = vec3( position.x + 120.0 * sin( time * 0.13 + position.y * 40.0 ), ${(ground + 200).toFixed(1)} + rise * 6200.0, position.z + 120.0 * cos( time * 0.11 + position.y * 60.0 ) );
  vec4 view = viewMatrix * vec4( world, 1.0 );
  gl_Position = projectionMatrix * view;
  gl_PointSize = clamp( 62000.0 / -view.z, 3.0, 90.0 );
  vGlow = smoothstep( 0.0, 0.08, rise ) * ( 1.0 - smoothstep( 0.8, 1.0, rise ) ) * exp( view.z * 0.00009 ) * ( 0.8 + 0.2 * sin( time * 5.0 + position.y * 90.0 ) );
}`,
      fragmentShader: `
varying float vGlow;
void main() {
  // Farolillo de papel: más ancho arriba, con la llama abajo.
  vec2 p = ( gl_PointCoord - 0.5 ) * 2.0;
  float wide = 0.34 - 0.1 * p.y, body = ( 1.0 - smoothstep( wide, wide + 0.07, abs( p.x ) ) ) * ( 1.0 - smoothstep( 0.4, 0.47, abs( p.y ) ) );
  float flame = exp( - 9.0 * dot( p - vec2( 0.0, 0.26 ), p - vec2( 0.0, 0.26 ) ) ), haze = exp( - 5.0 * dot( p, p ) ) * ( 1.0 - smoothstep( 0.7, 1.0, length( p ) ) );
  gl_FragColor = vec4( ( vec3( 1.0, 0.3, 0.05 ) * ( body * 0.55 + haze * 0.3 ) + vec3( 1.0, 0.66, 0.25 ) * body * flame ) * vGlow, 1.0 );
  #include <colorspace_fragment>
}`,
    }));
    lanterns.frustumCulled = false;
    lanterns.renderOrder = 3;
    group.add(lanterns);

    const beacons = createBeacons([1, -1].flatMap((s) => [new THREE.Vector3(x, beam + 1560, z + s * 2380), new THREE.Vector3(x, beam + 2230, z + s * 1430)]));
    group.add(beacons.group, ...parts.map((part) => part.group));
    /** De qué lado de la cascada estaba cada cámara: al cambiar, la ha cruzado. */
    const sides = new WeakMap<THREE.Camera, number>();
    let crossed = -9;
    return {
      group,
      animate(seconds, camera) {
        time.value = seconds % 900;
        for (const part of parts) part.animate(seconds, camera);
        beacons.animate(seconds);
        halo.quaternion.copy(camera.quaternion);
        const { position: eye } = camera, side = Math.sign(eye.x - x), was = sides.get(camera);
        if (was !== undefined && was !== side && Math.abs(eye.z - z) < PILLAR.aside && eye.y < beam && eye.y > ground) { crossed = seconds; splash.value.x = eye.y; splash.value.y = eye.z; }
        sides.set(camera, side);
        const late = seconds - crossed;
        splash.value.z = Math.max(0, late);
        splash.value.w = late >= 0 && late < 1.6 ? (1 - late / 1.6) ** 2 : 0;
      },
      contains: ({ x: px, y, z: pz }) => [...pillars, ...posts].some((p) => y < p.top && Math.hypot(px - x, pz - p.z) < p.r) || (y > beam && y < beam + 1500 && Math.abs(px - x) < 200 && Math.abs(pz - z) < PILLAR.aside),
    };

    /** ¿Cae a menos de un par de naves de alguna calzada? */
    function nearRoad(px: number, pz: number): boolean {
      for (let s = 0; s < track.length; s += 400) { const { pos, halfWidth } = track.sample(s, f); if (Math.hypot(pos.x - px, pos.z - pz) < halfWidth + 420) return true; }
      return false;
    }
  },
};
