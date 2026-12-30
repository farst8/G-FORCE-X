import type { MenuSound } from '../audio/moments';
import { TURN_STEP, turnTwist } from '../editor/edit';
import type { Item, ItemKind, LeanSide, PieceKind, Range, Sketch, Twist } from '../editor/sketch';
import { ITEM_KINDS, LIMITS, PIECE_KINDS, holdOf, isRound, isSharp, leastTwist, lengthRange, roundRange } from '../editor/sketch';
import type { Leaning } from '../editor/compile';
import { cleanName } from '../editor/sketchFile';
import type { LeanGrip, Mark } from '../editor/workbench';
import { Workbench, asideOf } from '../editor/workbench';
import { NEONS, SETTINGS, TRAIT_NAMES, nameFor } from '../game/generatedCourses';
import { MUSIC_NAMES, findOwn, keepOwn, ownSpec, sweepMarks } from '../game/ownCourses';
import type { TraitKey, Traits } from '../generator/traits';
import { PLACES, TRAITS } from '../generator/traits';
import type { Controller } from '../input/inputManager';
import type { RaceTheme } from '../audio/localAudio';
import type { Model } from './courseArt';
import { UNITS_PER_KM, buildModel, drawModel, fitCanvas } from './courseArt';
import './courses.css';
import './editor.css';
import { iconOf } from './editorIcons';
import { HeightStrip } from './heightStrip';
import { LineEntry } from './lineEntry';
import type { MenuRow } from './menu';
import { Menu } from './menu';
import type { Tool } from './planView';
import { INKS, NAMES, PlanView } from './planView';
import { hex } from './shipCard';

export interface EditorActions {
  /** A dar una vuelta de prueba. @param from desde dónde, sobre la pista */
  readonly tryOut: (id: string, from: number) => void;
  readonly back: () => void;
  /** La nave con la que se prueba: cómo se llama, la siguiente o la anterior, y elegirla en la rejilla. */
  readonly ship: { readonly name: () => string; readonly step: (direction: number) => void; readonly pick: () => void };
  readonly sound: (sound: MenuSound) => void;
}

const TOOLS: ReadonlyArray<{ readonly tool: Tool; readonly name: string; readonly one: string; readonly hint: string }> = [
  { tool: 'corners', name: 'Corners', one: 'Corner', hint: 'Drag the corners and the banking handles. Double-click the road to add a corner' },
  { tool: 'heights', name: 'Heights', one: 'Point', hint: 'Drag the points of the strip below: up and down, or along the lap' },
  { tool: 'widths', name: 'Width', one: 'Point', hint: 'Drag the points of the strip below: up and down, or along the lap' },
  { tool: 'pieces', name: 'Pieces', one: 'Piece', hint: 'Click a piece on the left to add it, or drag it onto the road' },
  { tool: 'items', name: 'Boosts & leaps', one: 'Item', hint: 'Click one on the left to add it, or drag it onto the road' },
  { tool: 'course', name: 'Whole course', one: '', hint: 'Drag the diamond to move the start line' },
];
const PIECE_TILES = PIECE_KINDS.map((kind) => ({ name: NAMES[kind], art: iconOf(kind, INKS[kind]) }));
const ITEM_TILES = ITEM_KINDS.map((kind) => ({ name: kind === 'energy' ? 'Recharge' : NAMES[kind], art: iconOf(kind, INKS[kind]) }));
/** Cómo queda la calzada tras girar tantos grados. */
const POSTURES: Readonly<Record<number, string>> = { 0: 'All the way round', 90: 'On its edge', 180: 'Upside down', 270: 'On its other edge' };
const postureOf = (turn: number): string => (turn === 720 ? 'Twice round' : POSTURES[turn % 360] ?? '');
/** Lo que se avanza por la pista con cada toque, en unidades. */
const STRIDE = 200;
/** Zonas de energía que se reparten solas, como mucho. A mano se ponen las que se quiera. */
const MOST_ZONES = 5;
/** Los loopings que se apartan menos que esto se chocan consigo mismos. */
const LEAST_SHIFT = 800;
/** Píxeles por paso a los que va lo que se mueve con la palanca, y con las flechas. */
const STICK_SPEED = 6;
const ARROW_SPEED = 3;
/** Lo que cambian una altura y un semiancho por cada uno de esos píxeles. */
const CLIMB = 2.4, WIDEN = 0.7;
const ZOOM_STEP = 1.025, WHEEL_STEP = 1.0016;
const TURN_RATE = 0.22;
/** Desde dónde se sale a probar: con sitio para llegar lanzado a lo que se está tocando. */
const RUN_UP = 3200;
/** Píxeles que hay que mover una pieza de la lista para que se entienda que se arrastra, y a los que se pega a la calzada. */
const PICK_UP = 7, SNAP = 70;
/** Velocidad, en km/h, que lleva cualquiera que no se haya parado. */
const EASY = 400;
/** Lo que dura un aviso, en segundos, y lo que puede acabar una pieza de donde se pidió sin que haga falta decirlo. */
const SAYING = 7, NEARBY = 500;
const DEGREE = Math.PI / 180, BANK_STEP = 3 * DEGREE;
/** Lo que se alarga el peralte de una curva al empezar a alargarlo, y con cada toque. */
const FIRST_HOLD = 1000, HOLD_STEP = 100;

const metres = (units: number): string => `${Math.round(units / 10)} m`;
const kilometres = (units: number): string => `${(units / UNITS_PER_KM).toFixed(2)} km`;
const degrees = (angle: number): string => `${Math.round(angle / DEGREE)}°`;
const nameOf = (key: TraitKey, value: unknown): string => TRAIT_NAMES[key].values[(TRAITS[key] as readonly unknown[]).indexOf(value)];
const cycled = <T>(list: readonly T[], now: T, direction: number): T => list[(list.indexOf(now) + direction + list.length) % list.length];

