import { Vec3, clamp } from '../math/vec3';
import type { Verdict } from '../generator/inspector';
import { driving } from '../generator/inspector';
import type { Traits } from '../generator/traits';
import { seededRandom } from '../math/random';
import { gapSpeed } from '../track/gapFlight';
import type { LeapPad, Track, TrackSpan } from '../track/track';
import { createFrame } from '../track/track';
import { buildCircuit } from '../track/circuitBuilder';
import type { Warning } from './checker';
import { lookOver, warningOf } from './checker';
import type { Compiled } from './compile';
import { compile } from './compile';
import { GRID, addChicane, addCorner, addPiece, easeLean, extentOf, findShortcut, gapNear, holdLean, newItem, removeCorner, tidy, turnRamp } from './edit';
import { pitsOf, relayPads, relayPits } from './relay';
import type { ItemKind, LeanSide, PieceKind, Sketch, Spot } from './sketch';
import { LEANS, LIMITS, isRamp } from './sketch';

/** Lo que se puede coger y mover, por clases. */
export type Layer = 'corners' | 'heights' | 'widths' | 'pieces' | 'items';

/** Un punto de la calzada, para dibujarla y para saber dónde se señala. */
export interface Mark {
  /** Distancia a la salida: en planta, como la cuenta Route, y sobre la pista. */
  readonly d: number;
  readonly s: number;
  readonly pos: Vec3;
  readonly left: Vec3;
  /** Hacia dónde se corre, en planta. */
  readonly ahead: { readonly x: number; readonly z: number };
  readonly halfWidth: number;
  readonly bend: number;
  /** Lo que se inclina la calzada, en radianes: positivo si cae hacia la izquierda. */
  readonly tilt: number;
}
/** Por dónde se coge el peralte alargado de una curva: donde deja de estar entero y donde la calzada vuelve a ir como iría. */
export interface LeanGrip { readonly side: LeanSide; readonly part: 'hold' | 'ease'; readonly d: number }
const MARKS = 640;
/** Al meter en la curva el final de su peralte más que esto, deja de alargarse. */
const LET_GO = 150;
/** Con la calzada menos inclinada que esto, en radianes, una cuesta no gira. */
const LEANING = 0.06;
/** Una cuesta en una calzada inclinada gira si lo hace con un radio menor que este, y se mide en este trozo. */
const WIDEST = 12000, GRADE = 300;
/** Con la calzada más de canto que esto, visto desde arriba no se distingue un carril de otro. */
const EDGEWAYS = 0.12;
/** Lo que se aparta del centro de la calzada quien se mueve así en el plano, hacia la izquierda de quien corre; nulo si está de canto y no se sabe. */
export function asideOf({ left }: Pick<Mark, 'left'>, dx: number, dz: number): number | null {
  const flat = left.x * left.x + left.z * left.z;
  return flat < EDGEWAYS ? null : (dx * left.x + dz * left.z) / flat;
}

/** Lo que se avanza antes de buscar el siguiente atajo. */
const STRIDE = 600;
/** A qué distancia de lo que hay cogido se pone lo siguiente, si no se dice dónde. */
const BESIDE = 600;
/** Parte del ancho en la que algo soltado en la calzada cuenta como puesto en medio. */
const MIDDLE = 0.25;

/** Pasos que se pueden deshacer. */
const MEMORY = 120;
/** Dos cambios seguidos de lo mismo, con menos de estos ms entre ellos, se deshacen de una vez. */
const SAME_MOVE = 900;
/** Calma que se espera, en ms, para mandar a los pilotos de pruebas. */
const REST = 450;
/** A quien se cae en un vacío se le pierde de vista a menos de esto de su filo, o al doble por el otro lado. */
const PIT_EDGE = 600;
/** Hasta dónde llega quien sale despedido de una banda de salto, y la inclinación de la calzada, en radianes, con la que pasa. */
const THROW = 4000, ASKEW = 0.2;
/** Lo que se les deja correr en cada fotograma, en ms: dan la vuelta poco a poco, sin que se note. */
const PILOT_TIME = 5;

/**
 * La mesa del editor: la pista que se está haciendo, lo que hay cogido, lo que se ha ido cambiando y lo que se ve mal. No dibuja nada ni
 * sabe de botones: eso es de hud/editorScreen.ts.
 */
