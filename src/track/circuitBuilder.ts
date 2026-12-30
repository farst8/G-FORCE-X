import * as exact from '../math/exact';
import { Vec3, clamp } from '../math/vec3';
import { KMH_PER_UNIT, LEAP_PAD_LENGTH } from '../physics/constants';
import { aimLeap, sightings } from './leapAim';
import type { ControlPoint, GroundKind, JumpZone, LeapPad, OpenSpan, SideShape, TrackSpan, TrackZone, TrackZones } from './track';
import { GROUND_CLEARANCE, Track, createFrame, padSize } from './track';

/** Vértice del trazado en planta, redondeado con un arco de radio `radius`. */
export interface Corner { readonly x: number; readonly z: number; readonly radius: number }

/** Valores a lo largo de la vuelta: [fracción, valor], de 0 a 1. */
export type Profile = ReadonlyArray<readonly [number, number]>;

/** Zona descrita en fracción de vuelta; longitudes y anchos en unidades. */
export interface ZoneSpec { readonly at: number; readonly length: number; readonly lateral: number; readonly halfWidth: number }

/** Asfalto que queda libre entre un turbo que ha crecido y el borde. */
const PAD_MARGIN = 25;

/** Mancha de hielo o de barro. */
export interface GroundSpec extends ZoneSpec { readonly kind: GroundKind }

/** Óvalo perfecto, en semiejes: se sale de la mitad de uno de sus lados largos y se gira a izquierdas. */
export interface Oval { readonly half: number; readonly side: number }

/**
 * Cuadrado de esquinas redondeadas puesto de pie, que se recorre por la cara interior: suelo, pared, techo y la otra pared. Se sale
 * de la recta de abajo. Medidas por fuera, de asfalto a asfalto, y radio de las esquinas.
 */
export interface Box { readonly wide: number; readonly tall: number; readonly round: number }

/** Trazado ya dibujado punto a punto, para lo que no sale de un polígono: cada punto dice también hacia dónde queda arriba. Se sale del primero. */
export interface Drawn { readonly drawn: readonly DrawnPoint[] }
export interface DrawnPoint { readonly x: number; readonly y: number; readonly z: number; readonly up: Vec3 }

/** Looping en medio de una recta: radio en lo más alto y cuánto se aparta la salida hacia la izquierda de la entrada. */
export interface Loop { readonly x: number; readonly z: number; readonly loop: number; readonly shift: number }

/**
 * Rampa de salto. `at` es el filo, en fracción de vuelta; la rampa sube `rise` en las `run` unidades anteriores y
 * después la pista cae `rise + drop` en `fall`. Lo que se baja no se recupera: las alturas deben devolverlo.
 * Con `soft` la bajada arranca a plomo y se va tumbando hasta quedar llana: quien se queda corto cae en una cuesta y no en un escalón.
 * Sin `curve` la rampa se empina hasta el filo; con él, solo en esas primeras unidades, y después sube recta. Con `crest` se vuelve a
 * tumbar en las últimas: quien despega apuntando al cielo planea demasiado y pierde velocidad.
 * Con `hollow` no hay bajada: del filo hasta donde acabaría falta la pista, y hay que pasar volando (fzx_course.h, TRACK_SHAPE_AIR).
 * `aim` dice cuánto más allá del filo conviene caer, para que los rivales lleven allí el morro.
 */
export interface JumpSpec { readonly at: number; readonly run: number; readonly rise: number; readonly fall: number; readonly drop: number; readonly soft?: boolean; readonly curve?: number; readonly crest?: number; readonly hollow?: boolean; readonly aim?: number }

/**
 * Despeñadero: la calzada se dobla hacia abajo con un radio, cae recta con esa inclinación y se vuelve a tender con otro radio. `at` es
 * donde empieza a doblarse. Con las alturas a mano no sale: sus entradas y salidas suaves cierran más la curva cuanto más empinado es.
 */
export interface PlungeSpec {
  readonly at: number;
  readonly drop: number;
  /** Radio de arriba y de abajo, y la inclinación, en radianes. */
  readonly brow: number;
  readonly foot: number;
  readonly angle: number;
}

/**
 * Trozo en el que la carretera gira sobre su propio eje, en medio de una vuelta corriente. `turn` es hasta dónde, en vueltas completas y
 * positivo hacia la izquierda; así se queda `hold` unidades, y se endereza volviendo por donde vino o, con `on`, girando hasta completar
 * la vuelta. Las `length` unidades se reparten para que sea igual de brusco al torcerse que al enderezarse.
 */
