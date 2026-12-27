import * as exact from '../math/exact';
import { clamp } from '../math/vec3';
import { CLEARANCE, MORPH, SECTIONS } from '../generator/blueprint';
import { FALL, RUN } from '../generator/layout';
import { PAD, PIT } from '../generator/supplies';
import type { CircuitSpec, Corner, GroundSpec, JumpSpec, LeanSpec, LeapSpec, Loop, Profile, TwistSpec, ZoneSpec } from '../track/circuitBuilder';
import { BANK_GAIN, measureCorners, measureLoop, profileAt } from '../track/circuitBuilder';
import type { Bend, Item, LeanSide, Piece, Sketch, Spot } from './sketch';
import { LEANS, LIMITS, holdOf, isRamp, isRound, smoothLean } from './sketch';

/** Recta que se deja, como poco, antes y después de un looping, y entre dos seguidos. */
const LOOP_MARGIN = 500, LOOP_GAP = 1000;
/** Tangente de medio giro por debajo de la que una esquina no gira, y da igual su radio. */
const STRAIGHT = 1e-6;
const USUAL_HALF = 350;
/** Asfalto que queda entre cada cosa y el borde. */
const EDGES: Readonly<Record<Item['kind'], number>> = { boost: PAD.edge, leap: 10, energy: PIT.edge, ice: 0, mud: 0 };
/** Lo que se adelanta y se retrasa el peralte propio de una curva respecto a su arco. */
const BANK_LEAD = 600;
/** Pista que queda, como poco, entre el final de un salto al vacío y la línea de salida, y parte de la vuelta que puede faltar en uno. */
const LANDING = 300, MOST_VOID = 0.4;
/** Parte de la vuelta que puede ocupar una carretera retorcida. */
const MOST_TWIST = 0.9;
/** Por debajo de este peralte, en radianes, no hay nada que alargar. */
const LEVEL = 0.01;
/** Lo mínimo en que se endereza un peralte alargado, de lo que haría falta para no salir despedido por los bordes. */
export const QUICKEST = 0.4;
/** Parte de una curva de peralte firme en la que se puede enderezar por cada lado, si en la recta no da tiempo. */
const MOST_BITE = 0.35;
/** Lo que mide, como poco, una franja recortada por un salto al vacío. */
const LEAST_STRIP = 300;
/** Dos puntos de un perfil no se ponen más juntos que esto. */
const NEAR = 1;

type Points = Array<[at: number, value: number]>;

/** La vuelta medida: a qué distancia de la salida queda cada sitio, por el centro de la pista y en planta. */
export class Route {
  /** @param apexes distancia a la mitad de cada curva; @param arcs lo que mide cada una */
  constructor(readonly total: number, private readonly apexes: readonly number[], readonly arcs: readonly number[]) {}

  /** De la mitad de una curva a la mitad de la siguiente. */
  sideLength(corner: number): number {
    const gap = this.apexes[(corner + 1) % this.apexes.length] - this.apexes[corner];
    return gap > 0 ? gap : gap + this.total;
  }
  wrap(d: number): number { return ((d % this.total) + this.total) % this.total; }
  distanceOf({ corner, along }: Spot): number { return this.wrap(this.apexes[corner] + along * this.sideLength(corner)); }
  apexOf(corner: number): number { return this.apexes[corner]; }
  spotAt(d: number): Spot {
    const at = this.wrap(d);
    let corner = 0, least = Infinity;
    this.apexes.forEach((apex, i) => {
      const past = this.wrap(at - apex);
      if (past < least) { least = past; corner = i; }
    });
    return { corner, along: Math.min(1, least / this.sideLength(corner)) };
  }
}

/** Un lado de una curva con peralte, y cómo queda si se alarga por él. */
export interface Leaning {
  /** ¿Se alarga? Si no, lo demás es de dónde se partiría. */
  readonly on: boolean;
  /** Lo que se mantiene entero desde el final de su arco, y en cuánto se endereza después. */
  readonly hold: number;
  readonly ease: number;
  /** En cuánto habría que enderezarlo para que nadie salga despedido por un borde. */
  readonly smooth: number;
  /** Lo más que se puede mantener con lo que hay en esa recta; nulo si no da ni para enderezarlo. */
  readonly room: number | null;
  /** Va en la pista, porque se alarga o porque su peralte es firme. */
  readonly carried: boolean;
  /** Parte de su peralte firme que se puede llegar a inclinar. */
  readonly fit: number;
  /** Se endereza tan de golpe que quien vaya rápido puede salir despedido. */
  readonly sharp: boolean;
}