export class Workbench {
  sketch: Sketch;
  compiled!: Compiled;
  track!: Track;
  marks: readonly Mark[] = [];
  warnings: readonly Warning[] = [];
  /** Media de una vuelta bien dada, en km/h; nulo si no se ha probado todavía o si los pilotos no llegan. */
  kmh: number | null = null;
  /** Cambios que se han hecho desde que se abrió: para saber si hay algo sin guardar, aunque no se haya rehecho aún la pista. */
  changes = 0;
  layer: Layer = 'corners';
  /** Lo que hay cogido de cada clase, por su sitio en la lista; -1 si no hay nada. */
  private readonly held: Record<Layer, number> = { corners: 0, heights: 0, widths: 0, pieces: 0, items: 0 };
  /** Por dónde se está trabajando, como distancia a la salida. */
  private at = 0;
  private past: string[] = [];
  private future: string[] = [];
  private lastMove = { label: '', time: -Infinity };
  /** Lo que tardó en rehacerse la última vez, y cuándo fue. */
  private built = { cost: 0, time: -Infinity };
  private stale = false;
  private tested = false;
  /** Los atajos de las bandas están puestos a ojo: probarlos en vuelo cuesta más que rehacer la pista, y mientras se mueve algo no hace falta. */
  private rough = false;
  /** Los pilotos de pruebas, si están dando la vuelta. */
  private pilots: Generator<undefined, Verdict> | null = null;
  /** Desde qué velocidad se pasa cada vacío de la pista hecha, en km/h; nulo si no se pasa. Se prueba en vuelo, cuando se deja quieta. */
  private speeds = new Map<TrackSpan, number | null>();
  /** La última pista que se pudo construir, por si un cambio da una que no se puede. */
  private sound = '';

  constructor(sketch: Sketch) {
    this.sketch = structuredClone(sketch);
    this.rebuild();
    this.hold('corners', this.order('corners')[0]);
  }

  // Lo que hay cogido.

  /** Todo lo de una clase. */
  list(layer: Layer): readonly Spot[] { return layer === 'corners' ? this.sketch.corners.map((_, corner) => ({ corner, along: 0 })) : this.sketch[layer]; }
  placeOf(layer: Layer, index: number): number { const { compiled, sketch } = this; return layer === 'pieces' ? compiled.placeOf(sketch.pieces[index]) : compiled.route.distanceOf(this.list(layer)[index]); }
  /** Por el orden en el que se pasa por ellos. */
  order(layer: Layer): readonly number[] {
    const places = this.list(layer).map((_, i) => this.placeOf(layer, i));
    return places.map((_, i) => i).sort((a, b) => places[a] - places[b] || a - b);
  }
  get index(): number { return Math.min(this.held[this.layer], this.list(this.layer).length - 1); }
  /** Punto de la pista en el que está lo que hay cogido. */
  get place(): number { return this.index >= 0 ? this.placeOf(this.layer, this.index) : this.at; }

  hold(layer: Layer, index: number): void {
    this.layer = layer;
    this.held[layer] = index;
    this.at = this.place;
  }
  /** Coge lo más cercano de una clase al sitio en el que se estaba. */
  turnTo(layer: Layer, near = this.at): void {
    const { route } = this.compiled;
    let best = -1, least = Infinity;
    this.list(layer).forEach((_, i) => {
      const gap = route.wrap(this.placeOf(layer, i) - near), away = Math.min(gap, route.total - gap);
      if (away < least) { best = i; least = away; }
    });
    this.layer = layer;
    this.held[layer] = best;
    this.at = near;
  }
  /** Coge lo siguiente, o lo anterior. */
  step(direction: number): void {
    const order = this.order(this.layer);
    if (this.index < 0) this.turnTo(this.layer);
    else if (order.length > 0) this.hold(this.layer, order[(order.indexOf(this.index) + direction + order.length) % order.length]);
  }

  // Cambios.

  /** Hace un cambio que luego se puede deshacer. @param label lo que se cambia: los seguidos con el mismo se cuentan como uno; vacío si va siempre por su cuenta */
  edit(label: string, change: (sketch: Sketch) => void, now = performance.now()): void {
    const before = JSON.stringify(this.sketch);
    change(this.sketch);
    tidy(this.sketch);
    if (JSON.stringify(this.sketch) === before) return;
    if (label === '' || label !== this.lastMove.label || now - this.lastMove.time > SAME_MOVE) this.past = [...this.past, before].slice(-MEMORY);
    this.lastMove = { label, time: now };
    this.future = [];
    this.touch();
  }
  /** Se ha soltado lo que se movía: lo próximo se deshace aparte. */
  settle(): void { this.lastMove = { label: '', time: -Infinity }; }

