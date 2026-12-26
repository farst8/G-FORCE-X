import * as THREE from 'three';
import { Vec3 } from '../math/vec3';
import type { Track, TrackFrame, TrackZones } from '../track/track';
import { createFrame } from '../track/track';
import { draw } from './canvas';
import { MeshBuilder, mixedMaterial } from './meshBuilder';
import type { Theme } from './palette';
import { PALETTE } from './palette';
import { WALL_HEIGHT, WALL_WIDTH, point, roadHalf } from './roadShape';
import type { TrackDetail } from './trackDetail';
import { LIGHT_BLENDING } from './wetRoad';

const STEP = 50;
/** Desde cuánto antes de la bifurcación se señalan los dos carriles, y lo que mide cada flecha. */
const SIGNED = 2100;
const TILE = 300;
/** El costado de la rampa va un poco más afuera que el muro que tapa. */
const FLANK_OUT = 17;
/** Espolón que separa los dos carriles antes de que la rampa levante: desde dónde sale, su grueso y su altura. */
const NOSE_BEFORE = 260;
const NOSE_THICK = 34;
/** Colores de cada camino: el de dentro, el de la energía; el de fuera, el de los turbos. */
const SAFE = 0xff5fae;
const FAST = 0xffc61a;

const f = createFrame(), g = createFrame(), up = new Vec3();

/** Cuánto levanta un segundo camino sobre la calzada de la que sale. */
export function liftAbove(main: Track, side: Track, s: number): number {
  main.sample(s, f);
  side.sample(s, g);
  return up.subVectors(g.pos, f.pos).dot(f.basis.up);
}

/** El segundo camino, con solo lo que hay en su tramo: fuera de él es la misma pista, y ya está dibujada. */
export function sideOnly(track: Track): Track | null {
  if (!track.side) return null;
  const { track: side, span } = track.side, { zones } = side, inside = ({ start }: { readonly start: number }): boolean => track.wrap(start - span.start) < span.length;
  const own: TrackZones = {
    ...zones, boostPads: zones.boostPads.filter(inside), pits: zones.pits.filter(inside), jumps: zones.jumps.filter(({ lip }) => inside({ start: lip })), leaps: [], mines: [], grounds: [], loops: [], tunnels: [],
  };
  return Object.create(side, { zones: { value: own } }) as Track;
}