export interface TwistSpec { readonly at: number; readonly length: number; readonly turn: number; readonly hold: number; readonly on: boolean }

/**
 * Peralte de una curva que se alarga por la recta. `at` es la mitad de la curva, en fracción de vuelta. Hasta `until` unidades de ahí,
 * hacia delante o, si es negativo, hacia atrás, la calzada sigue tan inclinada como en ese punto; en las `over` siguientes pasa poco a
 * poco a como iría sin esto, que es llana o con el peralte de la curva que toque. Con `bank` se inclina eso, en radianes y positivo si cae
 * hacia la izquierda, aunque la curva sea tan abierta que no lo pida.
 */
export interface LeanSpec { readonly at: number; readonly until: number; readonly over: number; readonly bank?: number }

/**
 * Banda de salto, en fracción de vuelta. `to` dice dónde cae quien la usa de atajo: fracción de vuelta, carril y, si hace falta, a cuántos
 * km/h hay que ir como poco y con cuántos se pasa de largo. Con «find» se busca, por si hay algún tramo al que se llegue volando (leapAim.ts).
 */
export interface LeapSpec { readonly at: number; readonly lateral: number; readonly halfWidth: number; readonly to?: readonly [number, number, number?, number?] | 'find' }

/**
 * Segundo camino: entre `from` y `to`, y con una rampa maciza hasta `solid`. `shape` dice por dónde va su calzada respecto a la de la
 * pista en cada sitio. `lanes` son los carriles por los que se sigue por la pista y por los que se entra en él. Los carriles de sus
 * zonas se miden sobre su propia calzada.
 */
export interface SideSpec {
  readonly from: number;
  readonly to: number;
  readonly solid: number;
  readonly lanes: readonly [number, number];
  shape(at: number): SideShape;
  readonly boostPads: readonly ZoneSpec[];
  readonly pits?: readonly ZoneSpec[];
  readonly open: CircuitSpec['open'];
  /** Donde le falta la calzada: del filo de su rampa a donde vuelve a empezar, y dónde conviene caer. */
  readonly gaps?: ReadonlyArray<readonly [number, number, number]>;
}

export interface CircuitSpec {
  readonly corners: ReadonlyArray<Corner | Loop> | Oval | Box | Drawn;
  /** Posición de la salida dentro de la recta que cierra el trazado, de 0 a 1. En un óvalo o en lo ya dibujado no cuenta. */
  readonly startAt: number;
  readonly heights: Profile;
  readonly halfWidths: Profile;
  /** Curvatura de la sección: positiva hacia dentro de un tubo, negativa por fuera de un cilindro. */
  readonly bends: Profile;
  readonly maxBank: number;
  /** Peralte máximo en cada sitio, en lugar de `maxBank` en toda la vuelta. */
  readonly bankLimits?: Profile;
  /** Peralte a mano, en radianes y positivo hacia la izquierda, en lugar del que saldría de la curvatura. */
  readonly banks?: Profile;
  readonly leans?: readonly LeanSpec[];
  /** Giro de la pista sobre sí misma, en vueltas completas, que se suma al peralte. Al cerrar debe ser entero. */
  readonly roll?: Profile;
  /** Lo mismo a trozos. Dentro de ellos el peralte sigue echando la calzada hacia el centro de la curva, esté como esté. */
  readonly twists?: readonly TwistSpec[];
  readonly jumps?: readonly JumpSpec[];
  /** Lo que se baja por ellos no se recupera: las alturas deben devolverlo. */
  readonly plunges?: readonly PlungeSpec[];
  readonly leaps?: readonly LeapSpec[];
  readonly boostPads: readonly ZoneSpec[];
  /** Los turbos crecen con la calzada como en el original: lo escrito en `boostPads` es lo mínimo que miden. */
  readonly padsToScale?: boolean;
  readonly pits: readonly ZoneSpec[];
  readonly grounds?: readonly GroundSpec[];
  /** Tramos sin muros: [desde, hasta] en fracción de vuelta, y el lado si solo falta uno: 1 el izquierdo, -1 el derecho. */
  readonly open: ReadonlyArray<readonly [number, number, (1 | -1)?]>;
  /** Tramos dentro de un túnel, igual. */
  readonly tunnels?: ReadonlyArray<readonly [number, number]>;
  /** Tubos macizos por fuera, que se pueden pasar por encima. */
  readonly shells?: ReadonlyArray<readonly [number, number]>;
  /** Tubos de cristal de arriba abajo, igual: solo cambia cómo se ven. */
  readonly glass?: ReadonlyArray<readonly [number, number]>;
  /** Trozos de calzada que faltan. */
  readonly holes?: readonly ZoneSpec[];
  /** Minas: fracción de vuelta y carril. */
  readonly mines?: ReadonlyArray<readonly [number, number]>;
  readonly side?: SideSpec;
  /** Velocidad, en km/h, por debajo de la cual la nave resbala por las paredes. */
  readonly cling?: number;
  /** Las fracciones de saltos y zonas se miden en planta, como las alturas. En una pista con muchas cuestas no es lo mismo que por el asfalto. */
  readonly byPlan?: boolean;
  /** Lo que tira la pendiente de las naves, en partes de la gravedad. */
  readonly pull?: number;
  /** Los puntos del trazado van tan juntos como en las rampas: lo piden las horquillas muy cerradas. */
  readonly tight?: boolean;
  /** Hueco entre el punto más bajo y el suelo o el mar, si no es el normal. */
  readonly clearance?: number;
}