export interface Compiled {
  readonly circuit: CircuitSpec;
  readonly route: Route;
  /** Radio con el que ha quedado cada esquina: si no cabía el pedido, uno menor. */
  readonly radii: readonly number[];
  /** Lo que se ha quedado fuera: loopings que no caben en su recta y tramos redondos encima de otro o de la salida. */
  readonly omitted: readonly Piece[];
  /** Lo pintado en la calzada que no se pone, porque ahí no hay calzada: cae en un salto al vacío. */
  readonly dangling: readonly Item[];
  /** Hasta dónde se alarga de verdad el peralte de cada curva por sus dos rectas: lo que quepa. Nulo si no tiene peralte. */
  readonly leans: ReadonlyArray<Readonly<Record<LeanSide, Leaning | null>>>;
  /** Dónde ha quedado de verdad una pieza, como distancia a la salida: un looping no puede ir en una curva, ni un salto partido por la línea. */
  readonly placeOf: (piece: Piece) => number;
  /** Cómo queda algo pintado en la calzada, y lo que se puede apartar del centro ahí sin salirse. */
  readonly fit: (item: Item) => { readonly lateral: number; readonly half: number; readonly room: number };
  /** Altura y semiancho de la calzada según los puntos que hay puestos, a cierta distancia de la salida: sin contar saltos ni tubos. */
  readonly heightAt: (d: number) => number;
  readonly halfAt: (d: number) => number;
}

/** Mide un trazado de esquinas y loopings, empezando a contar en la línea de salida. */
export function routeOf(corners: ReadonlyArray<Corner | Loop>, startAt: number): { readonly route: Route; /** Entrada de cada looping, por orden. */ readonly loops: readonly number[] } {
  const stretches = measureCorners(corners), last = stretches.length - 1, apexes: number[] = [], arcs: number[] = [], loops: number[] = [];
  let at = stretches[last].straight * (1 - startAt);
  corners.forEach((c, i) => {
    const { arc, straight } = stretches[i];
    if ('loop' in c) loops.push(at);
    else {
      apexes.push(at + arc / 2);
      arcs.push(arc);
    }
    at += arc + (i === last ? straight * startAt : straight);
  });
  return { route: new Route(at, apexes, arcs), loops };
}

type LoopPiece = Extract<Piece, { kind: 'loop' }>;
/** Un lado del trazado: rumbo y largo, y los loopings que lleva, por orden. `needs` es lo que piden ellos y sus rectas. */
interface Side { readonly hx: number; readonly hz: number; readonly long: number; readonly loops: ReadonlyArray<{ readonly piece: LoopPiece; readonly advance: number; readonly length: number }>; readonly advance: number; readonly needs: number }

const sizes = new Map<string, ReturnType<typeof measureLoop>>();
/** Medir un looping cuesta, y mientras se edita se pide el mismo una y otra vez. */
export function sizeOfLoop({ radius, shift }: Pick<LoopPiece, 'radius' | 'shift'>): ReturnType<typeof measureLoop> {
  const key = `${radius}/${shift}`, size = sizes.get(key) ?? measureLoop(radius, shift);
  if (sizes.size > 60) sizes.clear();
  sizes.set(key, size);
  return size;
}

const sum = (list: readonly number[]): number => list.reduce((total, one) => total + one, 0);

/** Rumbos de los lados. En los que llevan loopings, la recta no apunta a la esquina siguiente: su salida queda a un lado. */
function sidesOf({ corners, pieces }: Sketch, omitted: Piece[]): Side[] {
  return corners.map((a, i) => {
    const b = corners[(i + 1) % corners.length], d = Math.max(1, exact.hypot(b.x - a.x, b.z - a.z)), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
    let side: Side = { hx: ux, hz: uz, long: d, loops: [], advance: 0, needs: 0 };
    // Entran mientras quepan, los que ya estaban antes que los nuevos.
    for (const piece of pieces) if (piece.kind === 'loop' && piece.corner === i) {
      const loops = [...side.loops, { piece, ...sizeOfLoop(piece) }].sort((one, two) => one.piece.along - two.piece.along), shift = sum(loops.map((loop) => loop.piece.shift)), long = Math.sqrt(Math.max(0, d * d - shift * shift));
      const advance = sum(loops.map((loop) => loop.advance)), needs = advance + LOOP_MARGIN * 2 + LOOP_GAP * (loops.length - 1);
      // En planta (x, z), la izquierda de (hx, hz) es (hz, −hx).
      if (long < needs) omitted.push(piece);
      else side = { hx: (ux * long - uz * shift) / d, hz: (uz * long + ux * shift) / d, long, loops, advance, needs };
    }
    return side;
  });
}

