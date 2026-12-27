import * as THREE from 'three';
import { Vec3 } from '../math/vec3';
import type { Landmark } from '../track/landmarks';
import type { Track, TrackFrame } from '../track/track';
import { createFrame, isClosedSection } from '../track/track';
import { MeshBuilder, mixedMaterial } from './meshBuilder';
import type { Theme } from './palette';
import { PALETTE } from './palette';
import { LIGHT_BLENDING, markRoad } from './wetRoad';
import { createLightTunnels } from './lightTunnel';
import { createForkView, liftAbove, sideOnly } from './forkView';
import { createGroundView } from './groundView';
import { createJumpRamps } from './jumpRamps';
import { createLeapBands } from './leapBands';
import { createMinesView } from './minesView';
import { COASTER_LOOP, NEON_LOOP, createLoopFrames } from './loopFrame';
import { createRingGates } from './ringGates';
import { TrackClearance } from './clearance';
import { FAIR_TRESTLE, createTrestle } from './trestle';
import { boneRoadTexture } from './bones/boneRoad';
import { woodRoadTexture } from './jungle/woodRoad';
import { SLAB_DEPTH, WALL_HEIGHT, WALL_WIDTH, point, roadHalf } from './roadShape';
import { PAINT_GAIN, ROAD_TILE, roadTexture } from './textures';
import { createTrackDetail } from './trackDetail';
import type { TrackDetail } from './trackDetail';
import { buildLandmarks, buildPillars, buildSigns, buildStart } from './trackProps';

const STEP = 50;
const CHUNK_STEPS = 64;
const EDGE_WIDTH = 14;
/** Anchura de la luz que las barreras proyectan sobre el asfalto. */
const SPILL_WIDTH = 120;
/**
 * Referencias que dan la velocidad: todo lo que se repite cada 200 unidades pasa unas 13 veces por segundo a 1000 km/h,
 * lo más seguido que se puede sin que a 60 FPS parezca ir hacia atrás. El original lo consigue con bandas claras y oscuras
 * por toda la calzada.
 */
const BAND_LIGHT = 0xffffff;
const BAND_DARK = 0x9c9cac;
const RUMBLE_WIDTH = 32;
const RUMBLE_LIGHT = 0xc9d2ea;
const RUMBLE_DARK = 0x0b0d16;
/** La luz de la barrera empieza después: encima de los bloques les quitaría el contraste. */
const SPILL_START = EDGE_WIDTH + RUMBLE_WIDTH;
const LANE_MARK = 0x8d97b3;
/** Los anillos cruzan todo lo demás que hay pintado: van un poco por encima. */
const RING_LIFT = 1.7;
/**
 * Lo pintado va algo más alto donde la calzada se cierra en tubo o cambia de peralte: las caras del asfalto, más anchas que las
 * rayas, asomarían por encima. Lo que sobresalen es un cuarto de su anchura por lo que se retuercen de un corte al siguiente.
 */
const CURVED_LIFT = 1.5;
const TWIST_LIFT = 24;
const POST_HEIGHT = 40;
/** Altura a partir de la cual un muro es de los altos, y lo que baja su remate de luz. */
const TALL = 100;
const TALL_TRIM = 6;
/** Lo que se recorta el asfalto en un hueco, para dar con el sitio exacto. */
const LIP = 0.5;
/** Desde qué arco es ya un tronco, si la pista los tiene. */
const WOODEN = Math.PI * 0.8;
/** Y desde qué lomo, un espinazo. */
const BONY = -0.5;
/** Divisiones laterales de una sección curva. */
const CURVED_COLUMNS = 24;
/**
 * La calzada llana también va a tiras: donde el peralte cambia, una sola a todo lo ancho se doblaría en diente de sierra y
 * asomaría por encima de lo pintado. Los cortes caen en las rayas y en el borde del bordillo: fracción de media calzada, y
 * unidades desde ahí hacia dentro.
 */
const FLAT_CUTS: ReadonlyArray<readonly [edge: number, inset: number]> = [
  [1, 0], [1, SPILL_START], [0.5, 0], [0.25, 0], [0, 0], [-0.25, 0], [-0.5, 0], [-1, -SPILL_START], [-1, 0],
];