const POINT_SPACING = 250;
const TIGHT_POINT_SPACING = 100;
const JUMP_SEARCH = 900;
const JUMP_SEARCH_NEAR = 160;
const BANK_SMOOTHING = 8;
/** Peralte por unidad de curvatura. */
export const BANK_GAIN = 900;

/** Interpola un perfil con entradas y salidas suaves. */
export function profileAt(profile: Profile, f: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [f1, v1] = profile[i];
    if (f <= f1) {
      const [f0, v0] = profile[i - 1];
      return v0 + (v1 - v0) * 0.5 * (1 - exact.cos((Math.PI * (f - f0)) / (f1 - f0)));
    }
  }
  return profile[profile.length - 1][1];
}

/** Punto del trazado: en planta y, dentro de un looping, su altura sobre la entrada y hacia dónde queda arriba. */
interface Outline { readonly x: number; readonly z: number; readonly y: number; readonly up?: Vec3 }

/** Parte del looping en la que la curva se cierra poco a poco, y otro tanto al salir: así no hay golpe en la entrada. */
const LOOP_EASE = 0.3;
const LOOP_STEPS = 900;

type LoopProfile = ReadonlyArray<{ readonly along: number; readonly y: number; readonly turn: number }>;

/** Los últimos loopings medidos: al generar una pista se vuelve a preguntar por los mismos una y otra vez. */
const LOOPS_KEPT = 32;
const loopsMade = new Map<number, LoopProfile>();
/** Perfil de un looping de radio mínimo `radius`: avance, altura e inclinación en cada paso. */
export function loopProfile(radius: number): LoopProfile {
  const made = loopsMade.get(radius) ?? drawLoop(radius);
  if (loopsMade.size >= LOOPS_KEPT && !loopsMade.has(radius)) loopsMade.clear();
  loopsMade.set(radius, made);
  return made;
}

/** Entra y sale en llano, con forma de gota: abajo la curva es más abierta que arriba. */
function drawLoop(radius: number): LoopProfile {
  const total = (Math.PI * 2 * radius) / (1 - LOOP_EASE), step = total / LOOP_STEPS, out = [{ along: 0, y: 0, turn: 0 }];
  let along = 0, y = 0, turn = 0;
  for (let i = 0; i < LOOP_STEPS; i++) {
    const t = (i + 0.5) / LOOP_STEPS, ease = Math.min(1, t / LOOP_EASE, (1 - t) / LOOP_EASE), half = (ease * step) / radius / 2;
    along += exact.cos(turn + half) * step;
    y += exact.sin(turn + half) * step;
    turn += half * 2;
    out.push({ along, y, turn });
  }
  return out;
}

/** Vértice con su arco ya encajado: cómo se llega, cuánto se gira y qué recta queda hasta el siguiente. */
interface Fitted {
  readonly corner: Corner | Loop;
  /** Rumbo de entrada, en planta. */
  readonly ax: number;
  readonly az: number;
  readonly turn: number;
  readonly side: number;
  /** Lo que el arco se come de cada una de sus dos rectas. */
  readonly cut: number;
  /** De este vértice al siguiente, sin descontar los arcos. */
  readonly outLen: number;
  readonly profile: LoopProfile;
}

const isLoop = (c: Corner | Loop): c is Loop => 'loop' in c;