  get undoable(): number { return this.past.length; }
  get redoable(): number { return this.future.length; }
  undo(): boolean { return this.travel(this.past, this.future); }
  redo(): boolean { return this.travel(this.future, this.past); }
  private travel(from: string[], to: string[]): boolean {
    const saved = from.pop();
    if (saved === undefined) return false;
    const { layer } = this, before = this.sketch[layer].map((one) => JSON.stringify(one));
    to.push(JSON.stringify(this.sketch));
    this.sketch = JSON.parse(saved) as Sketch;
    this.settle();
    this.rebuild();
    // Lo que ha vuelto queda cogido; si se ha ido lo que lo estaba, lo que haya más cerca.
    const now = this.sketch[layer];
    if (now.length > before.length) this.hold(layer, Math.max(0, now.findIndex((one, i) => JSON.stringify(one) !== before[i])));
    else if (now.length < before.length) this.turnTo(layer);
    return true;
  }

  /**
   * Añade algo de la clase con la que se está, y lo coge.
   * @param d dónde, y entonces va ahí o en el sitio más cercano en el que pueda ir; sin decirlo, de `from` en adelante, que es lo que hay cogido
   * @param lateral a qué lado de la calzada; sin decirlo, donde suele ir
   * @returns falso si no cabe: entonces no cambia nada
   */
  add(kind: PieceKind | ItemKind | null = null, d?: number, lateral?: number, from = this.place): boolean {
    const { layer, compiled, track } = this, { route } = compiled, held = this.held[layer], after = layer === 'pieces' || layer === 'items' ? from + BESIDE : from;
    if (this.list(layer).length >= (layer === 'corners' ? LIMITS.corners : layer === 'pieces' || layer === 'items' ? LIMITS.things : LIMITS.points)[1]) return false;
    // El cambio de sitio de lo que ya había va dentro del mismo paso, para deshacerlo todo junto.
    this.edit('', (sketch) => {
      if (layer === 'corners') {
        const at = d ?? this.middleOf(this.index), { pos } = track.sample(track.fromPlan(route.wrap(at) / route.total), createFrame());
        this.held.corners = addCorner(sketch, route.spotAt(at), pos);
      } else if (layer === 'pieces') this.held.pieces = addPiece(sketch, compiled, track, kind as PieceKind, { d: d ?? after, exact: d !== undefined });
      else if (layer === 'items') {
        const item = newItem(kind as ItemKind, route.spotAt(d ?? after));
        if (lateral !== undefined) item.lateral = lateral;
        if (kind === 'leap') {
          // Donde sirva de atajo, si lo hay cerca; si se ha dicho dónde, ahí mismo, y en el lado que sirva si no se ha elegido uno.
          const cut = findShortcut(compiled, track, d ?? after, d === undefined ? undefined : 0, lateral !== undefined && Math.abs(lateral) > compiled.halfAt(d ?? after) * MIDDLE ? [Math.sign(lateral)] : undefined);
          if (cut) Object.assign(item, route.spotAt(cut.d), { lateral: cut.lateral, half: cut.half });
        }
        this.held.items = sketch.items.push(item) - 1;
      }
      else {
        // Entre este punto y el siguiente, sin que se note hasta que se mueva.
        const order = this.order(layer), next = order[(order.indexOf(this.index) + 1) % order.length], gap = order.length > 1 ? route.wrap(this.placeOf(layer, next) - from) : route.total;
        const at = d ?? from + Math.min(gap / 2, 3000), spot = route.spotAt(at);
        this.held[layer] = layer === 'heights' ? sketch.heights.push({ ...spot, y: compiled.heightAt(at) }) - 1 : sketch.widths.push({ ...spot, half: compiled.halfAt(at) }) - 1;
      }
    });
    if (this.held[layer] < 0) {
      this.held[layer] = held;
      return false;
    }
    this.at = this.place;
    return true;
  }
  /** A mitad de la recta que sale de una esquina o, si hay loopings en ella, a mitad de camino hasta él: ahí otra esquina no cambia nada de lo que hay. */
  private middleOf(corner: number): number {
    const { route, omitted, placeOf } = this.compiled, { pieces, corners } = this.sketch, long = route.sideLength(corner), from = route.arcs[corner] / 2, loops = pieces.filter((piece) => piece.kind === 'loop' && piece.corner === corner && !omitted.includes(piece));
    const to = Math.min(long - route.arcs[(corner + 1) % corners.length] / 2, ...loops.map((loop) => route.wrap(placeOf(loop) - route.apexOf(corner))));
    return route.apexOf(corner) + (from + to) / 2;
  }
  /** Lleva la banda de salto que hay cogida al siguiente sitio de la vuelta desde el que se ataja, o al anterior. @returns si lo hay */
  aim(direction = 1): boolean {
    this.fresh();
    const { compiled, track, index } = this, { total } = compiled.route, cut = findShortcut(compiled, track, this.place + STRIDE * direction, (total - STRIDE * 2) * direction);
    if (!cut) return false;
    this.edit('', ({ items }) => { Object.assign(items[index], compiled.route.spotAt(cut.d), { lateral: cut.lateral, half: cut.half }); });
    this.at = this.place;
    return true;
  }
  /** La banda de la pista hecha que corresponde a una de las que se editan. */
  leapOf(index: number): LeapPad | null {
    const { track, compiled: { route } } = this, item = this.sketch.items[index];
    if (item?.kind !== 'leap' || this.compiled.dangling.includes(item)) return null;
    const s = track.fromPlan(route.distanceOf(item) / route.total), away = ({ start, lateral }: LeapPad): number => Math.min(track.wrap(start - s), track.wrap(s - start)) + Math.abs(lateral - item.lateral) * 0.01;
    return track.zones.leaps.reduce<LeapPad | null>((best, one) => (best && away(best) <= away(one) ? best : one), null);
  }
  /** Desde qué velocidad se pasa un salto al vacío, en km/h: nulo si no se pasa a ninguna, y nada si no se sabe todavía. */
  speedOf(index: number): number | null | undefined {
    const piece = this.sketch.pieces[index], gap = !this.stale && piece?.kind === 'gap' ? this.gapOf(piece) : null;
    return gap ? this.speeds.get(gap) : undefined;
  }
  private gapOf(piece: Sketch['pieces'][number]): TrackSpan | null { return gapNear(this.track, this.track.fromPlan(this.compiled.placeOf(piece) / this.compiled.route.total)); }
  /** Quita la pista de detrás de la rampa elegida, o la vuelve a poner. */
  hollow(): void {
    this.fresh();
    this.edit('', (sketch) => { turnRamp(sketch, this.compiled, this.index); });
  }
  addChicane(): void {
    this.edit('', (sketch) => { this.held.corners = addChicane(sketch, this.index); });
    this.at = this.place;
  }
  /** Quita lo que hay cogido y coge lo anterior. */
  remove(): void {
    const { layer, index, compiled: { route } } = this, order = this.order(layer);
    if (index < 0 || (layer === 'corners' && order.length <= LIMITS.corners[0])) return;
    const before = order[(order.indexOf(index) + order.length - 1) % order.length];
    this.edit('', (sketch) => {
      if (layer === 'corners') removeCorner(sketch, route, index);
      else sketch[layer].splice(index, 1);
    });
    this.held[layer] = order.length > 1 ? before - Number(before > index) : -1;
    this.at = this.place;
  }
  /**
   * Lleva lo que hay cogido un paso más adelante o más atrás. Un looping no se para en una curva, ni un salto en la línea de salida: pasa
   * al otro lado de una vez.
   */
  walk(direction: number, step: number): void {
    const { route: { total } } = this.compiled, from = this.place, outside = (): boolean => this.layer === 'pieces' && this.compiled.omitted.includes(this.sketch.pieces[this.index]), lost = outside();
    if (this.index < 0) return;
    for (let k = 1; k * step < total; k++) {
      this.moveTo(from + direction * step * k);
      const gone = this.compiled.route.wrap((this.place - from) * direction);
      if (gone > step / 4 && gone < total * 0.9 && (lost || !outside())) {
        this.at = this.place;
        return;
      }
    }
    this.moveTo(from);
  }
  /** Lleva lo que hay cogido a otro sitio de la vuelta. */
  moveTo(d: number, more?: (sketch: Sketch) => void): void {
    const { layer, index } = this, spot = this.compiled.route.spotAt(d);
    if (index < 0 || layer === 'corners') return;
    this.edit(`${layer} ${index}`, (sketch) => {
      Object.assign(sketch[layer][index], spot);
      more?.(sketch);
    });
    this.at = d;
  }
  /** Los tiradores del peralte de una curva, por sus dos rectas. Mientras no se alarga, solo el del final de su arco. */
  leanGrips(corner: number): LeanGrip[] {
    const { route, leans } = this.compiled;
    return LEANS.flatMap((side): LeanGrip[] => {
      const lean = leans[corner][side], way = side === 'after' ? 1 : -1, end = route.apexOf(corner) + (way * route.arcs[corner]) / 2;
      if (!lean || lean.room === null) return [];
      return lean.on ? [{ side, part: 'hold', d: route.wrap(end + way * lean.hold) }, { side, part: 'ease', d: route.wrap(end + way * (lean.hold + lean.ease)) }] : [{ side, part: 'hold', d: route.wrap(end) }];
    });
  }
  /** Lleva a otro sitio de la vuelta uno de los tiradores de la curva que hay cogida. */
  pullLean({ side, part }: Pick<LeanGrip, 'side' | 'part'>, d: number): void {
    const { compiled, index } = this, { route } = compiled, way = side === 'after' ? 1 : -1, end = route.apexOf(index) + (way * route.arcs[index]) / 2, away = route.wrap((d - end) * way + route.total / 2) - route.total / 2;
    if (part === 'hold') this.holdLean(side, away < -LET_GO ? null : away);
    else this.easeLean(side, away - (compiled.leans[index][side]?.hold ?? 0));
  }
  holdLean(side: LeanSide, hold: number | null): void { this.edit(`hold ${side} ${this.index}`, (sketch) => holdLean(sketch, this.compiled, this.index, side, hold)); }
  easeLean(side: LeanSide, ease: number): void { this.edit(`ease ${side} ${this.index}`, (sketch) => easeLean(sketch, this.compiled, this.index, side, ease)); }
  /**
   * En una calzada inclinada, doblarse hacia arriba o hacia abajo es también doblarse de lado.
   * @returns lo que cae ahí hacia la izquierda, en radianes, y el radio de la curva que hace la cuesta, positivo a la izquierda; nulo si es muy abierta
   */
  slant(d: number): { readonly tilt: number; readonly radius: number | null } | null {
    const { tilt } = this.nearest(d);
    if (Math.abs(tilt) < LEANING) return null;
    const { track, compiled: { route } } = this, s = track.fromPlan(route.wrap(d) / route.total), climb = (at: number): number => track.sample(at, createFrame()).basis.forward.y;
    const turn = (-(climb(s + GRADE) - climb(s - GRADE)) / (GRADE * 2)) * Math.sin(tilt);
    return { tilt, radius: Math.abs(turn) * WIDEST > 1 ? 1 / turn : null };
  }
  /** Reparte los turbos por toda la vuelta. La misma pista los da siempre igual, y así al ir y volver entre dos opciones no bailan. */
  layPads(amount: Traits['pads'], chain: Traits['chain']): void { this.fresh(); this.edit('pads', (sketch) => relayPads(sketch, this.compiled, this.track, amount, chain, seededRandom(this.seed))); }
  layPits(count: number, width: Traits['pitWidth']): void { this.fresh(); this.edit('pits', (sketch) => relayPits(sketch, this.compiled, this.track, count, width, seededRandom(this.seed))); }
  /** Zonas de recarga que hay. */
  get zones(): number { return pitsOf(this.sketch, this.compiled); }
  private get seed(): number { return Math.round(this.compiled.route.total) + this.sketch.corners.length; }
  moveStart(d: number): void { this.edit('start', (sketch) => { Object.assign(sketch.start, this.compiled.route.spotAt(d)); }); }
  /** Lleva una esquina a otro punto del plano. */
  moveCorner(x: number, z: number): void { this.edit(`corners ${this.index}`, ({ corners }) => { Object.assign(corners[this.index], { x, z }); }); }