/** Dos esquinas en el mismo sitio, o una vuelta sobre el mismo camino, no tienen curva que las una: se apartan un poco. */
const TOUCHING = 40, FULL_BACK = -0.99995;
function apart(corners: readonly Bend[]): Bend[] {
  const out = corners.map((corner) => ({ ...corner })), n = out.length;
  for (let pass = 0; pass < 3; pass++) out.forEach((b, i) => {
    const a = out[(i + n - 1) % n], c = out[(i + 1) % n];
    if (exact.hypot(b.x - a.x, b.z - a.z) < TOUCHING) { b.x += TOUCHING * (1 + i % 2); b.z += TOUCHING * 1.5; }
    const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z, u = exact.hypot(ux, uz), v = exact.hypot(vx, vz);
    if (ux * vx + uz * vz > FULL_BACK * u * v) return;
    b.x += (uz / u) * Math.min(u, v) * 0.03;
    b.z -= (ux / u) * Math.min(u, v) * 0.03;
  });
  return out;
}

/** Redondea las esquinas y pone los loopings: el trazado que entiende circuitBuilder.ts, con la salida en el último lado. */
function outline(drawn: Sketch, omitted: Piece[]): { corners: Array<Corner | Loop>; startAt: number; radii: number[]; /** Los loopings, por el orden en el que se pasan. */ loops: LoopPiece[] } {
  const sketch = { ...drawn, corners: apart(drawn.corners) }, { corners, start } = sketch, n = corners.length, sides = sidesOf(sketch, omitted);
  const turns = sides.map(({ hx, hz }, i) => { const from = sides[(i + n - 1) % n]; return exact.acos(clamp(from.hx * hx + from.hz * hz, -1, 1)); });
  const bites = turns.map((turn) => exact.tan(turn / 2)), cuts = corners.map(({ radius }, i) => radius * bites[i]);
  // Cuando dos curvas no caben en su recta se encogen las dos.
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n, { long, needs } = sides[i], room = Math.max(1, (long - needs) * 0.999), asked = cuts[i] + cuts[next];
    if (asked <= room) continue;
    cuts[i] *= room / asked;
    cuts[next] *= room / asked;
  }
  const radii = corners.map(({ radius }, i) => (bites[i] < STRAIGHT ? radius : cuts[i] / bites[i]));
  const half = (i: number): number => (radii[i % n] * turns[i % n]) / 2;
  const out: Array<Corner | Loop> = [], order: LoopPiece[] = [];
  let startAt = 0.5;
  for (let k = 1; k <= n; k++) {
    const i = (start.corner + k) % n, { hx, hz, long, loops, advance } = sides[i], { x, z } = corners[i], straight = long - cuts[i] - cuts[(i + 1) % n] - advance;
    out.push({ x, z, radius: radii[i] });
    const span = half(i) + straight + sum(loops.map((loop) => loop.length)) + half(i + 1), last = loops.length - 1, tightest = LOOP_MARGIN * 2 + LOOP_GAP * last;
    // De cada looping: la recta que tiene detrás desde la curva, lo recorrido hasta entrar en él y su entrada en el plano.
    let ridden = 0, gone = 0, aside = 0, least = LOOP_MARGIN;
    const laid = loops.map(({ piece, advance: ahead, length }, j) => {
      const before = straight < tightest ? (straight * (j + 1)) / (last + 2) : clamp(piece.along * span - half(i) - ridden, least, straight - LOOP_MARGIN - LOOP_GAP * (last - j)), at = cuts[i] + before + gone;
      const one = { piece, before, ridden, length, entry: { x: x + hx * at + hz * aside, z: z + hz * at - hx * aside, loop: piece.radius, shift: piece.shift } };
      ridden += length;
      gone += ahead;
      aside += piece.shift;
      least = before + LOOP_GAP;
      return one;
    });
    if (k < n) {
      out.push(...laid.map(({ entry }) => entry));
      order.push(...laid.map(({ piece }) => piece));
      continue;
    }
    // El lado de la salida es el que cierra: los loopings que van después de la línea son lo primero de la vuelta.
    const past = start.along * span - half(i), behind = laid.filter(({ before, ridden: until, length }) => past >= before + until + length / 2), ahead = laid.slice(behind.length), from = behind[behind.length - 1];
    out.unshift(...ahead.map(({ entry }) => entry));
    order.unshift(...ahead.map(({ piece }) => piece));
    out.push(...behind.map(({ entry }) => entry));
    order.push(...behind.map(({ piece }) => piece));
    startAt = (past - (from ? from.before + from.ridden + from.length : 0)) / Math.max(1, (ahead[0]?.before ?? straight) - (from?.before ?? 0));
  }
  return { corners: out, startAt: clamp(startAt, 0.02, 0.98), radii, loops: order };
}

