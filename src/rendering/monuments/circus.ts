import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3 } from '../../math/vec3';
import { CIRCUS_MARKS as AT, CIRCUS_PLACES as PLACE, circusPart } from '../../track/circusCircuit';
import { placeLandmarks } from '../../track/landmarks';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { createBeacons } from '../cityLife';
import { TrackClearance } from '../clearance';
import { standBox, strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { WALL_WIDTH, point, roadHalf } from '../roadShape';
import { TENT, canvasHeight, createFireworks, createSearchlights, raiseTent } from './bigTop';
import { Bulbs } from './bulbs';
import { WHEEL, createWheel } from './ferrisWheel';
import { raiseFace } from './ghostFace';
import type { Monument, MonumentPlan } from './monument';
import { HAZE, livingLight, livingSkin, turned } from './monument';

const SCARLET = 0x7a1620;
const IVORY = 0xa8957c;
const IRON = 0x2c2632;
const GOLD = 0xffb52e;
const PINK = 0xff3f8e;
const CYAN = 0x4fd8ff;

/** Los aros de fuego del salto: a qué parte del hueco están, y a cuánto por encima de la calzada que falta va su centro. */
const HOOPS = [[0.1, 210], [0.5, 330], [0.9, 420]] as const;
const HOOP = { radius: 860, thick: 34 } as const;
/** La torre del tobogán, en el centro de la curva de arriba. */
const TOWER = { x: PLACE.spot.top.x, z: PLACE.spot.platform.z, radius: 520, top: PLACE.top + 850, turns: 12, slide: 260 } as const;
/** El tiovivo, junto a la parrilla. */
const CAROUSEL = { x: 700, z: -1750, y: -250, radius: 780 } as const;
/** Pórticos: lo que se apartan del muro y lo que suben. */
const ARCH = { aside: 95, tall: 250 } as const;
const BALLOONS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-4600, 4700, 12800, 430], [-900, 5600, 13900, 360], [1400, 4300, 4700, 400], [-6200, 5900, 1900, 460], [5600, 4200, 13200, 420],
  [6700, 5400, 6400, 380], [-12900, 5200, 11600, 440], [-13400, 4100, 3300, 370], [-5200, 6700, 19700, 420], [3200, 6000, -2900, 390],
];

const drop = (x0: number, z0: number, x1: number, z1: number, room: number): NonNullable<MonumentPlan['clear']>[number] => ({ from: new THREE.Vector2(x0, z0), to: new THREE.Vector2(x1, z1), room });

/** Fuego en un aro: lenguas que salen hacia fuera, más largas por arriba. `uv` lleva el sitio en el plano del aro, de -1,5 a 1,5 radios. */
const FIRE = `
  vec2 p = ( vUv - 0.5 ) * 3.0;
  // La costura del ángulo queda abajo del todo, donde se funde con otra copia.
  float r = length( p ), turn = atan( - p.x, p.y ) / 6.2832 + 0.5, out_ = ( r - 1.0 ) / 0.45, tip = max( 0.0, out_ );
  float sway = ( drift( vec2( turn * 26.0, r * 6.0 - time * 2.4 ) ) - 0.5 ) * 0.09 * tip, a = turn + sway + 1.0;
  float seam = smoothstep( 0.0, 0.03, turn ) * ( 1.0 - smoothstep( 0.97, 1.0, turn ) );
  float reach = 0.42 + 0.34 * p.y + 0.55 * flare;
  // Tres coronas de lenguas: anchas y lentas, medianas, y chispas finas.
  float broad = drift( vec2( a * 44.0, time * 2.1 ) ), mid = drift( vec2( a * 105.0 + 300.0, time * 3.6 ) ), thin = drift( vec2( a * 230.0 + 700.0, time * 5.2 ) );
  float tall = reach * ( 0.18 + 1.05 * broad * broad + 0.5 * mid * mid ) * mix( 0.5, 1.0, seam ) + 0.03;
  float inside = 1.0 - smoothstep( 0.0, 0.05, 1.0 - r ), body = clamp( 1.0 - tip / tall, 0.0, 1.0 ) * inside, lick = clamp( 1.0 - tip / ( tall * ( 0.45 + 0.9 * thin ) ), 0.0, 1.0 ) * inside;
  float gaps = smoothstep( 0.12, 0.5, drift( vec2( a * 70.0, r * 9.0 - time * 3.4 ) ) + 0.55 - tip );
  color = vec3( 1.0, 0.11, 0.008 ) * pow( body, 1.3 ) * 0.62 * gaps + vec3( 1.0, 0.42, 0.05 ) * lick * lick * 0.75 + vec3( 1.0, 0.72, 0.3 ) * pow( lick, 5.0 ) * 0.55;
  color += vec3( 1.0, 0.55, 0.16 ) * exp( - pow( ( r - 1.0 ) / 0.03, 2.0 ) ) * 0.8 + vec3( 1.0, 0.2, 0.03 ) * exp( - abs( r - 1.0 ) * 7.0 ) * 0.13;
  color *= ( 0.85 + 0.5 * flare ) * smoothstep( 120.0, 700.0, length( vToEye ) ) * ( 1.0 - smoothstep( 1.35, 1.5, r ) );`;