/** Redondea el polígono: falla si los arcos no caben o si un looping no sale en la dirección en la que entra. */
function fitCorners(corners: ReadonlyArray<Corner | Loop>): Fitted[] {
  const n = corners.length;
  /** Por dónde se sale de cada vértice: el mismo punto, salvo en un looping, que avanza y se aparta a un lado. */
  const exitOf = (i: number): { readonly x: number; readonly z: number; readonly profile: LoopProfile } => {
    const c = corners[i], back = (i + n - 1) % n, before = corners[back];
    if (!isLoop(c)) return { x: c.x, z: c.z, profile: [] };
    // Detrás de otro looping que se aparta, el rumbo es el que se trae de su salida, y no el de su entrada.
    const p = isLoop(before) && before.shift !== 0 ? exitOf(back) : before, d = exact.hypot(c.x - p.x, c.z - p.z), hx = (c.x - p.x) / d, hz = (c.z - p.z) / d, profile = loopProfile(c.loop);
    const { along } = profile[profile.length - 1];
    // En planta (x, z), la izquierda de (hx, hz) es (hz, −hx).
    return { x: c.x + hx * along + hz * c.shift, z: c.z + hz * along - hx * c.shift, profile };
  };
  const exits = corners.map((_, i) => exitOf(i));
  const arcs = corners.map((c, i): Fitted => {
    const p = exits[(i + n - 1) % n], q = corners[(i + 1) % n], e = exits[i];
    const inLen = exact.hypot(c.x - p.x, c.z - p.z), outLen = exact.hypot(q.x - e.x, q.z - e.z);
    const ax = (c.x - p.x) / inLen, az = (c.z - p.z) / inLen;
    const bx = (q.x - e.x) / outLen, bz = (q.z - e.z) / outLen;
    const turn = exact.acos(clamp(ax * bx + az * bz, -1, 1));
    if (isLoop(c) && turn > 0.01) throw new Error(`Loop ${i} does not leave in the direction it enters`);
    return { corner: c, ax, az, turn, side: Math.sign(ax * bz - az * bx), cut: isLoop(c) ? 0 : c.radius * exact.tan(turn / 2), outLen, profile: e.profile };
  });
  arcs.forEach((arc, i) => {
    if (arc.cut + arcs[(i + 1) % n].cut > arc.outLen) throw new Error(`The radii do not fit after corner ${i}`);
  });
  return arcs;
}

/** Lo que mide cada vértice por el centro de la pista: su arco, o su looping, y la recta que lo sigue. */
export interface Stretch { readonly arc: number; readonly straight: number }

/** Lo que se recorre dentro de un looping, contando con lo que se aparta de lado. */
function lengthOfLoop(profile: Fitted['profile'], shift: number): number {
  const last = profile.length - 1, aside = (k: number): number => shift * exact.square(k / last) * (3 - (2 * k) / last);
  let length = 0;
  for (let k = 1; k <= last; k++) length += exact.hypot(profile[k].along - profile[k - 1].along, profile[k].y - profile[k - 1].y, aside(k) - aside(k - 1));
  return length;
}

/** Mide un trazado sin construirlo, para poder repartir cosas por él. Falla en lo mismo que `buildCircuit`. */
export function measureCorners(corners: ReadonlyArray<Corner | Loop>): Stretch[] {
  const arcs = fitCorners(corners);
  return arcs.map(({ corner, turn, cut, outLen, profile }, i) => {
    const arc = isLoop(corner) ? lengthOfLoop(profile, corner.shift) : corner.radius * turn;
    return { arc, straight: outLen - cut - arcs[(i + 1) % arcs.length].cut };
  });
}

/** Lo que avanza en línea recta un looping, de la entrada a la salida, y lo que se recorre dentro. */
export function measureLoop(radius: number, shift: number): { readonly advance: number; readonly length: number } {
  const profile = loopProfile(radius);
  return { advance: profile[profile.length - 1].along, length: lengthOfLoop(profile, shift) };
}
export const loopAdvance = (radius: number): number => measureLoop(radius, 0).advance;

/** Recorre el polígono redondeado, con sus loopings, y devuelve puntos muy juntos. */
function roundedOutline(corners: ReadonlyArray<Corner | Loop>): Outline[] {
  const out: Outline[] = [];
  fitCorners(corners).forEach(({ corner: c, ax, az, turn, side, cut, profile }) => {
    if (isLoop(c)) {
      const last = profile.length - 1;
      profile.forEach(({ along, y, turn: angle }, k) => {
        // Se aparta de lado poco a poco, para que la salida quede junto a la entrada y no encima.
        const t = k / last, aside = c.shift * t * t * (3 - 2 * t);
        out.push({ x: c.x + ax * along + az * aside, z: c.z + az * along - ax * aside, y, up: new Vec3(-ax * exact.sin(angle), exact.cos(angle), -az * exact.sin(angle)) });
      });
      return;
    }
    const cx = c.x - ax * cut - az * side * c.radius, cz = c.z - az * cut + ax * side * c.radius;
    const steps = Math.max(1, Math.ceil((turn * c.radius) / 20));
    for (let k = 0; k <= steps; k++) {
      const t = (turn * k) / steps;
      out.push({
        x: cx + (ax * exact.sin(t) + az * side * exact.cos(t)) * c.radius,
        z: cz + (az * exact.sin(t) - ax * side * exact.cos(t)) * c.radius,
        y: 0,
      });
    }
  });
  return out;
}