/** Cierra un perfil: lo que vale en la salida es lo que toca entre el último punto y el primero. @param gained lo que ha crecido al dar la vuelta */
function closed(points: Points, total: number, usual: number, gained = 0): Points {
  const sorted = points.filter(([d]) => d < total - NEAR).sort((a, b) => a[0] - b[0]).filter(([d], i, all) => i === 0 || d > all[i - 1][0] + NEAR);
  if (sorted.length === 0) return [[0, usual], [total, usual + gained]];
  const [first] = sorted, last = sorted[sorted.length - 1];
  const start = first[0] <= NEAR ? first[1] : profileAt([[last[0] - total, last[1] - gained], [first[0], first[1]]], 0);
  return [[0, start], ...sorted.filter(([d]) => d > NEAR), [total, start + gained]];
}

/** Trozos que dan la vuelta por la salida, partidos en dos. */
function split(from: number, length: number, total: number): Array<[number, number]> {
  return from + length <= total ? [[from, from + length]] : [[from, total], [0, from + length - total]];
}

/** Lo que queda de un trozo al quitarle los vacíos. */
function unbroken(span: [number, number], voids: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  return voids.reduce<Array<[number, number]>>((rest, [start, end]) => rest.flatMap(([from, to]): Array<[number, number]> => (to <= start || from >= end ? [[from, to]] : [[from, start], [end, to]])).filter(([from, to]) => to - from > LEAST_STRIP), [span]);
}

/** El circuito empieza por la esquina que va detrás de la salida: aquí se vuelven a contar por el orden en el que se editan. */
function inOwnOrder(route: Route, { corners, start }: Sketch): Route {
  const from = corners.map((_, i) => (i - start.corner - 1 + corners.length * 2) % corners.length);
  return new Route(route.total, from.map((k) => route.apexOf(k)), from.map((k) => route.arcs[k]));
}

