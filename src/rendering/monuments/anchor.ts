import * as THREE from 'three';
import { Vec3 } from '../../math/vec3';
import { SKYFALL_HEARTS, SKYFALL_MARKS, skyfallPart } from '../../track/skyfallCircuit';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { AbyssMist } from '../abyssMist';
import { createBeacons } from '../cityLife';
import { TrackClearance } from '../clearance';
import { standBox, strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { SKYFALL_NIGHT } from '../palette';
import { roadHalf } from '../roadShape';
import type { Monument, MonumentPlan } from './monument';
import { HAZE, livingLight, livingSkin, turned } from './monument';

/** La columna del sacacorchos: radio, lo que asoma por encima de la meta y su corona. La de la vuelta de abajo es más baja. */
const COLUMN = { radius: 880, over: 1500, crown: 3100 } as const;
const STUMP = { radius: 620, over: 700 } as const;
const FLUTES = 24;
/** El mar de nubes que se atraviesa en la caída: alturas respecto a la salida, tamaño del dibujo y lo que tapa cada lámina. */
const DECK = [{ at: -1450, tile: 9000, opacity: 0.62, from: 0.36 }, { at: -1700, tile: 14500, opacity: 0.9, from: 0.24 }, { at: -2000, tile: 7000, opacity: 0.75, from: 0.3 }] as const;
const DECK_TINTS = { warm: 0x36587a, cold: 0x7a9fc4 } as const;
/** Las dos torres entre las que se cae: separación del borde de la calzada, ancho, fondo y lo que asoman sobre la salida. */
const GATE = { aside: 520, wide: 760, deep: 2300, over: 1250 } as const;

const STEEL = 0x2a343e;
const DARK = 0x131a21;
const ICE = 0x4fd8ff;
const PALE = 0xe6f6ff;
const AMBER = 0xffb45c;

/** Fachada acanalada, con sus ventanas, por la que cae la luz: hilos que se descuelgan cada vez más deprisa hasta perderse en el fondo. */
const skin = (turns: string): string => `
  float far = length( vToEye ), clear = 1.0 - smoothstep( 2200.0, 8000.0, far ), across = ${turns};
  float key = max( 0.0, dot( normalize( vSide ), normalize( vec3( 0.12, 0.5, -1.0 ) ) ) ), flute = abs( fract( across ) - 0.5 ) * 2.0;
  vec2 plate = vec2( across * 4.0, vPlace.y / 88.0 ), cell = floor( plate ), in_ = fract( plate );
  float seam = min( min( in_.x, 1.0 - in_.x ) * 1.8, min( in_.y, 1.0 - in_.y ) );
  color = vec3( 0.024, 0.036, 0.052 ) * ( 0.7 + 0.5 * chance( cell ) ) * mix( 1.0, 0.45 + 0.55 * smoothstep( 0.0, 0.05, seam ), clear ) * ( 0.5 + 1.1 * key ) * ( 0.6 + 0.4 * flute );
  float deck = step( 0.66, chance( vec2( cell.y, 5.0 ) ) ), pane = step( 0.5, chance( floor( vec2( across * 26.0, vPlace.y / 30.0 ) ) ) ) * step( 0.28, fract( across * 26.0 ) ) * step( 0.42, fract( vPlace.y / 30.0 ) );
  color += mix( vec3( 1.0, 0.66, 0.34 ), vec3( 0.55, 0.85, 1.0 ), step( 0.45, chance( vec2( cell.y, 9.0 ) ) ) ) * deck * step( 0.3, flute ) * mix( 0.13, pane * 0.85, clear );
  // Cada canal lleva su hilo, con su propio paso.
  float lane = floor( across ), fall = vPlace.y / 1500.0 + time * ( 0.9 + 0.5 * chance( vec2( lane, 3.0 ) ) ) + chance( vec2( lane, 11.0 ) ) * 9.0;
  float drop = pow( fract( fall ), 7.0 ), thread = 1.0 - smoothstep( 0.0, 0.16, flute );
  color += mix( vec3( 0.1, 0.62, 1.0 ), vec3( 0.75, 0.95, 1.0 ), drop ) * thread * ( 0.2 + 2.2 * drop );`;

/** La columna alrededor de la que se sube a la meta, las torres de la caída y el mar de nubes que lo parte todo en dos. */
export const ANCHOR: MonumentPlan = {
  lofty: true,
  clear: SKYFALL_HEARTS.map(({ x, z }, i) => ({ from: new THREE.Vector2(x - 1, z), to: new THREE.Vector2(x + 1, z), room: i ? COLUMN.radius + 260 : STUMP.radius + 260 })),
  raise(track: Track, ground): Monument {
    const group = new THREE.Group(), time = { value: 0 }, f = createFrame(), solid = new MeshBuilder(), glow = new MeshBuilder(), clearance = new TrackClearance(track), walls: THREE.BufferGeometry[] = [], beacons: THREE.Vector3[] = [];
    const at = (mark: number): typeof f => track.sample(track.fromPlan(skyfallPart(mark)), f), [low, high] = SKYFALL_HEARTS;
    const start = at(SKYFALL_MARKS.top).pos.y, strip = at(SKYFALL_MARKS.strip).pos.y;

    // Las dos columnas, con sus collares.
    const columns = [{ ...high, reach: COLUMN.radius, top: start + COLUMN.over }, { ...low, reach: STUMP.radius, top: strip + STUMP.over }];
    for (const { x, z, reach, top } of columns) {
      walls.push(turned([[reach * 1.02, ground - 200], [reach * 0.94, ground + (top - ground) * 0.55], [reach * 0.9, top]], FLUTES * 4, x, 0, z));
      const spot = (turn: number, r: number, y: number): Vec3 => new Vec3(x + Math.cos(turn) * r, y, z + Math.sin(turn) * r), n = 40;
      const collar = (y: number, r: number, thick: number, tone: number): void => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
          if (clearance.crosses(spot(a, r + thick, y), spot(b, r + thick, y))) continue;
          strut(solid, spot(a, r, y), spot(b, r, y), thick, i % 4 ? STEEL : DARK);
          if (i % 4 !== 3) strut(glow, spot(a + 0.02, r + thick * 0.56, y), spot(b - 0.02, r + thick * 0.56, y), thick * 0.16, tone);
        }
      };
      for (let y = top - 260, i = 0; y > ground + 900; y -= 980, i++) collar(y, reach * 0.95, 84, i % 3 === 2 ? AMBER : ICE);
    }
    // La corona: un aro enorme sobre la meta, colgado de la columna, con un faro que sube al cielo.
    const { x, z, top } = columns[0], ring = (turn: number, r: number, y: number): Vec3 => new Vec3(x + Math.cos(turn) * r, y, z + Math.sin(turn) * r), sides = 72, halo = top + 360;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
      strut(solid, ring(a, COLUMN.crown, halo), ring(b, COLUMN.crown, halo), 170, i % 6 ? STEEL : DARK);
      strut(solid, ring(a, COLUMN.crown - 420, halo + 60), ring(b, COLUMN.crown - 420, halo + 60), 90, DARK);
      if (i % 6 !== 5) strut(glow, ring(a + 0.008, COLUMN.crown + 92, halo), ring(b - 0.008, COLUMN.crown + 92, halo), 34, i % 12 < 6 ? ICE : PALE);
      if (i % 3 === 0) strut(glow, ring(a, COLUMN.crown - 30, halo - 90), ring(b, COLUMN.crown - 30, halo - 90), 20, ICE);
      if (i % 6 === 0) {
        strut(solid, ring(a, COLUMN.radius * 0.86, top - 260), ring(a, COLUMN.crown - 40, halo - 40), 74, STEEL);
        strut(solid, ring(a, COLUMN.radius * 0.86, halo + 300), ring(a, COLUMN.crown - 40, halo + 30), 40, STEEL);
        if (i % 12 === 0) { const { x: bx, y, z: bz } = ring(a, COLUMN.crown, halo + 130); beacons.push(new THREE.Vector3(bx, y, bz)); }
      }
    }
    walls.push(turned([[COLUMN.radius * 0.9, top], [COLUMN.radius * 0.9, top + 90], [COLUMN.radius * 0.6, top + 420], [COLUMN.radius * 0.22, top + 760], [60, top + 1500], [0, top + 1500]], FLUTES * 4, x, 0, z));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(300, 70, 7000, 24, 1, true).translate(x, top + 1500 + 3500, z), livingLight(time, `
  float facing = abs( dot( normalize( vSide ), normalize( vToEye ) ) ), run = fract( vPlace.y / 1100.0 + time * 1.2 );
  color = vec3( 0.35, 0.8, 1.0 ) * pow( facing, 2.0 ) * ( 0.25 + 0.4 * pow( run, 4.0 ) ) * pow( max( 0.0, 1.0 - vUv.y ), 1.4 );`));
    beam.renderOrder = 3;
    group.add(beam);

    // La puerta del abismo: dos torres que acompañan toda la caída, una a cada lado.
    const mid = at((SKYFALL_MARKS.dive + SKYFALL_MARKS.foot) / 2), gate = { x: mid.pos.x, z: mid.pos.z }, off = roadHalf(track, 0, mid) + GATE.aside + GATE.wide / 2, roof = start + GATE.over;
    for (const side of [1, -1]) {
      const z0 = gate.z + side * off, tall = roof - ground;
      const slab = new THREE.BoxGeometry(GATE.deep, tall, GATE.wide).translate(gate.x, ground + tall / 2, z0);
      walls.push(slab);
      for (const [y, grow] of [[roof, 90], [start - 900, 60], [start - 2900, 60]] as const) {
        standBox(solid, gate.x, y - 60, z0, GATE.deep + grow * 2, 120, GATE.wide + grow * 2, STEEL, DARK);
        standBox(glow, gate.x, y - 14, z0, GATE.deep + grow * 2 + 8, 22, GATE.wide + grow * 2 + 8, y === roof ? PALE : ICE);
      }
      for (const end of [1, -1]) {
        standBox(solid, gate.x + end * (GATE.deep / 2), ground, z0 - side * (GATE.wide / 2), 150, tall + 340, 150, STEEL);
        standBox(glow, gate.x + end * (GATE.deep / 2 + 77), ground + 400, z0 - side * (GATE.wide / 2), 6, tall - 300, 44, ICE);
        beacons.push(new THREE.Vector3(gate.x + end * (GATE.deep / 2), roof + 380, z0 - side * (GATE.wide / 2)));
      }
    }
    const metal = mixedMaterial();
    metal.defines = { ...metal.defines, HAZE };
    group.add(new THREE.Mesh(solid.build({ glow }), metal));
    const round = livingSkin(time, skin(`vUv.x * ${FLUTES.toFixed(1)}`)), flat = livingSkin(time, skin('( abs( vSide.x ) > 0.5 ? vPlace.z : vPlace.x ) / 128.0'));
    walls.forEach((wall) => group.add(new THREE.Mesh(wall, wall instanceof THREE.BoxGeometry ? flat : round)));

    // El mar de nubes, de dos caras: por arriba se ve la luna en él, y desde abajo es el techo.
    const center = new THREE.Vector2((x + gate.x) / 2, 0), deck = new AbyssMist(SKYFALL_NIGHT, start, center, 70000, DECK.map(({ at: height, ...sheet }) => ({ height, ...sheet })), DECK_TINTS);
    group.add(deck.group);
    const lights = createBeacons(beacons);
    group.add(lights.group);
    return {
      group,
      animate: (seconds) => { time.value = seconds % 900; deck.animate(seconds); lights.animate(seconds); },
      contains: ({ x: px, y, z: pz }) => columns.some((c) => y < c.top && Math.hypot(px - c.x, pz - c.z) < c.reach * 0.96) || (y < roof && Math.abs(px - gate.x) < GATE.deep / 2 && Math.abs(Math.abs(pz - gate.z) - off) < GATE.wide / 2),
    };
  },
};