/** Aviso en el suelo de un tubo al que le va a faltar: desde cuánto antes, y sus dos tonos. */
const WARNING = 700;
/** Cristal de un tubo transparente entero: también lleva las bandas claras y oscuras, que son las que dicen a qué velocidad se va. */
const CRYSTAL_LIGHT = 0x9fdcff;
const CRYSTAL_DARK = 0x2c4f86;
/** Canto de la calzada que va por fuera de un tubo: fino, para que por dentro no asome por el cristal. */
const THIN_DEPTH = 20;
/** Hasta qué alzada crecen los muros de un segundo camino que sale de la calzada, y desde cuál se dibuja. */
const GROWN = 34;
const RAISED = 3;

/** Color multiplicado por `k`: atenúa las luces que se suman sobre el asfalto. */
export const dim = (color: number, k: number): number => new THREE.Color(color).multiplyScalar(k).getHex();

/** Lo que hay de pista entre dos puntos: entera, hasta el filo de un hueco, desde el otro lado, o nada. */
export function roadBetween(track: Track, from: number, to: number): readonly [number, number] | null {
  const gap = track.gapAhead(from, to - from);
  if (!gap) return [from, to];
  const start = from + track.wrap(gap.start - from), end = from + track.wrap(gap.start + gap.length - from);
  if (track.isGap(from)) return end < to - LIP ? [end, to] : null;
  return start > from + LIP ? [from, start] : null;
}

/** Desde qué arco se corta una sección curva por columnas: una sola cara de lado a lado taparía la boca. */
const ROUND_BRINK = 0.3;
/** Tapa de un cilindro: anillos, en partes del radio, y su tono. */
const CAP = [[1, 0.86, 0.8], [0.86, 0.5, 0.45], [0.5, 0.16, 0.7], [0.16, 0, 0.3]] as const;

/** Canto de una sección curva en el filo de un hueco. El del otro lado lleva su aro de luz, y si es un cilindro, una tapa a la que apuntar. */
function roundBrink(f: TrackFrame, w: number, facing: 1 | -1, depth: number, slab: number, body: MeshBuilder, glow: MeshBuilder): void {
  const face = (m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, color: number): void => {
    const [p, q, r, s] = [point(f, x0, y0), point(f, x1, y0), point(f, x1, y1), point(f, x0, y1)].map((corner) => corner.addScaled(f.basis.forward, facing * (m === glow ? 1.5 : 0)));
    if (facing < 0) m.quad(p, q, r, s, color);
    else m.quad(q, p, s, r, color);
  };
  const drum = f.bend < 0 && isClosedSection(f.bend), radius = (2 * f.halfWidth) / Math.abs(f.bend);
  for (let c = 0; c < CURVED_COLUMNS; c++) {
    const x0 = w * (1 - (2 * c) / CURVED_COLUMNS), x1 = w * (1 - (2 * (c + 1)) / CURVED_COLUMNS), side = c < CURVED_COLUMNS / 2 ? PALETTE.edgeLeft : PALETTE.edgeRight;
    if (!drum) face(body, x0, x1, -depth, 0, slab);
    else for (const [outer, inner, tone] of CAP) face(body, x0, x1, (inner - 1) * radius, (outer - 1) * radius, dim(slab, tone * (c % 2 ? 1 : 0.86)));
    if (facing > 0) continue;
    face(glow, x0, x1, -16, -5, PALETTE.white);
    if (drum) for (const [ring, thick] of [[0.84, 12], [0.48, 9], [0.16, 14]] as const) if (c % 4 !== 3) face(glow, x0, x1, (ring - 1) * radius - thick, (ring - 1) * radius, side);
  }
}

/** Cuánto se alza la pintura en cada uno de los cortes de la vuelta. Va de corte en corte, para que la raya sea continua. */
export function liftsOf(track: Track, steps: number): Float32Array {
  const a = createFrame(), b = createFrame(), ds = track.length / steps, lifts = new Float32Array(steps + 1);
  for (let i = 0; i < steps; i++) {
    track.sample(i * ds, a);
    track.sample((i + 1) * ds, b);
    const twist = Math.max(Math.abs(a.basis.left.dot(b.basis.up)), Math.abs(b.basis.left.dot(a.basis.up)));
    const lift = Math.max(twist * TWIST_LIFT, Math.max(Math.abs(a.bend), Math.abs(b.bend)) > 0.001 ? CURVED_LIFT : 0);
    lifts[i] = Math.max(lifts[i], lift);
    lifts[i + 1] = lift;
  }
  lifts[0] = lifts[steps] = Math.max(lifts[0], lifts[steps]);
  return lifts;
}