/** Convierte lo que se edita en un circuito. Siempre sale algo que dibujar: lo que no cabe se encoge o se deja fuera. */
export function compile(sketch: Sketch): Compiled {
  const omitted: Piece[] = [], { corners, startAt, radii, loops } = outline(sketch, omitted), measured = routeOf(corners, startAt), route = inOwnOrder(measured.route, sketch), { total } = route, { pieces, items, place, bank } = sketch;
  const at = (d: number): number => clamp(d / total, 0, 1), profile = (points: Points): Profile => points.map(([d, v]) => [at(d), v] as const);

  const entries = new Map(loops.map((piece, i) => [piece, measured.loops[i]]));
  /** Lo que mide un hueco: en una vuelta muy corta, menos de lo que se pide. */
  const voidOf = ({ length }: Extract<Piece, { kind: 'gap' }>): number => Math.min(length, Math.max(LIMITS.gap[0], total * MOST_VOID));
  const twistOf = ({ length }: Extract<Piece, { kind: 'twist' }>): number => Math.min(length, total * MOST_TWIST);
  const placeOf = (piece: Piece): number => {
    const d = route.distanceOf(piece);
    // Una rampa partida por la línea de salida acabaría en un escalón: va entera, a un lado o al otro.
    if (isRamp(piece)) { const beyond = piece.kind === 'gap' ? voidOf(piece) + LANDING : FALL; return total > RUN + beyond ? clamp(d, RUN, total - beyond) : d; }
    // Lo mismo una carretera retorcida, que además tiene que acabar derecha.
    if (piece.kind === 'twist') return clamp(d, 0, total - twistOf(piece));
    return (piece.kind === 'loop' ? entries.get(piece) : undefined) ?? d;
  };
  const jumps = pieces.flatMap((piece) => (isRamp(piece) ? [{ lip: placeOf(piece), rise: piece.rise, drop: piece.drop, hollow: piece.kind === 'gap', fall: piece.kind === 'gap' ? voidOf(piece) : FALL }] : [])).sort((a, b) => a.lip - b.lip);
  // Las alturas de circuitBuilder.ts no cuentan lo que se baja en cada salto: hay que devolvérselo.
  const lost = (d: number): number => jumps.reduce((sum, { lip, drop }) => sum + (lip < d ? drop : 0), 0), dropped = lost(Infinity);
  const heights = closed(sketch.heights.map((rise) => { const d = route.distanceOf(rise); return [d, rise.y + lost(d)]; }), total, 0, dropped);

  const open = closed(sketch.widths.map((breadth) => [route.distanceOf(breadth), breadth.half]), total, USUAL_HALF), bends: Points = [[0, 0]];
  let widths = open;
  const rounds = pieces.filter(isRound).map((piece) => ({ piece, from: route.distanceOf(piece) })).sort((a, b) => a.from - b.from);
  for (const { piece, from } of rounds) {
    const { kind, length, half } = piece, to = Math.min(from + length, total - NEAR * 2), [end] = bends[bends.length - 1], ease = Math.min(MORPH, (to - from) * 0.45);
    // Ni encima de otra ni en la línea de salida.
    if (from < end + NEAR || to - from < MORPH) {
      omitted.push(piece);
      continue;
    }
    bends.push([from, 0], [from + ease, SECTIONS[kind].bend], [to - ease, SECTIONS[kind].bend], [to, 0]);
    widths = [...widths.filter(([d]) => d < from - NEAR), [from, profileAt(open, from)], [from + ease, half], [to - ease, half], [to, profileAt(open, to)], ...widths.filter(([d]) => d > to + NEAR)];
  }
  bends.push([total, 0]);

  const twists: TwistSpec[] = [];
  for (const { piece, from } of pieces.flatMap((piece) => (piece.kind === 'twist' ? [{ piece, from: placeOf(piece) }] : [])).sort((a, b) => a.from - b.from)) {
    const length = twistOf(piece), last = twists[twists.length - 1];
    if (last && from < last.at * total + last.length + NEAR) omitted.push(piece);
    else twists.push({ at: at(from), length, turn: piece.turn / 360, hold: Math.min(holdOf(piece), length * MOST_TWIST), on: piece.on });
  }

  const halfAt = (d: number): number => profileAt(widths, d);
  const fit = (item: Item): { lateral: number; half: number; room: number } => {
    const wide = halfAt(route.wrap(route.distanceOf(item) + item.length / 2)) - EDGES[item.kind], half = Math.min(item.half, Math.max(LIMITS.spot[0], wide)), room = Math.max(0, wide - half);
    return { lateral: clamp(item.lateral, -room, room), half, room };
  };
  const voids = jumps.filter(({ hollow }) => hollow).flatMap(({ lip, fall }) => [[lip, lip + fall], [lip + total, lip + fall + total]] as const);
  /** Qué trozo de algo pintado tiene calzada debajo: de una franja que da a un vacío, la parte más larga; de lo que va de una pieza, todo o nada. */
  const ground = (item: Item): readonly [from: number, length: number] | null => {
    let from = route.distanceOf(item), to = from + item.length, whole = true;
    for (const [start, end] of voids) {
      if (to <= start || from >= end) continue;
      if (item.kind === 'boost' || item.kind === 'leap') return null;
      if (start - from >= to - end) to = start;
      else from = end;
      if (to - from < LEAST_STRIP) return null;
      whole = false;
    }
    // Lo que no se recorta va tal cual: sumar y restar cambiaría su último decimal, y con él la pista.
    return [from, whole ? item.length : to - from];
  };
  const dangling = voids.length > 0 ? items.filter((item) => ground(item) === null) : [];
  const zone = (item: Item): ZoneSpec => { const { lateral, half } = fit(item), [from, length] = ground(item) ?? [route.distanceOf(item), item.length]; return { at: at(route.wrap(from)), length, lateral, halfWidth: half }; };
  const only = (kind: Item['kind']): Item[] => items.filter((item) => item.kind === kind && !dangling.includes(item)), byPlace = (a: ZoneSpec, b: ZoneSpec): number => a.at - b.at;
  const spans = (kind: 'open' | 'tunnel'): Array<[number, number]> =>
    pieces.flatMap((piece) => (piece.kind === kind ? split(route.distanceOf(piece), Math.min(piece.length, total * 0.9), total) : [])).flatMap((span) => (kind === 'tunnel' ? unbroken(span, voids) : [span])).map(([from, to]): [number, number] => [at(from), at(to)]).sort((a, b) => a[0] - b[0]);
  const leans = leansOf(sketch, route, radii, halfAt, loops.map((piece) => [entries.get(piece)!, sizeOfLoop(piece).length] as const));
  const carried = leans.flatMap((sides, i) => LEANS.flatMap((side): LeanSpec[] => { const lean = sides[side], until = route.arcs[i] / 2 + (lean?.hold ?? 0); return lean?.carried ? [{ at: at(route.apexOf(i)), until: side === 'before' ? -until : until, over: lean.ease, ...(sketch.corners[i].firm ? { bank: bankOf(sketch, radii, i) * wayOf(sketch.corners, i) * Math.min(sides.before?.fit ?? 1, sides.after?.fit ?? 1) } : {}) }] : []; }));
  const own = sketch.corners.some((corner) => corner.bank !== null), leaps = only('leap').map((item): LeapSpec => { const { at: from, lateral, halfWidth } = zone(item); return { at: from, lateral, halfWidth, to: 'find' }; }).sort((a, b) => a.at - b.at);
  return {
    circuit: {
      corners, startAt, heights: profile(heights), halfWidths: profile(widths), bends: profile(bends), maxBank: bank, ...(own ? { bankLimits: profile(banksOf(sketch, route)) } : {}), ...(carried.length > 0 ? { leans: carried } : {}), byPlan: true, tight: true,
      jumps: jumps.map(({ lip, rise, drop, fall, hollow }): JumpSpec => ({ at: at(lip), run: RUN, rise, fall, drop, ...(hollow ? { hollow } : {}) })),
      boostPads: only('boost').map(zone).sort(byPlace), pits: only('energy').map(zone).sort(byPlace),
      grounds: (['ice', 'mud'] as const).flatMap((kind) => only(kind).map((item): GroundSpec => ({ ...zone(item), kind }))).sort(byPlace),
      open: spans('open'), tunnels: spans('tunnel'), clearance: CLEARANCE[place], ...(leaps.length > 0 ? { leaps } : {}), ...(twists.length > 0 ? { twists } : {}),
    },
    route, radii, leans, omitted, dangling, placeOf, fit, heightAt: (d) => profileAt(heights, route.wrap(d)) - lost(route.wrap(d)), halfAt: (d) => profileAt(open, route.wrap(d)),
  };
}