  // Lo que sale de todo ello.

  /** El punto de la calzada que está a esa distancia de la salida. */
  nearest(d: number): Mark { const { route: { total } } = this.compiled; return this.marks[Math.round((this.compiled.route.wrap(d) / total) * MARKS) % MARKS]; }
  /**
   * El que está más cerca de un punto del plano.
   * @param near por dónde se iba: donde la pista se cruza o pasa cerca de sí misma, se sigue por el mismo tramo
   */
  under(x: number, z: number, near: number | null = null): Mark {
    const { route } = this.compiled, away = ({ pos }: Mark): number => Math.hypot(pos.x - x, pos.z - z);
    let best = this.marks[0], least = Infinity;
    for (const mark of this.marks) {
      const gap = away(mark);
      if (gap < least) { best = mark; least = gap; }
    }
    if (near === null) return best;
    let closest = Infinity;
    for (const mark of this.marks) {
      const ahead = route.wrap(mark.d - near), along = Math.min(ahead, route.total - ahead), gap = away(mark);
      if (gap < least + mark.halfWidth && along * 0.2 + gap < closest) { best = mark; closest = along * 0.2 + gap; }
    }
    return best;
  }
  /** El que está a esa distancia sobre la pista. */
  markAt(s: number): Mark {
    let low = 0, high = this.marks.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.marks[middle].s <= s) low = middle;
      else high = middle - 1;
    }
    return this.marks[low];
  }

  private touch(): void {
    this.changes++;
    this.stale = true;
    this.kmh = null;
    this.tested = false;
    this.pilots = null;
    // Con la pista a medio rehacer, lo que se pregunta después tiene que ir ya con las esquinas nuevas.
    try { this.compiled = compile(this.sketch); } catch (error) { this.takeBack(error); }
  }

  /** De un cambio ha salido algo que no se puede construir: se vuelve a lo último que sí se pudo. */
  private takeBack(error: unknown): void {
    if (this.sound === '' || this.sound === JSON.stringify(this.sketch)) throw error;
    console.error('That change cannot be built:', error);
    this.sketch = JSON.parse(this.sound) as Sketch;
    this.settle();
    this.compiled = compile(this.sketch);
  }

  /** Una llamada por fotograma: rehace la pista si ha cambiado, sin gastar más de un tercio del tiempo en ello, y la prueba cuando se deja quieta. @returns lo que ha hecho */
  update(now = performance.now()): 'rebuilt' | 'flown' | 'tested' | null {
    if (this.stale) {
      if (now - this.built.time < this.built.cost * 3) return null;
      this.rebuild(now, false);
      return 'rebuilt';
    }
    if (this.tested || now - this.built.time < REST) return null;
    if (this.rough) {
      this.rebuild(now - REST);
      return 'rebuilt';
    }
    // Los vacíos, uno por fotograma.
    const next = this.track.zones.gaps.find((gap) => !this.speeds.has(gap));
    if (next) {
      this.fly(next);
      return 'flown';
    }
    return this.drive(PILOT_TIME) ? 'tested' : null;
  }
  private fly(gap: TrackSpan): void {
    const speed = gapSpeed(this.track, gap);
    this.speeds.set(gap, speed);
    if (speed === null) this.warnings = [...this.warnings, { s: gap.start, text: 'Nobody can fly over this gap: make it shorter', grave: false }];
  }

  /** @param proven si los atajos se prueban en vuelo */
  private rebuild(now = performance.now(), proven = true): void {
    const start = performance.now();
    try {
      this.compiled = compile(this.sketch);
      this.track = buildCircuit(this.compiled.circuit, proven);
    } catch (error) {
      this.takeBack(error);
      this.track = buildCircuit(this.compiled.circuit, proven);
    }
    this.rough = !proven && this.track.zones.leaps.length > 0;
    this.sound = JSON.stringify(this.sketch);
    this.speeds.clear();
    const { track } = this, { route: { total }, omitted, dangling, route, placeOf } = this.compiled, frame = createFrame();
    this.marks = Array.from({ length: MARKS }, (_, i) => {
      const s = track.fromPlan(i / MARKS), { pos, basis: { left, forward }, halfWidth, bend } = track.sample(s, frame), long = track.isTwisted(s) ? Math.hypot(forward.x, forward.z) : 0;
      return { d: (i / MARKS) * total, s, pos: new Vec3().copy(pos), left: new Vec3().copy(left), ahead: long > 0 ? { x: forward.x / long, z: forward.z / long } : { x: -left.z, z: left.x }, halfWidth, bend, tilt: Math.asin(clamp(-left.y, -1, 1)) };
    });
    this.warnings = [
      ...omitted.map((piece): Warning => ({ s: track.fromPlan(route.distanceOf(piece) / total), text: piece.kind === 'loop' ? 'There is no room for this loop here: it needs a longer straight' : `The ${piece.kind} does not fit here: leave a gap to the start line and to other sections`, grave: false })),
      // En carrera, las naves esperan detrás de la línea: ahí no puede haber un looping ni una rampa.
      ...this.sketch.pieces.filter((piece) => (piece.kind === 'loop' || piece.kind === 'twist' || isRamp(piece)) && !omitted.includes(piece) && placeOf(piece) + extentOf(piece)[1] > total - GRID).map((piece): Warning => ({ s: track.fromPlan(placeOf(piece) / total), text: 'The ships line up here before a race: leave it clear', grave: false })),
      ...dangling.map((item): Warning => ({ s: track.fromPlan(route.distanceOf(item) / total), text: 'This is over the gap, with no road under it: move it', grave: false })),
      ...track.zones.leaps.filter(({ start }) => track.isTwisted(start)).map(({ start }): Warning => ({ s: start, text: 'This leap band throws the ships off the twisted road: move it', grave: false })),
      ...lookOver(track),
    ];
    this.stale = this.tested = false;
    this.kmh = null;
    this.pilots = null;
    // Lo que tarda una que se ha probado en vuelo no dice nada de las que vienen mientras se mueve algo.
    this.built = { cost: this.track.zones.leaps.length > 0 && proven ? this.built.cost : performance.now() - start, time: now };
  }

  /** ¿Es la pista hecha la de ahora, con los atajos ya probados? */
  get settled(): boolean { return !this.stale && !this.rough; }
  /** Se va a mirar la pista entera: tiene que ser ya la de ahora. */
  private fresh(): void { if (!this.settled) this.rebuild(); }
  /** Manda a los pilotos de pruebas, si no han corrido ya en esta versión, y espera a lo que digan. */
  test(): void {
    this.fresh();
    if (this.tested) return;
    for (const gap of this.track.zones.gaps) if (!this.speeds.has(gap)) this.fly(gap);
    this.drive(Infinity);
  }
  /** Los pilotos de pruebas corren un rato, en ms. @returns si ya han acabado */
  private drive(time: number): boolean {
    const until = performance.now() + time, pilots = this.pilots ??= driving(this.track);
    let turn = pilots.next();
    while (!turn.done && performance.now() < until) turn = pilots.next();
    if (!turn.done) return false;
    const { value: verdict } = turn, lost = 'fault' in verdict && verdict.fault === 'lost' ? this.track.zones.gaps.find(({ start, length }) => this.track.wrap(verdict.s - start + PIT_EDGE) < length + PIT_EDGE * 3) : undefined;
    // Una banda de salto lanza hacia donde mire la calzada: si va inclinada, hacia fuera.
    const thrown = 'fault' in verdict && verdict.fault === 'lost' && !lost ? this.track.zones.leaps.find(({ start }) => this.track.wrap(verdict.s - start) < THROW && Math.abs(this.markAt(start).tilt) > ASKEW) : undefined;
    /** Sin muros, lo que se resbale hacia el lado bajo acaba fuera. */
    const slid = 'fault' in verdict && verdict.fault === 'lost' && this.track.isOpen(verdict.s) && Math.abs(this.markAt(verdict.s).tilt) > ASKEW;
    // De un vacío que no se pasa a ninguna velocidad ya se ha avisado.
    const warning = thrown ? { s: thrown.start, text: 'This leap band throws the ships sideways, because the road leans here: move it, or bank less', grave: true } : slid && !lost ? { s: verdict.s, text: 'With no walls here, the ships fall off the leaning road: bank less, or remove the open edges', grave: true } : !lost ? warningOf(verdict) : this.speeds.get(lost) === null ? null : { s: lost.start, text: 'The test pilots fall short here: shorten the gap or raise the ramp', grave: true };
    this.pilots = null;
    this.tested = true;
    if ('kmh' in verdict) this.kmh = verdict.kmh;
    if (warning) this.warnings = [...this.warnings, warning];
    return true;
  }
  /** Ya han pasado los pilotos de pruebas por la pista como está ahora. */
  get proven(): boolean { return this.tested; }

  /** Lleva un valor al siguiente paso. */
  static nudge(value: number, direction: number, step: number, [least, most]: readonly [number, number]): number { return clamp(Math.round(value / step + direction) * step, least, most); }
}