/** El editor de pistas: la planta y el perfil, donde todo se coge y se arrastra, y a la izquierda los valores de lo que hay cogido. Guarda solo. */
export class EditorScreen {
  private readonly root = document.createElement('div');
  private readonly plan = new PlanView();
  private readonly strip = new HeightStrip();
  private readonly model = document.createElement('canvas');
  private readonly title = document.createElement('h2');
  private readonly state = document.createElement('div');
  private readonly hint = document.createElement('p');
  private readonly list = document.createElement('div');
  /**
   * Uno por herramienta. Se montan al abrir la primera pista: sus filas hablan de ella y de lo que hay cogido, que es siempre de la
   * herramienta que se tiene. Las de las demás están escondidas, y a las escondidas no se les pregunta nada.
   */
  private menus!: Readonly<Record<Tool, Menu>>;
  private readonly entry: LineEntry;
  private bench!: Workbench;
  private id = '';
  private tool: Tool = 'corners';
  private newPiece: PieceKind = 'jump';
  private newItem: ItemKind = 'boost';
  private shape: Model = { ribs: [], side: null, tall: 1, kilometres: 0 };
  /** Lo que se está arrastrando: algo de la planta o de la tira, o la vista entera. */
  private drag: { readonly from: 'plan' | 'strip' | 'view'; x: number; y: number; /** El tirador del peralte que se lleva, si es uno. */ readonly lean?: LeanGrip } | null = null;
  /** Algo de la lista que se lleva a la pista: por dónde se cogió, si se ha movido ya, y dónde caería. */
  private carried: { readonly kind: PieceKind | ItemKind; readonly x: number; readonly y: number; moved: boolean; spot: { readonly mark: Mark; readonly lateral: number } | null } | null = null;
  /** Lo que se está llevando, junto al ratón. */
  private readonly chip = document.createElement('div');
  /** Se acaba de soltar algo: el clic que viene detrás no cuenta. */
  private dropped = false;
  /** Algo que contar de lo último que se ha hecho, y hasta cuándo. */
  private said = { text: '', until: 0 };
  private now = 0;
  private unsaved = false;
  /** Cambios que había en la mesa la última vez que se guardó. */
  private kept = 0;
  /** El navegador no deja guardar. */
  private failed = false;
  /** Se ha buscado otro atajo para la banda de salto y no lo hay. */
  private lost = -1;
  /** Cómo se han repartido los turbos y la energía por toda la vuelta; nulo si están puestos a mano. */
  private spread: { pads: Traits['pads'] | null; chain: Traits['chain']; width: Traits['pitWidth'] | null } = { pads: null, chain: 'mixed', width: null };

  constructor(container: HTMLElement, private readonly actions: EditorActions) {
    this.entry = new LineEntry({ title: 'Name of the course', clean: cleanName, done: (name) => this.set('', (sketch) => { sketch.name = name; }), changed: () => { if (!this.root.hidden) this.refresh(); } });
    this.root.className = 'courses editor';
    this.root.hidden = true;
    this.model.className = 'model';
    this.state.className = 'state';
    this.hint.className = 'hint';
    this.list.className = 'list';
    this.list.append(this.title);
    this.chip.className = 'carried';
    this.chip.hidden = true;
    this.root.append(this.plan.canvas, this.strip.canvas, this.model, this.state, this.list, this.hint, this.chip);
    container.append(this.root);
    this.listen();
  }

  /** Abre una pista propia. */
  open(id: string): boolean {
    const own = findOwn(id);
    if (!own) return false;
    this.id = id;
    this.bench = new Workbench(own.sketch);
    this.unsaved = this.failed = false;
    this.kept = 0;
    this.said.text = '';
    this.spread = { pads: null, chain: 'mixed', width: null };
    if (!this.menus) {
      this.menus = Object.fromEntries(TOOLS.map(({ tool }) => [tool, new Menu(this.rowsOf(tool).map((row): MenuRow => ({ ...row, hidden: () => this.tool !== tool || (row.hidden?.() ?? false) })), this.actions.sound)])) as Record<Tool, Menu>;
      this.list.append(...Object.values(this.menus).map(({ element }) => element));
    }
    this.root.hidden = false;
    this.shape = buildModel(this.bench.track);
    this.plan.fit(this.bench);
    this.turnTo('corners');
    return true;
  }

  /** Vuelve de otra pantalla, tal como estaba. */
  reopen(): void {
    this.root.hidden = false;
    this.show();
  }

  /** El número de la pista abierta. */
  get course(): string { return this.id; }

  /** Vuelve de la prueba, y coge lo que haya más cerca de donde se dejó la nave. */
  resume(s: number): void {
    if (this.tool !== 'course') this.bench.turnTo(this.tool, this.bench.markAt(s).d);
    this.reopen();
  }

  close(): void {
    if (this.root.hidden) return;
    this.entry.close();
    this.drag = null;
    this.letGo();
    this.save();
    this.root.hidden = true;
  }

  // Órdenes.

  step(input: Controller): void {
    const { entry, bench, actions, plan } = this, menu = this.menus[this.tool];
    if (entry.editing) {
      entry.step(input);
      return;
    }
    // La tecla de borrar borra: en los demás menús también vuelve atrás, y aquí se saldría del editor.
    if (input.wasPressed('remove')) {
      this.remove();
      return;
    }
    if (input.wasPressed('cancel')) {
      actions.sound('back');
      if (this.carried?.moved) this.letGo();
      else this.leave();
      return;
    }
    if (input.wasPressed('tryOut')) {
      actions.sound('accept');
      this.tryOut();
      return;
    }
    const other = Number(input.wasPressed('next')) - Number(input.wasPressed('previous'));
    if (other !== 0) this.pass(other);
    if (input.wasPressed('undo')) this.travel(-1);
    if (input.wasPressed('redo')) this.travel(1);
    if (input.wasPressed('view')) plan.fit(bench);
    const zoom = Number(input.isDown('zoomIn')) - Number(input.isDown('zoomOut'));
    if (zoom !== 0) plan.zoom(ZOOM_STEP ** zoom);
    const { look } = input;
    if (look.x !== 0 || look.y !== 0) this.push(look.x * Math.abs(look.x) * STICK_SPEED, look.y * Math.abs(look.y) * STICK_SPEED);
    if (input.isDown('grab')) {
      // Con las mayúsculas apretadas, las flechas mueven lo que hay cogido.
      const x = Number(input.isDown('menuRight')) - Number(input.isDown('menuLeft')), y = Number(input.isDown('menuDown')) - Number(input.isDown('menuUp'));
      if (x !== 0 || y !== 0) this.push(x * ARROW_SPEED, y * ARROW_SPEED);
    } else menu.handle(input);
  }

  private leave(): void {
    this.save();
    const own = findOwn(this.id);
    if (own) sweepMarks(this.id, ownSpec(own));
    this.actions.back();
  }

  private tryOut(): void {
    const { bench, tool } = this;
    bench.test();
    this.save();
    this.actions.tryOut(this.id, this.launchFrom(tool === 'course' ? 0 : bench.place));
  }