/** Peralte al que llega una curva: el que se le deja o, si es muy abierta y no se ha dicho que sea firme, el que pide su radio. */
const bankOf = ({ corners, bank }: Sketch, radii: readonly number[], corner: number): number => { const { bank: own, firm } = corners[corner]; return firm && own !== null ? own : Math.min(own ?? bank, BANK_GAIN / radii[corner]); };

/** Hacia dónde se gira en una esquina: 1 a la izquierda, -1 a la derecha. */
function wayOf(corners: readonly Bend[], k: number): number {
  const n = corners.length, a = corners[(k + n - 1) % n], b = corners[k], c = corners[(k + 1) % n];
  return -Math.sign((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
}

/**
 * Hace sitio a los peraltes alargados. Entre dos curvas, los de los dos lados se reparten la recta, y queda lo justo para pasar de uno a
 * otro. Un looping se corre derecho: el de delante acaba antes de él, y el de detrás empieza después. Una curva de peralte firme lo lleva
 * también si no se alarga: si en la recta no da tiempo a enderezarlo, se empieza ya dentro de ella. @param loops dónde entra cada uno, y lo que mide
 */
function leansOf(sketch: Sketch, route: Route, radii: readonly number[], halfAt: (d: number) => number, loops: ReadonlyArray<readonly [number, number]>): Compiled['leans'] {
  const { corners } = sketch, { arcs } = route, [shortest] = LIMITS.ease, out = corners.map((): Record<LeanSide, Leaning | null> => ({ before: null, after: null }));
  // Una esquina que no gira no parte la recta, ni tiene peralte que alargar.
  const turning = corners.map((_, i) => i).filter((i) => arcs[i] > NEAR);
  turning.forEach((i, k) => {
    const j = turning[(k + 1) % turning.length], end = route.apexOf(i) + arcs[i] / 2, gap = route.wrap(route.apexOf(j) - route.apexOf(i)), straight = Math.max(0, (gap > 0 ? gap : route.total) - (arcs[i] + arcs[j]) / 2);
    const inside = loops.map(([entry, length]) => { const start = route.wrap(entry - end); return [start, start + length] as const; }).filter(([start]) => start < straight);
    const sides = ([[i, 'after'], [j, 'before']] as const).map(([corner, side]) => {
      const bank = bankOf(sketch, radii, corner), { firm, [side]: own } = corners[corner], smooth = Math.max(shortest, smoothLean(bank, halfAt(route.apexOf(corner))));
      return { corner, side, own, bank, smooth, asked: bank < LEVEL ? undefined : own ?? (firm ? { hold: 0, ease: null } : undefined), least: Math.max(shortest, smooth * QUICKEST), bite: firm ? arcs[corner] * MOST_BITE : 0 };
    });
    // Entre dos que caen hacia el mismo lado no hay que enderezar nada: basta con pasar de un peralte al otro.
    const alike = wayOf(corners, i) === wayOf(corners, j), leasts = alike ? Math.min(shortest * 2, straight) : sum(sides.map(({ least }) => least)), both = inside.length === 0 && sides.every(({ asked }) => asked);
    const share = both ? Math.min(1, Math.max(0, straight - leasts) / Math.max(1, sum(sides.map(({ asked }) => asked!.hold)))) : 1;
    /** Lo que falta de recta, repartido entre las curvas que se dejen morder. */
    const lack = Math.max(0, leasts - straight), bites = Math.max(1, sum(sides.map(({ bite }) => bite)));
    const holdOf = both ? sides.map(({ asked, bite }) => (lack > 0 ? (-Math.min(lack, bites) * bite) / bites : asked!.hold * share)) : null;
    sides.forEach(({ corner, side, own, asked, bank, smooth, least, bite }, one) => {
      if (bank < LEVEL) return;
      const other = sides[1 - one], met = inside.length === 0 && other.asked !== undefined;
      // Hasta dónde puede llegar llano otra vez: al looping, al peralte de la otra curva si también se alarga o, si no, a la mitad de esa curva, y se pasa al suyo dentro de ella.
      const reach = inside.length > 0 ? (one === 0 ? Math.min(...inside.map(([start]) => start)) : straight - Math.max(...inside.map(([, stop]) => stop))) : holdOf ? straight - holdOf[1 - one] : straight + arcs[other.corner] / 2;
      // Con la otra ya alargada, el sitio que ella ocupa no se le quita, aunque esta aún no lo esté.
      const missing = met ? lack : Math.max(0, least - reach), room = Math.max(0, met ? straight - other.asked!.hold * share - leasts : Math.min(straight, reach - least));
      const hold = holdOf?.[one] ?? (missing > 0 ? -Math.min(missing, bite) : Math.min(asked?.hold ?? 0, room));
      // Lo que tarda en enderezarse va con la raíz del peralte: si ni mordiendo la curva da tiempo, se inclina solo hasta donde lo dé.
      const time = corners[corner].firm ? Math.min(1, met ? (straight + bites) / leasts : (Math.max(0, reach) + bite) / least) : 1, ease = Math.max(shortest, Math.min(Math.max(least, asked?.ease ?? smooth) * time, reach - hold));
      out[corner][side] = { on: own !== undefined && missing === 0, carried: asked !== undefined && (missing === 0 || corners[corner].firm === true), fit: time * time, hold, ease, smooth, room: missing > 0 ? null : room, sharp: ease < smooth * time - 20 && !(both && alike && hold + ease > reach - 1) };
    });
  });
  return out;
}

/** Peralte máximo en cada sitio: el de cada curva, de un poco antes a un poco después de su arco. */
function banksOf({ corners, bank }: Sketch, route: Route): Points {
  const points: Points = [];
  corners.forEach((corner, i) => {
    const apex = route.apexOf(i), reach = (side: number): number => Math.min(route.arcs[i] / 2 + BANK_LEAD, route.sideLength(side) * 0.45), value = corner.bank ?? bank;
    points.push([route.wrap(apex - reach((i + corners.length - 1) % corners.length)), value], [route.wrap(apex + reach(i)), value]);
  });
  return closed(points, route.total, bank);
}