/** @param main si se dibuja un segundo camino, la pista de la que sale: solo se dibuja donde hay dos @returns los tramos de asfalto */
function buildRoad(track: Track, theme: Theme, group: THREE.Group, main?: Track): THREE.BufferGeometry[] {
  const asphalt = new THREE.MeshLambertMaterial({ vertexColors: true, map: roadTexture(theme) });
  asphalt.color.setScalar(PAINT_GAIN);
  if (theme.smog) markRoad(asphalt);
  // La madera de los troncos o el hueso del espinazo: nunca hay de los dos.
  const grown = theme.timber ? woodRoadTexture(theme.timber) : theme.bone ? boneRoadTexture(theme.bone) : null, wood = grown ? asphalt.clone() : asphalt;
  if (grown) {
    wood.map = grown;
    // El hueso no se moja: ni refleja ni se repasa.
    if (theme.smog && !theme.bone) markRoad(wood);
  }
  const solid = mixedMaterial();
  const spill = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, ...LIGHT_BLENDING, depthWrite: false, fog: false,
  });
  // Una sola pasada: por defecto Three.js dibuja dos veces lo transparente de dos caras y rehace el
  // material en cada una. Con el techo del tubo a la vista eran unas 30 veces por fotograma, y tirones.
  const glass = new THREE.MeshBasicMaterial({
    color: PALETTE.glass, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
  // Transparente de arriba abajo, con las mismas bandas que el asfalto.
  const crystals = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true });
  const steps = Math.round(track.length / STEP / 16) * 16; // Múltiplo de 16: el patrón cierra sin salto.
  const ds = track.length / steps;
  // La textura se repite un número entero de veces para que cierre en la salida.
  const vPerStep = Math.round(track.length / ROAD_TILE) / steps;
  const a = createFrame(), b = createFrame(), near = createFrame(), surface: THREE.BufferGeometry[] = [];
  const lifts = liftsOf(track, steps);
  // Un segundo camino empieza a ras del otro: se dibuja desde que levanta lo justo para que no se confundan.
  const branch = main?.side ?? null, rampEnd = branch?.solid ? branch.solid.start + branch.solid.length : -Infinity;
  let first = 0, last = track.length;
  if (main && branch) {
    first = branch.span.start;
    last = first + branch.span.length;
    while (first < last && liftAbove(main, track, first) < RAISED) first += 10;
  }
  const depth = main ? THIN_DEPTH : SLAB_DEPTH, firstStep = Math.floor(first / ds), lastStep = Math.min(steps, Math.ceil(last / ds));

  for (let start = firstStep; start < lastStep; start += CHUNK_STEPS) {
    const road = new MeshBuilder(), timber = new MeshBuilder(), body = new MeshBuilder(), glow = new MeshBuilder();
    const wash = new MeshBuilder(), window = new MeshBuilder(), crystal = new MeshBuilder();
    const end = Math.min(start + CHUNK_STEPS, lastStep);
    let bend = 0;
    for (let i = start; i <= end; i++) bend = Math.max(bend, Math.abs(track.sample(i * ds, a).bend));
    const curved = bend > 0.001;

    for (let i = start; i < end; i++) {
      const part = roadBetween(track, Math.max(first, i * ds), Math.min(last, (i + 1) * ds));
      if (!part) continue;
      const [from, to] = part;
      track.sample(from, a);
      track.sample(to, b);
      const wa = roadHalf(track, from, a, 1), wb = roadHalf(track, to, b, 1), ra = roadHalf(track, from, a, -1), rb = roadHalf(track, to, b, -1);
      /** Media calzada de ese lado, en cada corte. */
      const halfA = (e: number): number => (e < 0 ? ra : wa), halfB = (e: number): number => (e < 0 ? rb : wb);
      const v0 = (from / ds) * vPerStep, v1 = (to / ds) * vPerStep;
      /** Esquinas de una tira. `edge` va de -1 a 1; `inset` y `height` van en unidades; `la` y `lb` la alzan en cada corte. */
      const corners = (e0: number, i0: number, h0: number, e1: number, i1: number, h1: number, la = 0, lb = 0): [Vec3, Vec3, Vec3, Vec3] => [
        point(a, e0 * halfA(e0) + i0, h0 + la), point(a, e1 * halfA(e1) + i1, h1 + la),
        point(b, e1 * halfB(e1) + i1, h1 + lb), point(b, e0 * halfB(e0) + i0, h0 + lb),
      ];
      const strip = (m: MeshBuilder, e0: number, i0: number, h0: number, e1: number, i1: number, h1: number, color: number): void =>
        m.quad(...corners(e0, i0, h0, e1, i1, h1), color);
      /** Raya pintada sobre el asfalto. */
      const paint = (m: MeshBuilder, e0: number, i0: number, e1: number, i1: number, height: number, color: number): void =>
        m.quad(...corners(e0, i0, height, e1, i1, height, lifts[i], lifts[i + 1]), color);
      /** Normal del asfalto: continua a lo largo de la pista, para que los reflejos no se corten entre tramos. */
      const upright = (f: TrackFrame, x: number): Vec3 => new Vec3().subVectors(point(f, x, 1), point(f, x, 0)).normalize();
      const rounded = (theme.timber && Math.abs(a.bend) > WOODEN && Math.abs(b.bend) > WOODEN) || (theme.bone && a.bend < BONY && b.bend < BONY);
      const paved = (e0: number, e1: number, repeat: number, color: number, i0 = 0, i1 = 0): void => {
        const across = (e: number, inset: number, w: number): number => ((1 - e + inset / w) / 2) * repeat;
        (rounded ? timber : road).quad(...corners(e0, -i0, 0, e1, -i1, 0), color, [[across(e0, i0, halfA(e0)), v0], [across(e1, i1, halfA(e1)), v0], [across(e1, i1, halfB(e1)), v1], [across(e0, i0, halfB(e0)), v1]],
          [upright(a, e0 * halfA(e0) - i0), upright(a, e1 * halfA(e1) - i1), upright(b, e1 * halfB(e1) - i1), upright(b, e0 * halfB(e0) - i0)]);
      };

      const tone = i % 4 < 2 ? BAND_DARK : BAND_LIGHT;
      if (curved) {
        const closed = isClosedSection(a.bend) && isClosedSection(b.bend), outside = a.bend < 0, middle = (from + to) / 2, clear = closed && track.isGlass(middle);
        /** ¿Falta el suelo de esa columna a esa distancia? */
        const missing = (column: number, s: number): boolean => track.isHole(s, (1 - (2 * column + 1) / CURVED_COLUMNS) * a.halfWidth);
        // Anillos bicolores: dentro del tubo y por fuera del cilindro indican qué lado es cada uno.
        const ring = i % 8 === 0;
        for (let c = 0; c < CURVED_COLUMNS; c++) {
          const e0 = 1 - (2 * c) / CURVED_COLUMNS, e1 = 1 - (2 * (c + 1)) / CURVED_COLUMNS;
          const side = c < CURVED_COLUMNS / 2 ? PALETTE.edgeLeft : PALETTE.edgeRight;
          const fromTop = Math.min(c, CURVED_COLUMNS - 1 - c);
          if (missing(c, middle)) {
            // El filo del otro lado, encendido: es lo que se ve venir.
            if (!missing(c, middle + ds)) glow.quad(point(b, e0 * wb, -22), point(b, e1 * wb, -22), point(b, e1 * wb, 0), point(b, e0 * wb, 0), PALETTE.white);
            continue;
          }
          // Los cantos del hueco, a rayas de peligro.
          if (missing(c + 1, middle)) paint(glow, e1, 9, e1, 0, RING_LIFT, i % 2 === 0 ? PALETTE.arrow : PALETTE.white);
          if (missing(c - 1, middle)) paint(glow, e0, 0, e0, -9, RING_LIFT, i % 2 === 0 ? PALETTE.arrow : PALETTE.white);
          // Antes del hueco, galones que se abren hacia las paredes: por ahí se pasa.
          const ahead = [1, 2, 3, 4, 5, 6, 7].find((k) => missing(c, middle + (k * WARNING) / 7));
          if (ahead !== undefined && (((i - Math.abs(c + 0.5 - CURVED_COLUMNS / 2) + 0.5) % 4) + 4) % 4 < 2) paint(glow, e0, 0, e1, 0, RING_LIFT, dim(PALETTE.arrow, 1 - ahead * 0.1));
          // Tubo de cristal: solo las costillas son macizas.
          if (clear && i % 8 > 0) {
            strip(crystal, e0, 0, 0, e1, 0, 0, i % 4 < 2 ? CRYSTAL_DARK : CRYSTAL_LIGHT);
            if (c % 3 === 0) paint(glow, e0, 3, e0, -3, 1.4, dim(side, 0.8));
            if (i % 4 === 2) paint(glow, e0, -4, e0, 4, 1.4, PALETTE.white);
            continue;
          }
          // El techo del tubo es una cristalera con costillas.
          if (!clear && closed && !outside && fromTop < 5 && i % 8 > 1) {
            strip(window, e0, 0, 0, e1, 0, 0, PALETTE.white);
            // Filo de luz continuo donde el cristal se une al casco.
            if (fromTop === 4) strip(glow, c < CURVED_COLUMNS / 2 ? e1 : e0, 4, 1.6, c < CURVED_COLUMNS / 2 ? e1 : e0, -4, 1.6, dim(side, 0.7));
            if (fromTop === 4) strip(body, e0, 0, 1, e0, -8, 1, theme.slab);
            continue;
          }
          // Por fuera de un tubo, lucernas: los de dentro ven pasar a los de arriba, y al revés.
          if (main && outside && i % 8 > 3 && fromTop > 3 && fromTop < 9) {
            strip(crystal, e0, 0, 0, e1, 0, 0, i % 4 < 2 ? CRYSTAL_DARK : CRYSTAL_LIGHT);
            if (fromTop === 4) paint(glow, c < CURVED_COLUMNS / 2 ? e0 : e1, 3, c < CURVED_COLUMNS / 2 ? e0 : e1, -3, 1.4, side);
            continue;
          }
          paved(e0, e1, 3, fromTop % 4 === 0 ? BAND_LIGHT : tone);
          // Por dentro del cilindro no pasa nadie: no hace falta cara interior.
          if (!closed || !outside) strip(body, e1, 0, -depth, e0, 0, -depth, theme.slab);
          if (ring) paint(glow, e0, 0, e1, 0, RING_LIFT, i % 16 === 0 ? side : dim(side, 0.45));
          // Balizas longitudinales: marcan el ritmo de la velocidad.
          if (!ring && i % 4 === 2 && fromTop % 3 === 2) paint(glow, e0, -4, e0, 4, 1.4, PALETTE.white);
        }
      } else {
        const repeat = Math.max(1, Math.round(wa / 300));
        for (let c = 1; c < FLAT_CUTS.length; c++) {
          const [e0, i0] = FLAT_CUTS[c - 1], [e1, i1] = FLAT_CUTS[c];
          paved(e0, e1, repeat, tone, i0, i1);
        }
        // Bajo una rampa maciza no hay nada que ver.
        if (from >= rampEnd) {
          strip(body, -1, -WALL_WIDTH - 10, -depth, 1, WALL_WIDTH + 10, -depth, theme.slab);
          // Viga central bajo la losa.
          strip(body, 0, 110, -depth, 0, 70, -depth - 55, dim(theme.slab, 0.7));
          strip(body, 0, -70, -depth - 55, 0, -110, -depth, dim(theme.slab, 0.7));
          strip(body, 0, -70, -depth - 55, 0, 70, -depth - 55, dim(theme.slab, 0.5));
        }
      }
      // Corte de la losa en los dos filos de un hueco. El del otro lado lleva una luz: es donde hay que caer.
      for (const [f, w, facing, brink] of [[a, wa, -1, track.isGap(from - 1)], [b, wb, 1, track.isGap(to + 1) || (main !== undefined && to >= last - LIP)]] as const) {
        if (!brink) continue;
        if (Math.abs(f.bend) > ROUND_BRINK) {
          roundBrink(f, w, facing, depth, theme.slab, body, glow);
          continue;
        }
        const face = (m: MeshBuilder, x: number, y0: number, y1: number, c: number): void => {
          const [p, q, r, s] = [point(f, x, y0), point(f, -x, y0), point(f, -x, y1), point(f, x, y1)].map((corner) => corner.addScaled(f.basis.forward, facing * (m === glow ? 1.5 : 0)));
          if (facing < 0) m.quad(p, q, r, s, c);
          else m.quad(q, p, s, r, c);
        };
        face(body, w + WALL_WIDTH + 10, -depth, 0, theme.slab);
        face(body, 110, -depth - 55, -depth, dim(theme.slab, 0.6));
        if (facing < 0) face(glow, w, -14, -5, PALETTE.white);
      }
      if (i % 8 < 3 && !track.isHole((from + to) / 2, 0)) paint(glow, 0, 5, 0, -5, 1.2, PALETTE.roadDash);
      if (!curved && i % 4 < 2) for (const e of [0.5, -0.5]) paint(glow, e, 4, e, -4, 1.2, LANE_MARK);
      if (isClosedSection(a.bend) && isClosedSection(b.bend)) continue;

      // Los muros de un segundo camino crecen según se levanta: a ras del otro cortarían la calzada por medio.
      const grownA = main ? Math.min(1, liftAbove(main, track, from) / GROWN) : 1, grownB = main ? Math.min(1, liftAbove(main, track, to) / GROWN) : 1;
      for (const [side, color] of [[1, PALETTE.edgeLeft], [-1, PALETTE.edgeRight]] as const) {
        const wall = (m: MeshBuilder, i0: number, h0: number, i1: number, h1: number, c: number): void => {
          const at = (f: TrackFrame, w: number, inset: number, h: number, grown: number): Vec3 => point(f, side * (w + inset), h > 0 ? h * grown : h), wn = halfA(side), wf = halfB(side);
          const p = at(a, wn, i0, h0, grownA), q = at(a, wn, i1, h1, grownA), u = at(b, wf, i1, h1, grownB), v = at(b, wf, i0, h0, grownB);
          // Se invierte el orden en el lado derecho para que la cara mire siempre a la pista.
          if (side > 0) m.quad(p, q, u, v, c);
          else m.quad(q, p, v, u, c);
        };
        const painted = (m: MeshBuilder, i0: number, i1: number, height: number, c: number): void =>
          (side > 0 ? paint(m, 1, i0, 1, i1, height, c) : paint(m, -1, -i1, -1, -i0, height, c));
        // Línea de borde y luz que derrama la barrera sobre el asfalto.
        painted(glow, 0, -7, 1, color);
        painted(body, -7, -EDGE_WIDTH, 0.8, PALETTE.dark);
        // Bordillo, o franja de peligro donde no hay muro: una u otra, que a la misma altura se verían a cuadraditos.
        const open = track.isOpen(from, side), hazard = i % 2 === 0 ? PALETTE.arrow : PALETTE.white;
        painted(glow, -EDGE_WIDTH, -SPILL_START, 1.2, open ? hazard : i % 4 < 2 ? RUMBLE_LIGHT : RUMBLE_DARK);
        const [p0, p1, p2, p3] = corners(side, -side * SPILL_START, 2, side, -side * SPILL_WIDTH, 2, lifts[i], lifts[i + 1]);
        const lit = dim(open ? PALETTE.arrow : color, theme.spill * 0.7);
        if (side > 0) wash.gradient(p0, p1, p2, p3, lit, 0);
        else wash.gradient(p1, p0, p3, p2, 0, lit);
        if (open) {
          // Sin muro, el canto queda a la vista.
          wall(glow, WALL_WIDTH, -2, 0, 0, hazard);
          wall(body, WALL_WIDTH + 10, -depth, WALL_WIDTH, -2, theme.slab);
          continue;
        }
        // Barrera: zócalo, tubo de luz, panel y remate inclinado.
        const joint = i % 4 === 0;
        wall(body, 0, 11, 0, 0, joint ? PALETTE.dark : PALETTE.barrier);
        wall(glow, 0.5, 17, 0.5, 11, i % 8 < 6 ? color : PALETTE.white);
        wall(body, 0, WALL_HEIGHT, 0, 17, joint ? PALETTE.dark : PALETTE.barrier);
        wall(body, WALL_WIDTH, WALL_HEIGHT + 5, 0, WALL_HEIGHT, i % 8 < 4 ? color : PALETTE.barrierTop);
        wall(body, WALL_WIDTH + 10, -depth, WALL_WIDTH, WALL_HEIGHT + 5, joint ? dim(theme.slab, 0.6) : theme.slab);
        wall(glow, WALL_WIDTH + 9, -10, WALL_WIDTH + 8, -4, color);
        // Los muros altos siguen hacia arriba en cristal, con el canto encendido: se ve lo que hay detrás.
        const top = track.wallTop(from), tall = top > TALL && Number.isFinite(top) ? top : 0;
        if (tall > 0) {
          wall(window, 3, tall - TALL_TRIM, 3, WALL_HEIGHT + 4, PALETTE.white);
          wall(body, 9, tall, 2, tall, PALETTE.barrierTop);
          wall(glow, 2, tall, 2, tall - TALL_TRIM, color);
        }
        if (grownA < 1) continue;
        // Balizas sobre la barrera, enfrentadas a los dos lados.
        if (i % 4 === 0) {
          track.sample(from + 9, near);
          const high = tall > 0 ? tall - WALL_HEIGHT : POST_HEIGHT;
          const post = (y0: number, y1: number) => (x: 0 | 1, y: 0 | 1, z: 0 | 1): Vec3 =>
            point(z ? near : a, side * (halfA(side) + 4 + ((side > 0 ? 1 - x : x) ? 7 : 0)), WALL_HEIGHT + (y ? y1 : y0));
          body.box(post(0, high - 16), PALETTE.barrierTop, PALETTE.barrierTop, false);
          glow.box(post(high - 16, high), i % 16 === 0 ? PALETTE.white : color, color, false);
        }
        // Contrafuertes exteriores.
        if (!main && i % 8 === 0) {
          const along = 14;
          track.sample(from + along, near);
          const buttress = (x: number, y: number, z: number): Vec3 =>
            point(z ? near : a, side * (halfA(side) + WALL_WIDTH + (x ? (y ? 14 : 30) : 0)), y ? WALL_HEIGHT + 12 : -SLAB_DEPTH);
          body.box((x, y, z) => buttress(side > 0 ? 1 - x : x, y, z), PALETTE.barrierTop, color);
        }
      }
    }
    for (const [builder, material] of [[road, asphalt], [timber, wood], [body, solid], [wash, spill], [window, glass], [crystal, crystals]] as const) {
      // El cilindro no tiene más cuerpo que sus luces.
      if (builder.isEmpty && (builder !== body || glow.isEmpty)) continue;
      const chunk = new THREE.Mesh(builder.build(builder === body ? { glow } : {}), material);
      chunk.matrixAutoUpdate = false;
      group.add(chunk);
      if (builder === road || (builder === timber && !theme.bone)) surface.push(chunk.geometry);
    }
  }
  return surface;
}