/** Contorno del óvalo; como en planta (x, z) girar a la izquierda reduce el ángulo, se recorre hacia atrás. */
function ovalOutline({ half, side }: Oval): Outline[] {
  const steps = Math.ceil((half + side) / 6);
  return Array.from({ length: steps }, (_, i): Outline => {
    const a = Math.PI * (0.5 - (2 * i) / steps);
    return { x: half * exact.cos(a), z: side * exact.sin(a), y: 0 };
  });
}

/** Contorno del cuadrado de pie: solo las cuatro esquinas, que las rectas salen de unirlas. La última cierra por el suelo. */
function boxOutline({ wide, tall, round }: Box): Outline[] {
  if (round * 2 > Math.min(wide, tall)) throw new Error('The corners of the box do not fit');
  const steps = Math.ceil((round * Math.PI) / 40), x = wide / 2 - round, out: Outline[] = [];
  [[x, round], [x, tall - round], [-x, tall - round], [-x, round]].forEach(([cx, cy], k) => {
    for (let i = 0; i <= steps; i++) {
      // Inclinación del morro: 0 en el suelo, un cuarto de vuelta en la primera pared, media en el techo.
      const pitch = (k + i / steps) * (Math.PI / 2), sin = exact.sin(pitch), cos = exact.cos(pitch);
      out.push({ x: cx + sin * round, z: 0, y: cy - cos * round, up: new Vec3(-sin, cos, 0) });
    }
  });
  return out;
}

/** Lo que queda de la cuesta en el filo de una rampa con cresta. */
const CREST_SLOPE = 0.2;

/** Altura que añaden las rampas a `d` unidades de la salida: suben cada vez más empinadas y acaban en un escalón. */
function jumpHeight(jumps: readonly JumpSpec[], d: number, total: number): number {
  let height = 0;
  for (const { at, run, rise, fall, drop, soft, curve = run, crest = 0 } of jumps) {
    const from = d - at * total;
    if (from > fall) height -= drop;
    else if (from > 0) height += soft ? (rise + drop) * exact.square(1 - from / fall) - drop : rise - ((rise + drop) * from) / fall;
    else if (from > -run) {
      // Parábola hasta `curve`, recta después y otra parábola en la cresta, con la misma pendiente donde se juntan.
      const climbed = from + run, slope = rise / (run - curve / 2 - (crest * (1 - CREST_SLOPE)) / 2), over = Math.max(0, climbed - (run - crest));
      height += climbed < curve ? (slope * exact.square(climbed)) / (2 * curve) : slope * (climbed - curve / 2 - (over > 0 ? ((1 - CREST_SLOPE) * exact.square(over)) / (2 * crest) : 0));
    }
  }
  return height;
}

/** Lo que mide un despeñadero en planta. */
export const plungeReach = ({ drop, brow, foot, angle }: Omit<PlungeSpec, 'at'>): number => (brow + foot) * exact.sin(angle) + ((drop - (brow + foot) * (1 - exact.cos(angle))) * exact.cos(angle)) / exact.sin(angle);

/** Altura que quitan los despeñaderos a `d` unidades de la salida. */
function plungeDepth(plunges: readonly PlungeSpec[], d: number, total: number): number {
  let depth = 0;
  for (const plunge of plunges) {
    const { at, drop, brow, foot, angle } = plunge, from = d - at * total, reach = plungeReach(plunge), left = reach - from;
    if (from <= 0) continue;
    if (left <= 0) depth += drop;
    else if (from < brow * exact.sin(angle)) depth += brow - Math.sqrt(brow * brow - from * from);
    else if (left < foot * exact.sin(angle)) depth += drop - foot + Math.sqrt(foot * foot - left * left);
    else depth += brow * (1 - exact.cos(angle)) + ((from - brow * exact.sin(angle)) * exact.sin(angle)) / exact.cos(angle);
  }
  return depth;
}

/**
 * Alarga los peraltes que se pida por las rectas. Donde llegan dos a la vez, se pasa poco a poco del uno al otro.
 * @param banks el de cada punto de la vuelta, a la misma distancia uno de otro
 */