/** Tela de los globos: gajos de dos colores con la lumbre del quemador por dentro. `uv.x` lleva también cuál es. */
const BALLOON = `
  float which = floor( vUv.x + 0.001 ), turn = fract( vUv.x ), gore = turn * 16.0, pale = step( 0.5, fract( gore * 0.5 ) );
  vec3 side = normalize( vSide ), hue = mod( which, 4.0 ) < 0.5 ? vec3( 0.62, 0.03, 0.06 ) : mod( which, 4.0 ) < 1.5 ? vec3( 0.55, 0.26, 0.02 ) : mod( which, 4.0 ) < 2.5 ? vec3( 0.04, 0.2, 0.5 ) : vec3( 0.32, 0.06, 0.55 );
  vec3 cloth = mix( hue, vec3( 0.5, 0.4, 0.32 ), pale );
  float fire = 0.55 + 0.45 * smoothstep( 0.35, 0.75, drift( vec2( time * 0.7 + which * 13.0, which * 7.0 ) ) );
  color = cloth * ( 0.1 + 0.3 * ( 0.5 + 0.5 * side.y ) + 1.25 * exp( - vUv.y * 2.3 ) * fire );
  color *= 1.0 - 0.4 * ( 1.0 - smoothstep( 0.03, 0.08, min( fract( gore ), 1.0 - fract( gore ) ) ) );`;

/** Globo con su cesta, mirando hacia arriba desde la boca. */
function balloon(solid: MeshBuilder, position: number[], uv: number[], index: number[], x: number, y: number, z: number, size: number, which: number): void {
  const rows = 12, sides = 24, base = position.length / 3;
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= sides; k++) {
    const t = i / rows, lat = -1.12 + t * (Math.PI / 2 + 1.12), r = Math.cos(lat) * (lat < 0 ? 1 - 0.28 * (lat / 1.12) ** 2 : 1), a = (k / sides) * Math.PI * 2;
    position.push(x + Math.cos(a) * r * size, y + (Math.sin(lat) * (lat < 0 ? 1.28 : 1.02) + 1.15) * size, z + Math.sin(a) * r * size);
    uv.push(which + Math.min(0.999, k / sides), t);
    if (i < rows && k < sides) { const n = base + i * (sides + 1) + k; index.push(n, n + sides + 1, n + 1, n + 1, n + sides + 1, n + sides + 2); }
  }
  standBox(solid, x, y - size * 0.62, z, size * 0.26, size * 0.2, size * 0.26, 0x4a3020, 0x2a1c14);
  for (const [i, k] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) strut(solid, new Vec3(x + i * size * 0.12, y - size * 0.43, z + k * size * 0.12), new Vec3(x + i * size * 0.24, y + size * 0.02, z + k * size * 0.24), size * 0.018, IRON);
}

/**
 * La feria de medianoche. Carpa, noria, tobogán, tiovivo y globos alrededor de una vuelta que es una montaña rusa; y encima de la pista, los
 * números: el salto por los aros de fuego, la cuesta que pasa por el ojo del looping y la calavera que se traga a las naves en el tren fantasma.
 */