  /** Un poco antes de un sitio, en una parte de la pista en la que se pueda aparecer: ni en un looping, ni en un salto, ni dentro de un tubo. */
  private launchFrom(place: number): number {
    const { bench: { track }, bench } = this;
    for (let back = RUN_UP; back < RUN_UP + bench.compiled.route.total * 0.6; back += STRIDE) {
      const { s, bend } = bench.nearest(place - back);
      if (Math.abs(bend) < 0.01 && !track.isLoop(s) && !track.zones.jumps.some(({ start, end }) => track.wrap(s - start + 200) < end - start + 4200)) return s;
    }
    return bench.nearest(place - RUN_UP).s;
  }

  /** Cambia de herramienta sin moverse del sitio. */
  private turnTo(tool: Tool): void {
    this.tool = tool;
    this.drag = null;
    if (tool !== 'course') this.bench.turnTo(tool);
    for (const { tool: one } of TOOLS) this.menus[one].element.hidden = one !== tool;
    this.menus[tool].reset(0);
    this.show();
  }

  private pass(direction: number): void {
    if (this.tool === 'course') return;
    this.bench.step(direction);
    this.actions.sound('move');
    this.show();
  }

  /** Mueve lo que hay cogido lo que se empuja, en píxeles. */
  private push(dx: number, dy: number): void {
    const { bench, tool, plan } = this;
    if (tool !== 'course' && bench.index < 0) return;
    if (tool === 'corners') {
      const { x, z } = bench.sketch.corners[bench.index];
      bench.moveCorner(x + dx / plan.scale, z + dy / plan.scale);
    } else if (tool === 'heights' || tool === 'widths') this.shift(dx / plan.scale, -dy * (tool === 'heights' ? CLIMB : WIDEN));
    else {
      // A lo largo y a lo ancho de la pista, según hacia dónde vaya por ahí.
      const at = tool === 'course' ? 0 : bench.place, mark = bench.nearest(at), along = (dx * mark.ahead.x + dy * mark.ahead.z) / plan.scale, aside = asideOf(mark, dx / plan.scale, dy / plan.scale) ?? 0;
      if (tool === 'course') bench.moveStart(along);
      else {
        const lateral = tool === 'items' ? bench.compiled.fit(this.item).lateral + aside : 0;
        bench.moveTo(at + along, tool === 'items' ? ({ items }) => { this.across(items[bench.index], lateral); } : undefined);
      }
    }
    this.show();
  }

  /** Coloca algo a lo ancho, sin que se salga de la calzada. */
  private across(item: Item, lateral: number): void {
    const { room } = this.bench.compiled.fit(item);
    item.lateral = Math.max(-room, Math.min(room, lateral));
  }

  /** Lleva un punto del perfil a otro sitio de la vuelta y le cambia el valor. */
  private shift(along: number, more: number): void {
    const { bench, tool } = this, { index } = bench;
    bench.moveTo(bench.place + along, (sketch) => {
      if (tool === 'heights') sketch.heights[index].y += more;
      else sketch.widths[index].half += more;
    });
  }

  /**
   * Añade lo que se tiene elegido. @param d dónde se ha soltado o pinchado; sin decirlo, después de lo que hay cogido o, si no se ve, donde se esté mirando
   * @param lateral y a qué lado de la calzada
   */
  private add(d?: number, lateral?: number): void {
    const { bench, tool } = this;
    if (tool === 'course' || this.dropped) return;
    const kind = tool === 'pieces' ? this.newPiece : tool === 'items' ? this.newItem : null, { route } = bench.compiled;
    if (!bench.add(kind, d, lateral, d === undefined ? this.lookingAt() : undefined)) {
      this.say(kind && (tool === 'items' || bench.list(tool).length < LIMITS.things[1]) ? `There is no room left for a ${NAMES[kind].toLowerCase()}: lengthen a straight, or remove something` : 'This course is full: remove something first');
      return;
    }
    if (d !== undefined && tool === 'pieces') {
      const away = Math.min(route.wrap(bench.place - d), route.wrap(d - bench.place));
      if (away > NEARBY) this.say(this.newPiece === 'loop' ? 'A loop needs a long straight: it went to the nearest one with room' : 'It did not fit there: it went to the nearest free stretch');
    }
    this.show();
  }
  /** Por dónde se está: lo que hay cogido, si se ve en el plano, y si no, lo que quede más cerca del centro. */
  private lookingAt(): number {
    const { bench, plan, tool } = this;
    if (tool !== 'course' && bench.index >= 0 && plan.sees(plan.gripOf(bench, tool, bench.index))) return bench.place;
    const { x, z } = plan.centred, mark = bench.under(x, z);
    return plan.sees({ x: mark.pos.x, z: mark.pos.z }) ? mark.d : bench.place;
  }
  /** Cuenta algo durante un rato, junto a los avisos. */
  private say(text: string): void {
    this.said = { text, until: this.now + SAYING };
    this.refresh();
  }

  // Llevar algo de la lista a la pista.

  private pickUp(kind: PieceKind | ItemKind, { button, clientX: x, clientY: y }: PointerEvent): void {
    if (button === 0) this.carried = { kind, x, y, moved: false, spot: null };
  }
  private carry({ clientX, clientY }: PointerEvent): void {
    const { carried, plan, chip, bench } = this;
    if (!carried) return;
    if (!carried.moved) {
      if (Math.hypot(clientX - carried.x, clientY - carried.y) < PICK_UP) return;
      carried.moved = true;
      if (this.tool === 'items') this.newItem = carried.kind as ItemKind;
      else this.newPiece = carried.kind as PieceKind;
      chip.innerHTML = `${iconOf(carried.kind, INKS[carried.kind])}<span>${NAMES[carried.kind]}</span>`;
      chip.hidden = false;
      this.actions.sound('move');
      this.refresh();
    }
    // Cerca del borde derecho, el letrero va al otro lado del ratón.
    chip.style.transform = `translate(${clientX}px, ${clientY}px)${clientX > window.innerWidth - 170 ? ' translateX(calc(-100% - 1.8em))' : ''}`;
    const { left, top } = plan.canvas.getBoundingClientRect(), { x, z } = plan.toPlan([clientX - left, clientY - top]), mark = bench.under(x, z), far = Math.hypot(mark.pos.x - x, mark.pos.z - z) - mark.halfWidth;
    carried.spot = clientX > left && far < SNAP / plan.scale ? { mark, lateral: this.sideOf(mark, x, z) } : null;
    chip.classList.toggle('ready', carried.spot !== null);
    plan.landing = carried.spot && { ...carried.spot, ink: INKS[carried.kind], across: this.tool === 'items' };
  }
  private drop(): void {
    const { carried } = this;
    this.letGo();
    if (!carried?.moved) return;
    if (carried.spot) {
      this.actions.sound('accept');
      this.add(carried.spot.mark.d, this.tool === 'items' ? carried.spot.lateral : undefined);
    } else this.say('Drop it on the road');
    this.dropped = true;
    setTimeout(() => { this.dropped = false; });
  }
  private letGo(): void {
    this.carried = null;
    this.chip.hidden = true;
    this.plan.landing = null;
  }
  /** Lo que se aparta un punto del plano del centro de la calzada, hacia la izquierda. */
  /** @param usual lo que vale donde la calzada está de canto y no se distingue */
  private sideOf(mark: Mark, x: number, z: number, usual = 0): number { const { pos, halfWidth } = mark; return Math.max(-halfWidth, Math.min(halfWidth, asideOf(mark, x - pos.x, z - pos.z) ?? usual)); }