function carryOn(banks: readonly number[], leans: readonly LeanSpec[], total: number): readonly number[] {
  if (leans.length === 0) return banks;
  const count = banks.length, held = leans.map(({ at, bank }) => { if (bank !== undefined) return bank; const middle = at * count, k = Math.floor(middle); return banks[k % count] + (banks[(k + 1) % count] - banks[k % count]) * (middle - k); });
  return banks.map((bank, i) => {
    let sum = 0, weight = 0;
    leans.forEach(({ at, until, over }, k) => {
      const turns = i / count - at, ahead = until < 0 ? -turns : turns, beyond = (ahead - Math.floor(ahead)) * total - Math.abs(until), share = beyond <= 0 ? 1 : beyond < over ? 0.5 * (1 + exact.cos((Math.PI * beyond) / over)) : 0;
      sum += held[k] * share;
      weight += share;
    });
    return weight === 0 ? bank : weight < 1 ? sum + bank * (1 - weight) : sum / weight;
  });
}

/** Vueltas que se acaban dando en un trozo retorcido: ninguna si se vuelve atrás. */
const settled = ({ turn, on }: Pick<TwistSpec, 'turn' | 'on'>): number => (on ? Math.sign(turn) * Math.ceil(Math.abs(turn)) : 0);
/** Lo que gira la carretera al torcerse y al enderezarse, en vueltas completas. */
export const sweepsOf = (twist: Pick<TwistSpec, 'turn' | 'on'>): readonly [number, number] => [Math.abs(twist.turn), Math.abs(settled(twist) - twist.turn)];

/** Giro que añaden los trozos retorcidos a `d` unidades de la salida, en vueltas completas. */
export function twistAt(twists: readonly TwistSpec[], d: number, total: number): number {
  let turned = 0;
  for (const twist of twists) {
    const { at, length, turn, hold } = twist, from = d - at * total, end = settled(twist), [there, back] = sweepsOf(twist).map(Math.sqrt), into = ((length - hold) * there) / (there + back);
    if (from <= 0) continue;
    turned += from >= length ? end : from < into ? profileAt([[0, 0], [into, turn]], from) : from <= into + hold ? turn : profileAt([[into + hold, turn], [length, end]], from);
  }
  return turned;
}

/** Loopings de una pista ya trazada: de llano a llano, pasando boca abajo. */
function findLoops(track: Track): TrackSpan[] {
  const f = createFrame(), step = 50, loops: TrackSpan[] = [];
  for (let s = 0, start = 0, over = false; s < track.length; s += step) {
    const { y } = track.sample(s, f).basis.forward, { up } = f.basis;
    if (Math.abs(y) < 0.02 && up.y > 0.95) {
      if (over) loops.push({ start, length: s - start });
      start = s;
      over = false;
    } else if (up.y < -0.9) over = true;
  }
  return loops;
}

/** Aire que queda, como poco, entre el suelo y el borde de una recta inclinada. */
const EDGE_ROOM = 170;
/** Lo que baja el borde de una carretera puesta de canto por debajo del punto más bajo de la pista, que es desde donde se mide el suelo. */
function edgeDip(points: readonly ControlPoint[], rolls: readonly number[]): number {
  const lowest = points.reduce((low, { pos }) => Math.min(low, pos.y), Infinity);
  return points.reduce((most, { pos, halfWidth }, i) => Math.max(most, halfWidth * Math.abs(exact.sin(rolls[i])) - (pos.y - lowest)), 0);
}

/** Sitio exacto del filo de cada rampa: la cresta más marcada cerca de donde se pidió. */
function findJumps(track: Track, jumps: readonly JumpSpec[], place: (at: number) => number): JumpZone[] {
  const f = createFrame();
  // Con varias crestas seguidas no hay que salirse de la que toca.
  const range = jumps.some(({ aim }) => aim) ? JUMP_SEARCH_NEAR : JUMP_SEARCH;
  return jumps.map(({ at, run, fall, aim }) => {
    const asked = place(at);
    let lip = asked, sharpest = 0;
    for (let s = asked - range; s < asked + range; s += 20) {
      const { rise } = track.sample(s, f);
      if (rise < sharpest) { sharpest = rise; lip = s; }
    }
    return { start: lip - run, lip, end: lip + fall, ...(aim ? { aim: lip + aim } : {}) };
  });
}