export const CIRCUS: MonumentPlan = {
  lofty: true,
  clear: [
    drop(TENT.x - 1, TENT.z, TENT.x + 1, TENT.z, TENT.radius * 1.5), drop(TENT.x, TENT.z, PLACE.coil.x, PLACE.coil.z, 1300), drop(PLACE.coil.x, PLACE.coil.z - 1700, PLACE.coil.x, PLACE.coil.z + 1700, 2100),
    drop(PLACE.hoop.x - 1300, PLACE.hoop.z, PLACE.hoop.x + 1300, PLACE.hoop.z, 900), drop(TOWER.x, TOWER.z - 1, TOWER.x, TOWER.z + 1, 1100), drop(CAROUSEL.x - 1, CAROUSEL.z, CAROUSEL.x + 1, CAROUSEL.z, 1200),
    drop(5300, 19000, 5300, 24000, 1300),
  ],
  raise(track: Track, ground): Monument {
    const group = new THREE.Group(), time = { value: 0 }, flare = { value: 0 }, f = createFrame(), g = createFrame(), random = seededRandom(1768);
    const solid = new MeshBuilder(), glow = new MeshBuilder(), clearance = new TrackClearance(track), bulbs = new Bulbs(), metal = mixedMaterial();
    metal.defines = { ...metal.defines, HAZE };
    const along = (mark: number): number => track.fromPlan(circusPart(mark));

    raiseTent(group, solid, glow, bulbs, time, ground);
    const wheel = createWheel(solid, glow, clearance, ground, metal, time);
    group.add(wheel.group, createSearchlights(time, ground), createFireworks(time));

    // Aros de fuego, cada uno con dos patas por fuera del vuelo.
    const jump = track.zones.jumps[0], fire = livingLight(time, FIRE), flames: THREE.PlaneGeometry[] = [], sides = 40;
    fire.uniforms.flare = flare;
    fire.fragmentShader = `uniform float flare;\n${fire.fragmentShader}`;
    track.sample(jump.lip, f); track.sample(jump.end, g);
    const hoops = HOOPS.map(([part, lift]) => new Vec3().lerpVectors(f.pos, g.pos, part).addScaled(new Vec3(0, 1, 0), lift));
    for (const { x, y, z } of hoops) {
      const at = (k: number, r: number = HOOP.radius): Vec3 => new Vec3(x + Math.sin((k / sides) * Math.PI * 2) * r, y - Math.cos((k / sides) * Math.PI * 2) * r, z);
      for (let k = 0; k < sides; k++) { strut(solid, at(k), at(k + 1), HOOP.thick, IRON); strut(glow, at(k + 0.1, HOOP.radius - 20), at(k + 0.9, HOOP.radius - 20), 12, 0xff7a1c); }
      for (const s of [1, -1]) {
        const grip = new Vec3(x + s * HOOP.radius * 0.94, y - HOOP.radius * 0.34, z), foot = new Vec3(x + s * (HOOP.radius + 420), ground, z), mid = new Vec3().lerpVectors(grip, foot, 0.5);
        strut(solid, grip, foot, 62, IRON); strut(solid, new Vec3(x + s * HOOP.radius * 0.72, y - HOOP.radius * 0.7, z), mid, 40, IRON);
      }
      flames.push(new THREE.PlaneGeometry(HOOP.radius * 3, HOOP.radius * 3).translate(x, y, z));
    }
    for (const plane of flames) { const mesh = new THREE.Mesh(plane, fire); mesh.renderOrder = 4; group.add(mesh); }

    // El ojo del looping: un blanco de luz por el que luego pasa la cuesta.
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(2100, 2100).rotateY(Math.PI / 2).translate(PLACE.ring.x, PLACE.eye + 110, PLACE.ring.z), livingLight(time, `
  float r = length( vUv - 0.5 ) * 2.0, wave = 0.5 + 0.5 * cos( 6.2832 * ( r * 4.0 + time * 0.8 ) ), turn = atan( vUv.y - 0.5, vUv.x - 0.5 ) / 6.2832;
  for ( int i = 0; i < 3; i ++ ) {
    float at = 0.66 + 0.13 * float( i ), line = 1.0 - smoothstep( 0.008, 0.013, abs( r - at ) ), dash = smoothstep( 0.1, 0.14, abs( fract( turn * 24.0 + time * ( i == 1 ? - 0.5 : 0.5 ) ) - 0.5 ) );
    color += ( i == 1 ? vec3( 1.0, 0.7, 0.2 ) : vec3( 1.0, 0.2, 0.5 ) ) * ( line * dash * ( 0.35 + 0.9 * wave ) + 0.12 * exp( - abs( r - at ) * 26.0 ) * wave );
  }
  color *= smoothstep( 200.0, 900.0, length( vToEye ) );`));
    eye.renderOrder = 4;
    group.add(eye);

    // La calavera, alrededor de la entrada del túnel.
    const { start } = track.zones.tunnels[0], { pos } = track.sample(start, f);
    raiseFace(group, solid, glow, bulbs, time, new Vec3(pos.x - 60, pos.y + 95, pos.z), 660, ground);

    // Bombillas por los bordes de los números: la rampa, las volteretas y la cuesta.
    for (const [from, to] of [[AT.lip - 3400, AT.lip - 60], [AT.ring, AT.ringEnd], [AT.lift + 600, AT.top + 200], [AT.coil, AT.coilEnd]] as const) {
      const s0 = along(from), n = Math.round((along(to) - s0) / 125);
      for (let i = 0; i <= n; i++) {
        const s = s0 + ((along(to) - s0) * i) / n, w = roadHalf(track, s, track.sample(s, f)) + WALL_WIDTH + 12;
        for (const side of [1, -1]) bulbs.put(point(f, side * w, -14), side > 0 ? GOLD : PINK, i / 7, 40);
      }
    }

    // Pórticos de feria: dos postes a rayas y un arco de bombillas con banderines.
    for (const { s: at, kind } of placeLandmarks(track, false, true)) {
      if (kind !== 'arch' && kind !== 'billboard') continue;
      track.sample(at, f);
      // Nada delante de la calavera, que se ve venir desde que empieza la curva.
      if (f.basis.up.y < 0.8 || (at > along(AT.ringEnd) && at < along(AT.tight))) continue;
      const half = roadHalf(track, at, f) + ARCH.aside, spot = (side: number, up: number): Vec3 => point(f, side, up);
      if ([half, -half].some((side) => clearance.crosses(spot(side, -200), spot(side, ARCH.tall), at)) || clearance.crosses(spot(half, 620), spot(-half, 620), at)) continue;
      const bow = (t: number, out = 0): Vec3 => spot(Math.cos(Math.PI * (1 - t)) * -(half + out), ARCH.tall + Math.sin(Math.PI * t) * (300 + out)), steps = 20;
      for (const s of [1, -1]) {
        for (let i = 0; i < 6; i++) strut(solid, spot(s * half, -260 + (i * (ARCH.tall + 260)) / 6), spot(s * half, -260 + ((i + 1) * (ARCH.tall + 260)) / 6), 52, i % 2 ? SCARLET : IVORY);
        strut(solid, spot(s * half, -240), spot(s * (half - ARCH.aside), -60), 34, IRON);
        const { x, y, z } = spot(s * half, ARCH.tall);
        standBox(glow, x, y, z, 62, 40, 62, GOLD);
      }
      for (let i = 0; i < steps; i++) {
        strut(solid, bow(i / steps), bow((i + 1) / steps), 34, i % 2 ? SCARLET : IVORY);
        bulbs.put(bow((i + 0.5) / steps, 34), i % 2 ? PINK : GOLD, i / 5, 40);
        if (i > 1 && i < steps - 2) {
          const a = bow(i / steps, -18), b = bow((i + 1) / steps, -18), tip = new Vec3().lerpVectors(a, b, 0.5).addScaled(f.basis.up, -64), tone = [0x9c2030, 0xa87818, 0x20588c][i % 3];
          glow.tri(a, b, tip, tone); glow.tri(b, a, tip, tone);
        }
      }
    }

    // La torre del tobogán: espiral de luz de abajo arriba, y la rampa que baja dándole vueltas.
    const { x: tx, z: tz } = TOWER;
    group.add(new THREE.Mesh(turned([[TOWER.radius * 1.2, ground], [TOWER.radius, ground + 700], [TOWER.radius * 0.8, TOWER.top], [TOWER.radius * 1.25, TOWER.top + 60], [TOWER.radius * 1.25, TOWER.top + 260], [TOWER.radius * 1.05, TOWER.top + 420], [TOWER.radius * 0.55, TOWER.top + 640], [TOWER.radius * 0.2, TOWER.top + 900], [6, TOWER.top + 1250]], 32, tx, 0, tz), livingSkin(time, `
  float far = length( vToEye ), up = ( vPlace.y - ${ground.toFixed(1)} ) / 760.0, twist = fract( vUv.x * 2.0 - up * 0.5 ), pale = step( 0.5, twist );
  vec3 side = normalize( vSide );
  float key = 0.5 + 0.5 * dot( side, normalize( vec3( - 0.5, 0.45, 0.7 ) ) ), rim = pow( 1.0 - abs( dot( side, vToEye / far ) ), 2.0 );
  color = mix( vec3( 0.2, 0.012, 0.03 ), vec3( 0.24, 0.19, 0.15 ), pale ) * ( 0.2 + 0.9 * key * key ) + vec3( 0.3, 0.08, 0.22 ) * rim * 0.35;
  float edge = min( abs( twist - 0.5 ), min( twist, 1.0 - twist ) ), run = pow( 0.5 + 0.5 * cos( 6.2832 * ( up * 0.35 - time * 0.3 ) ), 3.0 );
  color += mix( vec3( 1.0, 0.55, 0.12 ), vec3( 1.0, 0.18, 0.45 ), pale ) * ( 1.0 - smoothstep( 0.012, 0.03, edge ) ) * ( 0.35 + 1.1 * run );
  float room = step( ${TOWER.top.toFixed(1)} + 70.0, vPlace.y ) * step( vPlace.y, ${TOWER.top.toFixed(1)} + 250.0 );
  color = mix( color, vec3( 1.0, 0.6, 0.22 ) * ( 0.5 + 0.5 * step( 0.2, fract( vUv.x * 16.0 ) ) ), room );`)));
    const coils = TOWER.turns * 22, high = TOWER.top - 300 - ground;
    for (let i = 0; i < coils; i++) {
      const spot = (k: number, r: number, up: number): Vec3 => { const a = (k / 22) * Math.PI * 2, y = ground + 100 + (high * k) / coils; return new Vec3(tx + Math.cos(a) * r, y + up, tz + Math.sin(a) * r); };
      const near = TOWER.radius * (1 - (0.2 * i) / coils) - 10, far = near + TOWER.slide, tone = Math.floor(i / 2) % 2 ? SCARLET : IVORY;
      solid.quad(spot(i, near, 0), spot(i + 1, near, 0), spot(i + 1, far, 20), spot(i, far, 20), tone);
      solid.quad(spot(i, far, 20), spot(i + 1, far, 20), spot(i + 1, near, 0), spot(i, near, 0), IRON);
      solid.quad(spot(i, far, 20), spot(i + 1, far, 20), spot(i + 1, far, 95), spot(i, far, 95), tone);
      solid.quad(spot(i + 1, far, 20), spot(i, far, 20), spot(i, far, 95), spot(i + 1, far, 95), tone);
      bulbs.put(spot(i, far, 112), i % 2 ? GOLD : PINK, i / 6, 44);
    }

    // El tiovivo: gira entero, con sus naves de juguete colgadas de los mástiles.
    const ride = new THREE.Group(), body = new MeshBuilder(), lamps = new MeshBuilder(), { radius: wide } = CAROUSEL, eaves = 380, slices = 24;
    const round = (k: number, r: number, y: number): Vec3 => new Vec3(Math.cos((k / slices) * Math.PI * 2) * r, y, Math.sin((k / slices) * Math.PI * 2) * r);
    for (let k = 0; k < slices; k++) {
      const tone = k % 2 ? SCARLET : IVORY, hub = new Vec3(0, eaves + 420, 0);
      body.tri(round(k + 1, wide, eaves), round(k, wide, eaves), hub, tone);
      body.tri(round(k, wide, eaves), round(k + 1, wide, eaves), new Vec3(0, eaves + 20, 0), IRON);
      const low = round(k + 0.5, wide * 1.01, eaves - 110);
      body.tri(round(k, wide * 1.01, eaves), round(k + 1, wide * 1.01, eaves), low, tone); body.tri(round(k + 1, wide * 1.01, eaves), round(k, wide * 1.01, eaves), low, tone);
      body.quad(round(k + 1, wide * 1.05, 0), round(k, wide * 1.05, 0), new Vec3(0, 0, 0), new Vec3(0, 0, 0), 0x3a2a34);
      body.quad(round(k, wide * 1.05, 0), round(k + 1, wide * 1.05, 0), round(k + 1, wide * 0.9, -120), round(k, wide * 0.9, -120), IRON); body.quad(round(k + 1, wide * 1.05, 0), round(k, wide * 1.05, 0), round(k, wide * 0.9, -120), round(k + 1, wide * 0.9, -120), IRON);
      strut(lamps, round(k + 0.08, wide * 1.04, eaves + 8), round(k + 0.92, wide * 1.04, eaves + 8), 20, k % 2 ? GOLD : PINK);
      strut(lamps, round(k + 0.08, wide * 1.06, 6), round(k + 0.92, wide * 1.06, 6), 14, GOLD);
      strut(lamps, round(k, 205, 20), round(k, 205, eaves - 20), 16, k % 2 ? CYAN : PINK);
      strut(body, round(k, 170, 0), round(k + 1, 170, 0), 60, IRON); strut(body, round(k, 170, eaves), round(k + 1, 170, eaves), 60, IRON);
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * slices, r = k % 2 ? wide * 0.78 : wide * 0.52, y = 130 + 70 * Math.sin(k * 2.4), p = round(a, r, y), turn = (k / 16) * Math.PI * 2, ahead = new Vec3(-Math.sin(turn), 0, Math.cos(turn)), out = new Vec3(Math.cos(turn), 0, Math.sin(turn)), tone = [0x8a1a2c, 0xa86a14, 0x24507e, 0x5a2a86][k % 4];
      const spot = (l: number, w: number, h: number): Vec3 => new Vec3().copy(p).addScaled(ahead, l).addScaled(out, w).addScaled(new Vec3(0, 1, 0), h);
      strut(body, round(a, r, 0), round(a, r, eaves), 10, 0xb08a3a);
      const nose = spot(130, 0, 4), roof = spot(-20, 0, 42), wings = [spot(-80, 78, 0), spot(-80, -78, 0)], tail = spot(-70, 0, 24), keel = spot(-60, 0, -22);
      for (const [i, s] of [[0, 1], [1, -1]] as const) for (const [q, u, w] of [[nose, roof, wings[i]], [roof, tail, wings[i]], [nose, wings[i], keel], [keel, wings[i], tail]] as const) { if (s > 0) body.tri(q, u, w, tone); else body.tri(q, w, u, tone); }
      strut(lamps, spot(-74, 40, 6), spot(-74, -40, 6), 14, 0xffd08a);
    }
    ride.add(new THREE.Mesh(body.build({ glow: lamps }), metal));
    ride.position.set(CAROUSEL.x, CAROUSEL.y, CAROUSEL.z);
    group.add(ride);
    group.add(new THREE.Mesh(turned([[260, ground], [180, CAROUSEL.y - 200], [wide * 0.9, CAROUSEL.y - 110]], 16, CAROUSEL.x, 0, CAROUSEL.z), new THREE.MeshLambertMaterial({ color: IRON, side: THREE.DoubleSide })));

    // Globos anclados sobre la feria.
    const position: number[] = [], uv: number[] = [], index: number[] = [], baskets = new MeshBuilder(), float = new THREE.Group();
    BALLOONS.forEach(([x, y, z, size], i) => balloon(baskets, position, uv, index, x, y, z, size, i));
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    cloth.setIndex(index);
    cloth.computeVertexNormals();
    float.add(new THREE.Mesh(cloth, livingSkin(time, BALLOON, THREE.DoubleSide)), new THREE.Mesh(baskets.build(), metal));
    group.add(float);

    group.add(new THREE.Mesh(solid.build({ glow }), metal), bulbs.hang().group);
    const beacons = createBeacons([new THREE.Vector3(tx, TOWER.top + 1270, tz), new THREE.Vector3(TENT.x, TENT.peak + 1500, TENT.z)]), phase = random() * 9;
    group.add(beacons.group);

    /** De qué lado del aro de en medio estaba cada cámara: al cruzarlo, se aviva. */
    const before = new WeakMap<THREE.Camera, number>(), [, middle] = hoops;
    let crossed = -9;
    return {
      group,
      animate(seconds, camera) {
        time.value = seconds % 900;
        wheel.animate(seconds, camera);
        bulbs.animate(seconds);
        beacons.animate(seconds);
        ride.rotation.y = -seconds * 0.35;
        float.position.set(70 * Math.sin(seconds * 0.11 + phase), 55 * Math.sin(seconds * 0.23), 70 * Math.cos(seconds * 0.09));
        const { position: at } = camera, side = Math.sign(at.z - middle.z), was = before.get(camera);
        if (was !== undefined && was !== side && Math.abs(at.x - middle.x) < HOOP.radius && at.y > middle.y - HOOP.radius) crossed = seconds;
        before.set(camera, side);
        const late = seconds - crossed;
        flare.value = late >= 0 && late < 1.4 ? (1 - late / 1.4) ** 2 : 0;
      },
      contains({ x, y, z }) {
        const dx = x - TENT.x, dz = z - TENT.z;
        if (Math.hypot(dx, dz) < TENT.radius && y < canvasHeight(dx, dz)) return true;
        if (y < TOWER.top && Math.hypot(x - tx, z - tz) < TOWER.radius) return true;
        return Math.hypot(y - WHEEL.y, z - WHEEL.z) < 110 && Math.abs(x - WHEEL.x) < 1500;
      },
    };
  },
};