  private remove(): void {
    if (this.tool === 'course') return;
    this.drag = null;
    this.bench.remove();
    this.actions.sound('move');
    this.refresh();
  }
  private travel(direction: number): void {
    if (!(direction < 0 ? this.bench.undo() : this.bench.redo())) return;
    this.unsaved = true;
    this.spread = { pads: null, chain: 'mixed', width: null };
    this.shape = buildModel(this.bench.track);
    this.actions.sound('move');
    this.refresh();
  }

  private set(label: string, change: (sketch: Sketch) => void): void {
    this.bench.edit(label, change);
    this.refresh();
  }

  // Ratón y dedos.

  private listen(): void {
    const { plan, strip } = this, at = (event: MouseEvent, canvas: HTMLCanvasElement): readonly [number, number] => { const { left, top } = canvas.getBoundingClientRect(); return [event.clientX - left, event.clientY - top]; };
    /** Los dedos que hay sobre el plano: con dos se acerca, se aleja y se corre. */
    const fingers = new Map<number, readonly [number, number]>();
    const spread = (): { readonly x: number; readonly y: number; readonly gap: number } => { const [[ax, ay], [bx, by]] = [...fingers.values()]; return { x: (ax + bx) / 2, y: (ay + by) / 2, gap: Math.max(12, Math.hypot(ax - bx, ay - by)) }; };
    const grab = (event: PointerEvent, from: 'plan' | 'strip'): void => {
      if (this.entry.editing) this.entry.close();
      const canvas = from === 'plan' ? plan.canvas : strip.canvas, { bench, tool } = this, point = at(event, canvas), index = event.button === 0 ? (from === 'plan' ? plan.gripAt(bench, tool, point, event.pointerType === 'touch') : strip.gripAt(bench, tool, point, event.pointerType === 'touch')) : -1;
      const lean = event.button === 0 ? (from === 'plan' ? plan : strip).leanAt(bench, tool, point, event.pointerType === 'touch') : null;
      canvas.setPointerCapture(event.pointerId);
      bench.settle();
      if (lean) this.drag = { from, x: point[0], y: point[1], lean };
      else if (index >= 0) {
        if (tool !== 'course') bench.hold(tool, index);
        this.drag = { from, x: point[0], y: point[1] };
        this.refresh();
      } else if (from === 'plan') this.drag = { from: 'view', x: point[0], y: point[1] };
      else if (tool !== 'course') {
        bench.turnTo(tool, strip.read(bench, point).d);
        this.show();
      }
    };
    plan.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') fingers.set(event.pointerId, at(event, plan.canvas));
      if (fingers.size < 2) { grab(event, 'plan'); return; }
      plan.canvas.setPointerCapture(event.pointerId);
      this.drag = null;
    });
    plan.canvas.addEventListener('pointermove', (event) => {
      if (!fingers.has(event.pointerId)) return;
      const pinching = fingers.size === 2, before = pinching ? spread() : null;
      fingers.set(event.pointerId, at(event, plan.canvas));
      if (!before) return;
      const now = spread();
      plan.pan(now.x - before.x, now.y - before.y);
      plan.zoom(now.gap / before.gap, [now.x, now.y]);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) plan.canvas.addEventListener(type, (event) => fingers.delete(event.pointerId));
    strip.canvas.addEventListener('pointerdown', (event) => grab(event, 'strip'));
    for (const canvas of [plan.canvas, strip.canvas]) {
      canvas.addEventListener('pointermove', (event) => this.pull(at(event, canvas)));
      for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { this.drag = null; });
      canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    }
    plan.canvas.addEventListener('dblclick', (event) => {
      const { bench, tool } = this, point = at(event, plan.canvas), { x, z } = plan.toPlan(point), mark = bench.under(x, z);
      if (tool === 'course' || plan.gripAt(bench, tool, point) >= 0 || Math.hypot(mark.pos.x - x, mark.pos.z - z) > mark.halfWidth + 24 / plan.scale) return;
      this.actions.sound('accept');
      this.add(mark.d, tool === 'items' ? this.sideOf(mark, x, z) : undefined);
    });
    window.addEventListener('pointermove', (event) => this.carry(event));
    window.addEventListener('pointerup', () => this.drop());
    window.addEventListener('pointercancel', () => this.letGo());
    strip.canvas.addEventListener('dblclick', (event) => {
      const { bench, tool } = this, point = at(event, strip.canvas);
      if ((tool !== 'heights' && tool !== 'widths') || strip.gripAt(bench, tool, point) >= 0) return;
      this.actions.sound('accept');
      this.add(strip.read(bench, point).d);
    });
    plan.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      plan.zoom(WHEEL_STEP ** -event.deltaY, at(event, plan.canvas));
    }, { passive: false });
    window.addEventListener('keydown', (event) => {
      if (this.root.hidden || this.entry.editing || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      this.travel(key === 'y' || event.shiftKey ? 1 : -1);
    });
  }

  /** El ratón se ha movido con algo cogido. */
  private pull([px, py]: readonly [number, number]): void {
    const { drag, bench, plan, strip, tool } = this;
    if (!drag) return;
    const dx = px - drag.x, dy = py - drag.y;
    drag.x = px;
    drag.y = py;
    if (drag.from === 'view') {
      plan.pan(dx, dy);
      return;
    }
    if (drag.lean) {
      // Se sigue por el mismo tramo aunque otro pase cerca.
      const now = bench.leanGrips(bench.index).find(({ side, part }) => side === drag.lean!.side && part === drag.lean!.part) ?? drag.lean, { x, z } = plan.toPlan([px, py]);
      bench.pullLean(drag.lean, drag.from === 'strip' ? strip.read(bench, [px, py]).d : bench.under(x, z, now.d).d);
    } else if (drag.from === 'strip' && tool === 'corners') {
      // Lo alto que se lleve es el peralte de la curva, a un lado o al otro según hacia dónde gire.
      const { value } = strip.read(bench, [px, py]), { index } = bench, way = Math.sign(bench.nearest(bench.place).tilt) || Math.sign(value);
      if (dy !== 0) bench.edit(`bank ${index}`, ({ corners }) => { Object.assign(corners[index], { bank: Math.max(0, value * way), firm: true }); });
    } else if (drag.from === 'strip') {
      const { d, value } = strip.read(bench, [px, py]), { index } = bench;
      bench.moveTo(d, (sketch) => {
        if (tool === 'heights') sketch.heights[index].y = value;
        else sketch.widths[index].half = value;
      });
    } else if (tool === 'corners') {
      const { x, z } = bench.sketch.corners[bench.index];
      bench.moveCorner(x + dx / plan.scale, z + dy / plan.scale);
    } else {
      const { x, z } = plan.toPlan([px, py]), mark = bench.under(x, z, tool === 'course' ? 0 : bench.place);
      if (tool === 'course') bench.moveStart(mark.d);
      else bench.moveTo(mark.d, tool === 'items' ? ({ items }) => { this.across(items[bench.index], this.sideOf(mark, x, z, items[bench.index].lateral)); } : undefined);
    }
    this.refresh();
  }

  // Menús.

  /** Las filas de una herramienta: elegirla, elegir qué se toca, sus valores y lo que se puede hacer con ello. */
  private rowsOf(tool: Tool): MenuRow[] {
    const { one } = TOOLS.find((entry) => entry.tool === tool)!, none = (): boolean => this.bench.index < 0;
    const first: MenuRow = {
      label: 'Editing', change: (d) => this.turnTo(cycled(TOOLS.map((entry) => entry.tool), tool, d)),
      tiles: { list: TOOLS, now: () => TOOLS.findIndex((entry) => entry.tool === tool), pick: (k) => this.turnTo(TOOLS[k].tool) },
    };
    const last: MenuRow[] = [
      { label: 'Test drive', accept: () => this.tryOut(), note: () => 'Starts a little before what you are editing' },
      { label: 'Ship', value: this.actions.ship.name, change: (d) => { this.actions.ship.step(d); this.menus[tool].refresh(); }, accept: () => this.actions.ship.pick(), opens: true },
      { label: 'Undo', accept: () => this.travel(-1), hidden: () => !this.bench.undoable },
      { label: 'Redo', accept: () => this.travel(1), hidden: () => !this.bench.redoable },
      { label: 'Done', accept: () => this.leave() },
    ];
    const pick: MenuRow = {
      label: one, hidden: none, change: (d) => { this.bench.step(d); this.show(); },
      value: () => { const { bench } = this, order = bench.order(bench.layer), kind = bench.layer === 'pieces' ? `${NAMES[bench.sketch.pieces[bench.index].kind]}, ` : bench.layer === 'items' ? `${NAMES[bench.sketch.items[bench.index].kind]}, ` : ''; return `${kind}${order.indexOf(bench.index) + 1} of ${order.length}`; },
    };
    const place: MenuRow = { label: 'Distance from start', hidden: none, value: () => kilometres(this.bench.place), change: (d) => { this.bench.walk(d, STRIDE); this.show(); } };
    const drop = (label: string, hidden = none): MenuRow => ({ label, hidden, accept: () => this.remove() });
    switch (tool) {
      case 'corners': return [first, pick, ...this.cornerRows(), ...last];
      case 'heights': return [
        first, pick, { ...this.number('Height', LIMITS.y, 50, metres, ({ heights }, i) => heights[i].y, ({ heights }, i, y) => { heights[i].y = y; }), note: () => this.slant() }, place,
        { label: 'Add a point', accept: () => this.add() }, drop('Remove this point'),
        { label: 'Make it all flat', hidden: none, accept: () => { this.bench.settle(); this.set('', (sketch) => { sketch.heights = [{ ...sketch.start, y: this.average(sketch.heights.map(({ y }) => y)) }]; }); this.turnTo(tool); } }, ...last,
      ];
      case 'widths': return [
        first, pick, this.number('Width', LIMITS.half, 20, (half) => metres(half * 2), ({ widths }, i) => widths[i].half, ({ widths }, i, half) => { widths[i].half = half; }), place,
        { label: 'Add a point', accept: () => this.add() }, drop('Remove this point'),
        { label: 'Same width everywhere', hidden: none, accept: () => { const { half } = this.bench.sketch.widths[this.bench.index]; this.set('', (sketch) => { sketch.widths = [{ ...sketch.start, half }]; }); this.turnTo(tool); } }, ...last,
      ];
      case 'pieces': return [
        first,
        {
          label: 'Add a piece', change: (d) => { this.newPiece = cycled(PIECE_KINDS, this.newPiece, d); }, accept: () => this.add(),
          tiles: { list: PIECE_TILES, now: () => PIECE_KINDS.indexOf(this.newPiece), pick: (k) => { this.newPiece = PIECE_KINDS[k]; }, grab: (k, event) => this.pickUp(PIECE_KINDS[k], event) },
        },
        pick, ...this.pieceRows(place), drop('Remove this piece'), ...last,
      ];
      case 'items': return [
        first,
        {
          label: 'Add to the road', change: (d) => { this.newItem = cycled(ITEM_KINDS, this.newItem, d); }, accept: () => this.add(),
          tiles: { list: ITEM_TILES, now: () => ITEM_KINDS.indexOf(this.newItem), pick: (k) => { this.newItem = ITEM_KINDS[k]; }, grab: (k, event) => this.pickUp(ITEM_KINDS[k], event) },
        },
        pick, place,
        this.number('Across the road', () => { const { room } = this.bench.compiled.fit(this.item); return [-room, room]; }, 40, (lateral) => (Math.abs(lateral) < 5 ? 'Middle' : `${metres(Math.abs(lateral))} ${lateral > 0 ? 'left' : 'right'}`), ({ items }, i) => this.bench.compiled.fit(items[i]).lateral, ({ items }, i, lateral) => { items[i].lateral = lateral; }, undefined, -1),
        this.number('Length', () => lengthRange(this.item.kind) ?? [0, 0], 100, metres, ({ items }, i) => items[i].length, ({ items }, i, length) => { items[i].length = length; }, () => this.item.kind === 'boost' || this.item.kind === 'leap'),
        this.number('Width', () => { const { half, room } = this.bench.compiled.fit(this.item); return [LIMITS.spot[0], half + room]; }, 10, (half) => metres(half * 2), ({ items }, i) => this.bench.compiled.fit(items[i]).half, ({ items }, i, half) => { items[i].half = half; }),
        {
          label: 'Shortcut', hidden: () => this.bench.index < 0 || this.item.kind !== 'leap', accept: () => this.cut(1), opens: true, change: (d) => this.cut(d),
          value: () => { const landing = this.bench.leapOf(this.bench.index)?.landing; return !this.bench.settled ? 'Checking…' : !landing ? 'None' : landing.most ? `${landing.kmh} to ${landing.most} km/h` : `From ${landing.kmh} km/h`; },
          note: () => (this.lost === this.bench.place ? 'No corner here can be cut in the air' : 'Moves it to the next corner you can cut'),
        },
        drop('Remove this one'), ...last,
      ];
      default: return [first, ...this.courseRows(), ...last];
    }
  }

  private get item(): Item { return this.bench.sketch.items[this.bench.index]; }
  private average(list: readonly number[]): number { return Math.round(list.reduce((sum, value) => sum + value, 0) / list.length); }

  /** Fila con una medida de lo que hay cogido. @param toRight -1 si el valor crece hacia la izquierda; @param from desde qué valor se cambia, si no es del que hay puesto */
  private number(label: string, range: Range | (() => Range), step: number, text: (value: number) => string, read: (sketch: Sketch, index: number) => number, write: (sketch: Sketch, index: number, value: number) => void, hidden?: () => boolean, toRight = 1, from: (value: number, direction: number) => number = (value) => value): MenuRow {
    return {
      label, hidden: () => this.bench.index < 0 || (hidden?.() ?? false), value: () => text(read(this.bench.sketch, this.bench.index)),
      change: (d) => {
        const { bench } = this, { index } = bench, now = from(read(bench.sketch, index), d), jump = Math.abs(now) > step * 40 ? step * 2 : step;
        this.set(`${label} ${index}`, (sketch) => write(sketch, index, Workbench.nudge(now, d * toRight, jump, typeof range === 'function' ? range() : range)));
      },
    };
  }

  private cornerRows(): MenuRow[] {
    return [
      this.number('Radius', LIMITS.radius, 50, (radius) => { const { radii } = this.bench.compiled, fits = radii[this.bench.index]; return fits < radius - 10 ? `${metres(radius)}, ${Math.round(fits / 10)} fit` : metres(radius); }, ({ corners }, i) => corners[i].radius, ({ corners }, i, radius) => { corners[i].radius = radius; }, undefined, 1, (radius, d) => (d < 0 ? Math.min(radius, this.bench.compiled.radii[this.bench.index]) : radius)),
      {
        label: 'Banking', value: () => { const { bank } = this.bench.sketch.corners[this.bench.index]; return bank === null ? 'As the course' : degrees(bank); },
        note: () => { const { sketch, index } = this.bench, { bank } = sketch.corners[index], leans = this.leaning; return Math.abs(leans - (bank ?? sketch.bank)) > DEGREE * 1.5 ? `It leans ${degrees(leans)} here` : ''; },
        change: (d) => {
          const { bench } = this, { index } = bench, { bank } = bench.sketch.corners[index];
          // Se parte de lo que se inclina ahora. Un paso por debajo de cero vuelve a llevar el de toda la pista.
          const next = bank === null ? Math.max(0, Math.round(this.leaning / BANK_STEP) + d) * BANK_STEP : bank + d * BANK_STEP;
          this.set(`bank ${index}`, ({ corners }) => { Object.assign(corners[index], next < -0.01 ? { bank: null } : { bank: Math.min(next, LIMITS.bank[1]), firm: true }); });
        },
      },
      ...this.leanRows('before', 'Banking starts', 'Tilts over'), ...this.leanRows('after', 'Banking ends', 'Levels over'),
      { label: 'Add a corner', accept: () => this.add(), note: () => 'Halfway to the next one' },
      { label: 'Add a chicane', accept: () => { this.bench.addChicane(); this.show(); }, note: () => 'On the way to the next one' },
      { label: 'Remove this corner', hidden: () => this.bench.sketch.corners.length <= LIMITS.corners[0], accept: () => this.remove() },
    ];
  }

  /** Por una de las rectas de una curva: cuánto se mantiene su peralte y en cuánto se endereza. */
  private leanRows(side: LeanSide, reach: string, over: string): MenuRow[] {
    const lean = (): Leaning | null => (this.bench.index < 0 ? null : this.bench.compiled.leans[this.bench.index][side]);
    return [
      {
        label: reach, hidden: () => !lean(), value: () => { const now = lean(); return now?.on ? `${metres(now.hold)} ${side}` : 'As usual'; },
        note: () => { const now = lean(); return !now || now.room === null ? 'The next corner is too close to carry it' : !now.on ? (side === 'before' ? 'Just before the corner' : 'Just after the corner') : now.hold > now.room - 20 ? 'As far as it can go' : ''; },
        change: (d) => {
          const now = lean();
          if (!now || now.room === null || (!now.on && d < 0)) return;
          // Un paso por debajo de cero deja de alargarse.
          this.bench.holdLean(side, now.on ? (now.hold < 1 && d < 0 ? null : Workbench.nudge(now.hold, d, HOLD_STEP, [0, now.room])) : Math.min(FIRST_HOLD, now.room));
          this.refresh();
        },
      },
      {
        label: over, hidden: () => !lean()?.on, value: () => metres(lean()?.ease ?? 0),
        note: () => { const now = lean(); return now?.sharp ? 'So sharp that fast ships may fly off' : 'Good at any speed'; },
        change: (d) => { this.bench.easeLean(side, Workbench.nudge(lean()?.ease ?? 0, d, HOLD_STEP, LIMITS.ease)); this.refresh(); },
      },
    ];
  }

  /** Lo que se inclina de verdad la curva que hay cogida, en radianes. */
  private get leaning(): number { return Math.abs(this.bench.nearest(this.bench.place).tilt); }

  /** Lo que hace una cuesta donde la calzada va inclinada: girar. */
  private slant(): string {
    const { bench } = this, slant = bench.index < 0 ? null : bench.slant(bench.place), side = (way: number): string => (way > 0 ? 'left' : 'right');
    if (!slant) return '';
    const { tilt, radius } = slant;
    return radius ? `The road leans here, so this slope also turns ${side(radius)}, like a corner with a ${metres(Math.abs(radius))} radius` : `The road leans ${degrees(Math.abs(tilt))} here: a crest turns ${side(tilt)}, a dip turns ${side(-tilt)}`;
  }

  private pieceRows(place: MenuRow): MenuRow[] {
    const kind = (): PieceKind | null => (this.bench.index >= 0 && this.bench.layer === 'pieces' ? this.bench.sketch.pieces[this.bench.index].kind : null), not = (...kinds: PieceKind[]) => (): boolean => !kinds.includes(kind() as PieceKind);
    /** Una medida que solo tiene una clase de pieza. */
    const of = <K extends string>(label: string, key: K, range: Range | (() => Range), step: number, text: (value: number) => string, ...kinds: PieceKind[]): MenuRow =>
      this.number(label, range, step, text, ({ pieces }, i) => (pieces[i] as unknown as Record<K, number>)[key] ?? 0, ({ pieces }, i, value) => { Object.assign(pieces[i], { [key]: value }); }, not(...kinds));
    const twist = (): Twist | null => { const piece = kind() === 'twist' ? this.bench.sketch.pieces[this.bench.index] : null; return piece?.kind === 'twist' ? piece : null; };
    return [
      place,
      of('Length', 'length', () => lengthRange(kind() ?? 'open') ?? [0, 0], 100, metres, 'tube', 'cylinder', 'half pipe', 'tunnel', 'open'),
      of('Width', 'half', () => { const piece = this.bench.sketch.pieces[this.bench.index]; return isRound(piece) ? roundRange(piece.kind) : [0, 0]; }, 20, (half) => metres(half * 2), 'tube', 'cylinder', 'half pipe'),
      of('Radius', 'radius', LIMITS.loop, 50, metres, 'loop'),
      {
        label: 'Exit', hidden: not('loop'),
        value: () => { const piece = this.bench.sketch.pieces[this.bench.index]; return piece?.kind === 'loop' ? `${metres(Math.abs(piece.shift))} ${piece.shift > 0 ? 'left' : 'right'}` : ''; },
        change: (d) => {
          const { index } = this.bench;
          this.set(`Exit ${index}`, ({ pieces }) => {
            const piece = pieces[index];
            if (piece.kind !== 'loop') return;
            const next = Math.round(piece.shift / 100 - d) * 100;
            // Por en medio, la salida quedaría encima de la entrada: se pasa al otro lado.
            piece.shift = Math.abs(next) < LEAST_SHIFT ? -Math.sign(piece.shift) * LEAST_SHIFT : next;
          });
        },
      },
      {
        label: 'Twist', hidden: not('twist'), value: () => `${Math.abs(twist()?.turn ?? 0)}°`,
        note: () => { const piece = twist(); return piece ? postureOf(Math.abs(piece.turn)) : ''; },
        change: (d) => this.twist('Twist', (piece) => { piece.turn = Math.sign(piece.turn) * Workbench.nudge(Math.abs(piece.turn), d, TURN_STEP, [TURN_STEP, LIMITS.turn[1]]); }),
      },
      { label: 'Direction', hidden: not('twist'), value: () => ((twist()?.turn ?? 0) > 0 ? 'To the left' : 'To the right'), change: () => this.twist('', (piece) => { piece.turn = -piece.turn; }) },
      { label: 'Comes out', hidden: not('twist'), value: () => (twist()?.on ? 'Rolling on' : 'Rolling back'), change: () => this.twist('', (piece) => { piece.on = !piece.on; }) },
      {
        label: 'Stays twisted', hidden: () => { const piece = twist(); return !piece || holdOf({ ...piece, hold: 1 }) === 0; }, value: () => metres(twist()?.hold ?? 0),
        change: (d) => this.twist('Stays twisted', (piece) => { piece.hold = Workbench.nudge(piece.hold, d, 100, LIMITS.hold); }),
      },
      {
        ...of('Twist length', 'length', () => { const piece = twist(); return piece ? [leastTwist(piece), LIMITS.twist[1]] : LIMITS.twist; }, 100, metres, 'twist'),
        note: () => { const piece = twist(); return !piece ? '' : isSharp(piece, this.bench.compiled.halfAt(this.bench.place + piece.length / 2)) ? 'So sharp that fast ships may fly off' : 'Good at any speed'; },
      },
      of('Ramp height', 'rise', LIMITS.rise, 10, metres, 'jump', 'gap'),
      of('Landing drop', 'drop', LIMITS.drop, 50, metres, 'jump', 'gap'),
      { label: 'Behind the ramp', hidden: not('jump', 'gap'), value: () => (kind() === 'gap' ? 'Nothing, fly over' : 'Road'), change: () => this.bench.hollow() },
      {
        ...of('Gap length', 'length', LIMITS.gap, 100, metres, 'gap'),
        note: () => { const speed = this.bench.speedOf(this.bench.index); return speed === undefined ? 'Checking how fast you must go…' : speed === null ? 'Nobody can fly over it' : speed <= EASY ? 'Any speed clears it' : `Clears from ${speed} km/h`; },
      },
    ];
  }

  /** Cambia la carretera retorcida que hay cogida. */
  private twist(label: string, change: (piece: Twist) => void): void {
    const { index, compiled } = this.bench;
    this.set(label && `${label} ${index}`, (sketch) => turnTwist(sketch, compiled, index, change));
  }

  private courseRows(): MenuRow[] {
    const sketch = (): Sketch => this.bench.sketch, music = Object.keys(MUSIC_NAMES) as RaceTheme[];
    return [
      {
        label: 'Name', value: () => (this.entry.editing ? this.entry.shown : sketch().name), note: () => 'Select it to type your own',
        change: () => this.set('name', (s) => { s.name = nameFor(s.place, Math.random); }), accept: () => this.entry.open(sketch().name), opens: true,
      },
      { label: 'Setting', value: () => TRAIT_NAMES.place.values[PLACES.indexOf(sketch().place)], change: (d) => this.set('place', (s) => { s.place = cycled(PLACES, s.place, d); }) },
      { label: 'Music', value: () => MUSIC_NAMES[sketch().music], change: (d) => this.set('music', (s) => { s.music = cycled(music, s.music, d); }) },
      { label: 'Colour', value: () => `${NEONS.findIndex((neon) => neon === sketch().neon) + 1} of ${NEONS.length}`, chip: () => hex(sketch().neon), change: (d) => this.set('neon', (s) => { s.neon = cycled<number>(NEONS, s.neon, d); }) },
      { label: 'Banking', value: () => degrees(sketch().bank), change: (d) => this.set('bank', (s) => { s.bank = Workbench.nudge(s.bank, d, BANK_STEP, LIMITS.bank); }) },
      {
        label: 'Boost pads', value: () => { const count = sketch().items.filter(({ kind }) => kind === 'boost').length, { pads } = this.spread; return pads ? `${nameOf('pads', pads)}: ${count}` : String(count); },
        note: () => 'Lays them all again. Undo brings yours back', change: (d) => this.layBoosts(cycled(TRAITS.pads, this.spread.pads ?? 'normal', this.spread.pads ? d : 0), this.spread.chain),
      },
      { label: 'Boost chains', value: () => nameOf('chain', this.spread.chain), hidden: () => this.spread.pads === null || this.spread.pads === 'none', change: (d) => this.layBoosts(this.spread.pads ?? 'normal', cycled(TRAITS.chain, this.spread.chain, d)) },
      {
        label: 'Energy zones', value: () => String(this.bench.zones), note: () => 'Lays them all again. Undo brings yours back',
        change: (d) => { const { zones } = this.bench, next = Math.max(0, d > 0 ? Math.max(zones, Math.min(zones + 1, MOST_ZONES)) : Math.min(zones - 1, MOST_ZONES)); if (next !== zones) this.layEnergy(next, this.spread.width ?? 'normal'); },
      },
      { label: 'Energy width', value: () => (this.spread.width ? nameOf('pitWidth', this.spread.width) : 'As it is'), hidden: () => this.bench.zones === 0, change: (d) => this.layEnergy(this.bench.zones, cycled(TRAITS.pitWidth, this.spread.width ?? 'normal', this.spread.width ? d : 0)) },
      { label: 'Move the start line', value: () => '', change: (d) => { this.bench.moveStart(d * STRIDE); this.refresh(); } },
    ];
  }

  /** Lleva la banda de salto que hay cogida a la siguiente curva que se pueda atajar, o a la anterior. */
  private cut(direction: number): void {
    this.lost = this.bench.aim(direction) ? -1 : this.bench.place;
    this.show();
  }
  /** Reparte los turbos por toda la vuelta. */
  private layBoosts(pads: Traits['pads'], chain: Traits['chain']): void {
    Object.assign(this.spread, { pads, chain });
    this.bench.layPads(pads, chain);
    this.refresh();
  }
  /** Y las zonas de recarga. */
  private layEnergy(zones: number, width: Traits['pitWidth']): void {
    this.spread.width = width;
    this.bench.layPits(zones, width);
    this.refresh();
  }

  // Lo que se ve.

  /** Tras cambiar lo que hay cogido: que se vea en la planta. */
  private show(): void {
    const { bench, tool, plan } = this;
    if (tool === 'course' || bench.index >= 0) plan.reveal(plan.gripOf(bench, tool, tool === 'course' ? 0 : bench.index));
    this.refresh();
  }

  private refresh(): void {
    const { bench, tool, root } = this;
    const { sketch } = bench, { theme } = SETTINGS[sketch.place];
    root.style.setProperty('--neon', hex(sketch.neon));
    root.style.setProperty('--sky', hex(theme.skyHorizon));
    this.title.textContent = sketch.name;
    this.menus[tool].refresh();
    this.hint.innerHTML = `<span>${TOOLS.find((entry) => entry.tool === tool)!.hint}</span><span><kbd class="key">LB</kbd><kbd class="key">RB</kbd> Next one <kbd class="key">Right stick</kbd> Move it <kbd class="key">LT</kbd><kbd class="key">RT</kbd> Zoom <kbd class="key">X</kbd> Undo <kbd class="key">Y</kbd> Test drive <kbd class="b">B</kbd> Done</span>`;
    this.report();
  }

  /** Cómo está la pista: lo que mide, lo que han dicho los pilotos de pruebas y lo que se ve mal. */
  private report(): void {
    const { bench, state } = this, line = (text: string, className: string): HTMLElement => Object.assign(document.createElement('p'), { textContent: text, className });
    const { warnings, kmh, proven, track } = bench, lines = [line(kilometres(track.length), 'length')];
    if (kmh !== null) lines.push(line(`Test pilots: ${Math.round(kmh)} km/h average`, 'good'));
    else if (!proven) lines.push(line('Test pilots on their way…', 'wait'));
    const said = new Map<string, number>();
    for (const { text } of warnings) said.set(text, (said.get(text) ?? 0) + 1);
    for (const [text, times] of said) lines.push(line(times > 1 ? `${text} (${times} places)` : text, 'bad'));
    if (this.said.text) lines.push(line(this.said.text, 'said'));
    if (this.failed) lines.push(line('The browser would not save this course: save it to a file', 'bad'));
    state.replaceChildren(...lines);
  }

  private save(): void {
    const { bench, id } = this;
    if (!this.unsaved && this.kept === bench.changes) return;
    this.failed = !keepOwn(id, bench.sketch, bench.kmh);
    this.unsaved = false;
    this.kept = bench.changes;
  }

  /** Una llamada por fotograma. */
  draw(seconds: number): void {
    const { bench, tool, model } = this, neon = hex(bench.sketch.neon), done = bench.update();
    if (done === 'rebuilt') {
      this.shape = buildModel(bench.track);
      this.unsaved = true;
      // Los atajos de las bandas de salto no se saben hasta que se ha rehecho la pista.
      this.menus[tool].refresh();
    } else if (done === 'flown') this.menus[tool].refresh();
    else if (done === 'tested') {
      // Se guarda cuando se deja de tocar, con la opinión de los pilotos.
      this.unsaved ||= findOwn(this.id)?.kmh !== bench.kmh;
      this.save();
    }
    this.now = seconds;
    const over = this.said.text !== '' && seconds > this.said.until;
    if (over) this.said.text = '';
    if (done || over) this.report();
    this.plan.draw(bench, tool, neon, seconds);
    this.strip.draw(bench, tool, neon, this.drag?.from === 'strip');
    fitCanvas(model);
    drawModel(model, this.shape, 0.5 + seconds * TURN_RATE, bench.sketch.neon);
  }
}