/** Flechas de los dos carriles antes de separarse. */
function laneArrows(): THREE.CanvasTexture {
  const texture = draw(128, 256, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 128, 256);
    c.shadowColor = '#fff'; c.shadowBlur = 10;
    c.fillStyle = '#fff';
    // Arriba en la imagen es hacia delante en la pista.
    c.beginPath();
    for (const [x, y] of [[64, 36], [112, 104], [80, 104], [80, 220], [48, 220], [48, 104], [16, 104]]) c.lineTo(x, y);
    c.fill();
  });
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Donde la pista se parte en dos: flechas en el suelo, el espolón que las separa y los costados de la rampa. */
export function createForkView(main: Track, side: Track, theme: Theme): TrackDetail {
  const group = new THREE.Group(), fork = main.side;
  if (!fork?.solid) return { group, animate: () => undefined };
  const a = createFrame(), b = createFrame(), ma = createFrame(), mb = createFrame(), solid = new MeshBuilder(), glow = new MeshBuilder(), floor = new MeshBuilder(), { span, solid: ramp, lanes } = fork, lip = ramp.start + ramp.length;
  let raised = span.start;
  while (raised < lip && liftAbove(main, side, raised) < 3) raised += 10;

  /** El punto de la calzada que queda bajo otro. */
  const under = (m: TrackFrame, p: Vec3): Vec3 => point(m, new Vec3().subVectors(p, m.pos).dot(m.basis.left), 0);
  const panel = (m: MeshBuilder, [p, q, r, s]: readonly [Vec3, Vec3, Vec3, Vec3], flip: boolean, color: number): void => (flip ? m.quad(q, p, s, r, color) : m.quad(p, q, r, s, color));
  for (let s = raised, i = 0; s < lip; s += STEP, i++) {
    const to = Math.min(lip, s + STEP);
    side.sample(s, a); side.sample(to, b); main.sample(s, ma); main.sample(to, mb);
    for (const edge of [1, -1]) {
      const at = (frame: TrackFrame, where: number, out: number, height: number): Vec3 => point(frame, edge * (roadHalf(side, where, frame, edge) + WALL_WIDTH + out), height);
      const [ta, tb] = [at(a, s, FLANK_OUT, -2), at(b, to, FLANK_OUT, -2)], [la, lb] = [under(ma, ta), under(mb, tb)], mid = (p: Vec3, q: Vec3, t: number): Vec3 => new Vec3().lerpVectors(p, q, t).addScaled(ma.basis.left, edge * 1.5);
      panel(solid, [la, lb, tb, ta], edge < 0, i % 4 < 2 ? theme.slab : PALETTE.dark);
      // Franja encendida a media altura, y a rayas el pie: se ve que ahí no se puede cambiar de carril.
      panel(glow, [mid(la, ta, 0.86), mid(lb, tb, 0.86), mid(lb, tb, 0.92), mid(la, ta, 0.92)], edge < 0, i % 4 < 3 ? FAST : PALETTE.white);
      panel(glow, [mid(la, ta, 0.03), mid(lb, tb, 0.03), mid(lb, tb, 0.12), mid(la, ta, 0.12)], edge < 0, i % 2 ? PALETTE.arrow : PALETTE.dark);
      // El canto de arriba, entre el muro y el costado.
      const [ra, rb] = [at(a, s, -4, -2), at(b, to, -4, -2)];
      panel(solid, [ta, tb, rb, ra], edge < 0, PALETTE.dark);
    }
  }
  // El corte de la rampa, de lado a lado: es lo que ve quien viene por abajo si mira atrás, y tapa el hueco de debajo.
  side.sample(lip, a); main.sample(lip, ma);
  const w = roadHalf(side, lip, a) + WALL_WIDTH + FLANK_OUT, [tl, tr] = [point(a, w, -2), point(a, -w, -2)];
  solid.quad(under(ma, tr), under(ma, tl), tl, tr, theme.slab);

  // El espolón: crece hasta juntarse con el muro de la rampa.
  const split = (lanes[0] + lanes[1]) / 2, from = raised - NOSE_BEFORE, whole = raised + 170;
  for (let s = from; s < whole; s += STEP) {
    const to = Math.min(whole, s + STEP), high = (at: number): number => WALL_HEIGHT * Math.min(1, (at - from + 20) / (NOSE_BEFORE * 0.8)), wide = (at: number): number => (NOSE_THICK / 2) * Math.min(1, (at - from + 60) / NOSE_BEFORE);
    main.sample(s, a); main.sample(to, b);
    const at = (x: 0 | 1, y: number, z: 0 | 1): Vec3 => point(z ? a : b, split + (x ? -1 : 1) * wide(z ? s : to), y * high(z ? s : to));
    solid.box((x, y, z) => at(x, y, z), PALETTE.dark, Math.round((s - from) / STEP) % 2 ? PALETTE.arrow : PALETTE.white, false);
    for (const x of [0, 1] as const) {
      const lift = (z: 0 | 1, y: number): Vec3 => at(x, y, z).addScaled((z ? a : b).basis.left, x ? -1.5 : 1.5);
      panel(glow, [lift(1, 0.35), lift(0, 0.35), lift(0, 0.7), lift(1, 0.7)], x === 1, x ? FAST : SAFE);
    }
  }

  // Un carril de cada color, cada vez más vivo.
  for (let s = span.start - SIGNED; s < raised; s += STEP) {
    main.sample(s, a); main.sample(s + STEP, b);
    const t = (s - span.start + SIGNED) / SIGNED, v0 = s / TILE, v1 = (s + STEP) / TILE;
    for (const [k, color] of [SAFE, FAST].entries()) {
      const x = lanes[k] * 0.95, half = 62, tone = new THREE.Color(color).multiplyScalar(0.1 + 0.75 * t).getHex();
      floor.quad(point(a, x + half, 2.2), point(a, x - half, 2.2), point(b, x - half, 2.2), point(b, x + half, 2.2), tone, [[0, v0], [1, v0], [1, v1], [0, v1]]);
    }
  }
  const map = laneArrows();
  group.add(
    new THREE.Mesh(solid.build({ glow }), mixedMaterial({ side: THREE.DoubleSide })),
    new THREE.Mesh(floor.build(), new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, ...LIGHT_BLENDING, depthWrite: false, fog: false })));
  return { group, animate: (seconds) => { map.offset.y = -(seconds * 1.3) % 1; } };
}

/** ¿Pasa por ahí el segundo camino? Para no levantarle nada delante. */
export function onSideRoad({ side }: Track, s: number, p: Vec3, room: number): boolean {
  if (!side) return false;
  side.track.sample(s, f);
  const across = up.subVectors(p, f.pos).dot(f.basis.left), high = up.dot(f.basis.up), bow = f.bend / (2 * f.halfWidth), sag = bow === 0 ? 0 : (1 - Math.sqrt(Math.max(0, 1 - (across * bow) ** 2))) / bow;
  return Math.abs(across) < f.halfWidth + room && high - sag > -room;
}