export interface TrackView extends TrackDetail {
  /** Tramos de asfalto, para repasarlos mojados. */
  readonly surface: readonly THREE.BufferGeometry[];
}

/** @param name nombre de la pista, para sus paneles; @param laps vueltas de una carrera, para el de la salida */
export function createTrackView(track: Track, name: string, theme: Theme, landmarks: readonly Landmark[], laps: number): TrackView {
  const course = name.toUpperCase();
  const group = new THREE.Group(), surface = buildRoad(track, theme, group), aside = sideOnly(track);
  if (aside) surface.push(...buildRoad(aside, theme, group, track));
  group.add(createGroundView(track, theme.place !== 'glacier'));
  // En la selva los pórticos son árboles (jungle/bowers.ts).
  if (theme.place !== 'jungle') buildLandmarks(track, theme.eaves ? landmarks.filter(({ kind }) => kind !== 'arch' && kind !== 'billboard') : landmarks, group);
  buildSigns(track, group);
  buildStart(track, course, theme.place === 'arena' ? '30 SHIPS  ·  LAST ONE STANDING' : `START  ·  ${laps} LAPS`, group);
  if (landmarks.some(({ kind }) => kind === 'ring')) group.add(createRingGates(track, landmarks, track.ground));
  else if (theme.coaster) group.add(createTrestle(track, new TrackClearance(track), () => track.ground, FAIR_TRESTLE));
  // En el cañón y en Death Race la sostiene su propia estructura (trestle.ts, killBox.ts).
  else if (theme.place !== 'canyon' && theme.place !== 'arena' && theme.place !== 'jungle' && theme.place !== 'orbit') buildPillars(track, theme, track.ground, group);
  const detail = createTrackDetail(track, course, theme, landmarks);
  const parts = [detail, createLightTunnels(track, theme.tunnel), createLoopFrames(track, landmarks, track.ground, theme.place === 'canyon' ? COASTER_LOOP : NEON_LOOP), createJumpRamps(track), createLeapBands(track), createMinesView(track), ...(aside ? [createJumpRamps(aside), createForkView(track, aside, theme)] : [])];
  for (const part of parts) group.add(part.group);
  return { group, surface, animate: (seconds) => { for (const part of parts) part.animate(seconds); } };
}