export function buildCircuit(spec: CircuitSpec, proven = true): Track {
  const drawn = 'drawn' in spec.corners, whole = drawn || 'half' in spec.corners, twisted = drawn || 'wide' in spec.corners;
  const outline = 'drawn' in spec.corners ? spec.corners.drawn : 'half' in spec.corners ? ovalOutline(spec.corners) : 'wide' in spec.corners ? boxOutline(spec.corners) : roundedOutline(spec.corners);
  const m = outline.length;
  const cumulative = [0];
  for (let i = 1; i <= m; i++) {
    const a = outline[i - 1], b = outline[i % m];
    cumulative.push(cumulative[i - 1] + exact.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const total = cumulative[m], jumps = spec.jumps ?? [], plunges = spec.plunges ?? [], twists = spec.twists ?? [];
  // Los escalones piden puntos más juntos que las curvas.
  const spacing = jumps.length || spec.tight ? TIGHT_POINT_SPACING : POINT_SPACING;
  const count = Math.round(total / spacing);
  const origin = whole ? 0 : cumulative[m - 1] + (total - cumulative[m - 1]) * spec.startAt;
  const plan: Outline[] = [];
  for (let i = 0, k = 0, before = 0; i < count; i++) {
    const d = (origin + (i * total) / count) % total;
    // Al pasar por el cierre del contorno se vuelve a empezar.
    if (d < before) k = 0;
    before = d;
    while (cumulative[k + 1] < d) k++;
    const t = (d - cumulative[k]) / (cumulative[k + 1] - cumulative[k]);
    const a = outline[k], b = outline[(k + 1) % m];
    plan.push({
      x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t,
      ...(a.up && b.up ? { up: new Vec3().lerpVectors(a.up, b.up, t).normalize() } : {}),
    });
  }

  // Peralte proporcional a la curvatura.
  const at = (i: number): Outline => plan[(i + count) % count];
  let curvature = plan.map((p, i) => {
    const a = at(i - 1), b = at(i + 1);
    if (a.up || p.up || b.up) return 0;
    const h0 = exact.atan2(p.z - a.z, p.x - a.x), h1 = exact.atan2(b.z - p.z, b.x - p.x);
    // En planta (x, z) girar a la izquierda reduce el ángulo.
    return -exact.atan2(exact.sin(h1 - h0), exact.cos(h1 - h0)) / (total / count);
  });
  // Se suaviza con sus vecinos para que la pista se incline antes de entrar en la curva.
  for (let pass = 0; pass < BANK_SMOOTHING * exact.square(POINT_SPACING / spacing); pass++) {
    curvature = curvature.map((c, i, all) => (all[(i + count - 1) % count] + 2 * c + all[(i + 1) % count]) / 4);
  }
  /** Lo que gira la carretera en cada punto, en radianes. */
  const rolls = twists.length > 0 ? plan.map((_, i) => twistAt(twists, (i / count) * total, total) * Math.PI * 2) : null;
  const banks = carryOn(plan.map((_, i) => {
    const f = i / count, steepest = spec.bankLimits ? profileAt(spec.bankLimits, f) : spec.maxBank;
    return spec.banks ? profileAt(spec.banks, f) : clamp(curvature[i] * BANK_GAIN, -steepest, steepest);
  }), spec.leans ?? [], total);
  const points: ControlPoint[] = plan.map(({ x, z, y, up }, i) => {
    const f = i / count;
    const bend = profileAt(spec.bends, f);
    return {
      pos: new Vec3(x, profileAt(spec.heights, f) + jumpHeight(jumps, f * total, total) - plungeDepth(plunges, f * total, total) + y, z),
      halfWidth: profileAt(spec.halfWidths, f),
      bend,
      // Ni un tubo ni un cilindro necesitan peralte: la nave gira sola alrededor del eje.
      bank: banks[i] * Math.max(0, 1 - Math.abs(bend) / Math.PI) * (rolls ? exact.cos(rolls[i]) : 1)
        + (spec.roll ? profileAt(spec.roll, f) * Math.PI * 2 : 0) + (rolls ? rolls[i] : 0),
      ...(up ? { up } : {}),
    };
  });

  const bare = new Track(points), { length } = bare;
  const along = (at: number): number => (spec.byPlan ? bare.fromPlan(at) : at * length);
  const place = (z: ZoneSpec): TrackZone => ({
    start: along(z.at), length: z.length, lateral: z.lateral, halfWidth: z.halfWidth,
  });
  const placePad = (z: ZoneSpec): TrackZone => {
    const zone = place(z);
    if (!spec.padsToScale) return zone;
    const { halfWidth: road } = bare.sample(zone.start, createFrame()), size = padSize(road);
    const halfWidth = Math.max(z.halfWidth, size.halfWidth), room = Math.max(0, road - PAD_MARGIN - halfWidth);
    return { start: zone.start, length: Math.max(z.length, size.length), lateral: clamp(z.lateral, -room, room), halfWidth };
  };
  const ramps = findJumps(bare, jumps, along);
  const stretch = ([from, to]: readonly [number, number, ...unknown[]]): TrackSpan => ({ start: along(from), length: along(to) - along(from) });
  const openStretch = (o: CircuitSpec['open'][number]): OpenSpan => ({ ...stretch(o), ...(o[2] ? { side: o[2] } : {}) });
  const leaps = (spec.leaps ?? []).map(({ at, lateral, halfWidth, to }): LeapPad => ({
    start: along(at), length: LEAP_PAD_LENGTH, lateral, halfWidth, landing: to && to !== 'find' ? { s: along(to[0]), lateral: to[1], ...(to[2] ? { kmh: to[2] } : {}), ...(to[3] ? { most: to[3] } : {}) } : null,
  }));
  const zones: TrackZones = {
    boostPads: spec.boostPads.map(placePad),
    pits: spec.pits.map(place),
    open: spec.open.map(openStretch),
    tunnels: (spec.tunnels ?? []).map(stretch),
    // En el cuadrado de pie toda la vuelta es un looping, y en lo ya dibujado puede serlo: no hay ninguno que distinguir del resto.
    // Boca abajo se va también en una carretera retorcida: para no confundirse, se buscan en la misma pista sin retorcer.
    loops: spec.roll || twisted ? [] : findLoops(rolls ? new Track(points.map((point, i) => ({ ...point, bank: point.bank - rolls[i] }))) : bare),
    jumps: ramps,
    grounds: (spec.grounds ?? []).map((g) => ({ ...place(g), kind: g.kind })),
    leaps,
    gaps: ramps.filter((_, i) => jumps[i].hollow).map(({ lip, end }) => ({ start: lip, length: end - lip })),
    mines: (spec.mines ?? []).map(([at, lateral]) => ({ s: along(at), lateral })), rails: [],
    ...(spec.holes ? { holes: spec.holes.map(place) } : {}),
    ...(spec.shells ? { shells: spec.shells.map(stretch) } : {}),
    ...(spec.glass ? { glass: spec.glass.map(stretch) } : {}),
    ...(rolls ? { twists: twists.map(({ at, length }) => stretch([at, Math.min(1, at + length / total)])) } : {}),
  };
  const usual = rolls ? (spec.clearance ?? GROUND_CLEARANCE) + edgeDip(points, rolls) : spec.clearance;
  // Una recta ancha y muy inclinada también baja mucho por un lado, y es más larga que cualquier curva.
  const track = new Track(points, zones, spec.leans?.length ? Math.max(usual ?? GROUND_CLEARANCE, edgeDip(points, banks) + EDGE_ROOM) : usual, spec.pull);
  if (spec.cling) track.cling = spec.cling / KMH_PER_UNIT;
  if (spec.side) {
    const { side } = spec, span = stretch([side.from, side.to]), away = ({ start }: TrackSpan): boolean => start < span.start || start >= span.start + span.length;
    track.branch(points, spec.clearance, {
      span, lanes: side.lanes, solid: stretch([side.from, side.solid]), shape: (s) => side.shape(spec.byPlan ? bare.toPlan(s) : s / length),
      // Fuera de él vale lo mismo que por la pista.
      zones: {
        boostPads: [...zones.boostPads.filter(away), ...side.boostPads.map(place)], pits: [...zones.pits.filter(away), ...(side.pits ?? []).map(place)], open: [...zones.open.filter(away), ...side.open.map(openStretch)],
        jumps: [...zones.jumps.filter(({ lip }) => away({ start: lip, length: 0 })), ...(side.gaps ?? []).map(([lip, end, aim]) => ({ start: span.start, lip: along(lip), end: along(end), aim: along(aim) }))], gaps: [...zones.gaps.filter(away), ...(side.gaps ?? []).map(stretch)], grounds: zones.grounds.filter(away), holes: zones.holes?.filter(away), shells: zones.shells?.filter(away), tunnels: zones.tunnels, mines: zones.mines.filter(({ s }) => away({ start: s, length: 0 })),
      },
    });
  }
  // Para saber dónde caen hay que volarlas en la pista ya hecha.
  spec.leaps?.forEach(({ to }, i) => { if (to === 'find') leaps[i] = { ...leaps[i], landing: proven ? aimLeap(track, leaps[i]) : sightings(track, leaps[i])[0]?.landing ?? null }; });
  return track;
}
