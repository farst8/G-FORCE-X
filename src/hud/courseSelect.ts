import type { CourseSpec } from '../game/courses';
import { COURSES, findCourse } from '../game/courses';
import { favourites, isFavourite, toggleFavourite } from '../game/favourites';
import { codeOf, generatedCourse } from '../game/generatedCourses';
import type { GeneratorLog } from '../game/generatorLog';
import { marksOf } from '../game/marks';
import { originalCourses, originalIndexOf } from '../game/originalCourses';
import { inForce } from '../game/originalOptions';
import { ownCourses, ownIdOf, ownSpec } from '../game/ownCourses';
import type { Plan } from '../game/modes';
import { formatTime } from '../game/records';
import type { Settings } from '../game/settings';
import { GHOSTS } from '../game/settings';
import type { Buttons } from '../input/inputManager';
import { RULES } from '../physics/rules';
import { DIFFICULTIES } from '../race/difficulty';
import { drawModel, fitCanvas, modelOf } from './courseArt';
import { recordFacts } from './courseFacts';
import './courses.css';
import { courseHeading } from './crests';
import { FavouriteStar, STAR_HINT, lightStar, makeStar } from './favouriteStar';
import { ORIGINALS } from './originalScreen';
import { hex } from './shipCard';
import { byTouch, pointAt, reveal } from './touchMode';

export interface CourseActions {
  readonly race: (course: CourseSpec) => void;
  /** A la pantalla anterior. */
  readonly back: () => void;
  readonly help: () => void;
  /** Se ha cambiado algún ajuste. */
  readonly changed: () => void;
  readonly sound: (sound: 'move' | 'accept') => void;
}
/** Al final de la lista, detrás de las pistas, están las originales, si hay pistas del cartucho cargadas, el generador y las propias. */
export interface SelectActions extends CourseActions {
  readonly originals: () => void;
  readonly generate: () => void;
  readonly own: () => void;
}

/** Entrada de la lista que lleva a otra pantalla en vez de a una pista. */
interface Door {
  readonly name: string;
  readonly neon: number;
  readonly about: string;
  readonly sign: string;
  readonly open: () => void;
  /** ¿Es de ahí la pista con la que se empieza? */
  readonly holds: (course: CourseSpec) => boolean;
  /** La que se enseña mientras se señala; nula si no hay ninguna. */
  readonly course: () => CourseSpec | null;
  readonly facts: (course: CourseSpec | null) => ReadonlyArray<readonly [string, string]>;
}

const GENERATOR = { name: 'Course Generator', neon: 0x3cffc8, about: 'A new course every time, or one the way you want it. Each has a code to share' } as const;
const OWN = { name: 'My Courses', neon: 0xffc61a, about: 'Make your own: start from a generated course and change whatever you like' } as const;

/** Las dos listas: todas las pistas, con las entradas a las demás pantallas debajo, o solo las favoritas, sean de donde sean. */
type Shelf = 'all' | 'favourites';
/** Una fila de la lista. La pista no se busca hasta que se señala: hay que construirla para enseñarla. */
interface Entry {
  readonly name: string;
  readonly neon: number;
  readonly sign: string;
  /** El número de la pista; nulo si es la entrada a otra pantalla. */
  readonly id: string | null;
  readonly door: Door | null;
  readonly course: () => CourseSpec | null;
  readonly element: HTMLElement;
  readonly star: HTMLElement | null;
}
/** De dónde es una favorita que no es de las nuestras: la misma señal que lleva la entrada a su pantalla. */
const SIGNS = { original: '◆', generated: '✦', own: '✎' } as const;
const FAVOURITES = { name: 'Favourites', neon: 0xffc61a } as const;

const TURN_RATE = 0.22;
/** Segundos que tarda en trazarse la maqueta al cambiar de pista. */
const SWEEP = 0.7;

/** Elección de pista: la lista, la maqueta girando de la que se señala y sus marcas. No carga ninguna hasta que se escoge. */
export class CourseSelect {
  private readonly root = document.createElement('div');
  private readonly model = document.createElement('canvas');
  private entries: readonly Entry[] = [];
  private readonly list = document.createElement('div');
  /** Las pistas, que se desplazan si no caben todas. Las entradas a otras pantallas van debajo, siempre a la vista. */
  private readonly tracks = document.createElement('div');
  private readonly gates = document.createElement('div');
  private readonly tabs: Readonly<Record<Shelf, HTMLElement>>;
  /** Lo que hace el botón de aceptar, en la ayuda de abajo. */
  private readonly verb: HTMLElement;
  private readonly name = document.createElement('h1');
  private readonly star: FavouriteStar;
  private readonly about = document.createElement('p');
  private readonly facts = document.createElement('dl');
  private readonly option = document.createElement('div');
  private readonly courses: readonly CourseSpec[];
  private readonly doors: readonly Door[];
  /** La última pista original que se ha corrido, o la primera. */
  private original = 0;
  private shelf: Shelf = 'all';
  private index: number;
  /** Por dónde se iba en la lista que no se ve. */
  private other = 0;
  private held: { readonly id: string; readonly spec: CourseSpec } | null = null;
  private plan: Plan = { mode: 'race', players: 1 };
  private since = 0;

  /** @param chosen pista en la que se empieza; puede ser una que no está en la lista, generada o propia */
  constructor(container: HTMLElement, chosen: CourseSpec, private readonly log: GeneratorLog, private readonly settings: Settings, private readonly actions: SelectActions) {
    this.doors = [
      {
        ...ORIGINALS, sign: SIGNS.original, open: () => this.actions.originals(), holds: ({ id }) => originalIndexOf(id) !== null, course: () => originalCourses()[this.original] ?? null,
        facts: () => [['Courses', String(originalCourses().length)]],
      },
      { ...GENERATOR, sign: SIGNS.generated, open: () => this.actions.generate(), holds: ({ code }) => code !== undefined, course: () => generatedCourse(this.log.code), facts: (last) => [['Last course', last?.name ?? ''], ['Code', last?.code ?? '']] },
      {
        ...OWN, sign: SIGNS.own, open: () => this.actions.own(), holds: ({ id }) => ownIdOf(id) !== null, course: () => { const [own] = ownCourses(); return own ? ownSpec(own) : null; },
        facts: (last) => [['Courses', String(ownCourses().length)], ...(last ? [['Last one', last.name] as const] : [])],
      },
    ];
    const behind = this.offered.findIndex((door) => door.holds(chosen));
    this.courses = COURSES.some(({ id }) => id === chosen.id) || behind >= 0 ? COURSES : [...COURSES, chosen];
    this.index = behind >= 0 ? this.courses.length + behind : this.courses.findIndex(({ id }) => id === chosen.id);
    this.original = originalIndexOf(chosen.id) ?? 0;
    const make = (tag: string, className: string): HTMLElement => Object.assign(document.createElement(tag), { className });
    this.root.className = 'courses';
    this.root.hidden = true;
    const { list, tracks, gates } = this, sheet = make('section', 'sheet'), hint = make('p', 'hint');
    list.className = 'list';
    tracks.className = 'tracks';
    tracks.addEventListener('scroll', () => this.fade(), { passive: true });
    gates.className = 'doors';
    const tab = (shelf: Shelf): HTMLElement => {
      const button = document.createElement('button');
      button.tabIndex = -1;
      button.addEventListener('click', () => this.turnTo(shelf));
      return button;
    };
    this.tabs = { all: tab('all'), favourites: tab('favourites') };
    const tabs = make('div', 'shelves');
    tabs.append(Object.assign(make('kbd', 'key'), { textContent: 'LB' }), this.tabs.all, this.tabs.favourites, Object.assign(make('kbd', 'key'), { textContent: 'RB' }));
    list.append(courseHeading(), tabs, tracks, gates);
    this.star = new FavouriteStar(this.name, actions.sound, () => this.mark());
    this.fill();
    this.option.className = 'option';
    const arrow = (text: string, name: string, d: number): HTMLElement => {
      const button = Object.assign(document.createElement('button'), { className: 'arrow', textContent: text, ariaLabel: name });
      button.tabIndex = -1;
      button.addEventListener('click', () => this.adjust(d));
      return button;
    };
    this.option.append(document.createElement('span'), arrow('‹', 'Previous', -1), document.createElement('b'), arrow('›', 'Next', 1));
    hint.innerHTML = `<kbd>A</kbd> <span></span> ${STAR_HINT} <kbd class="b">B</kbd> Ship <kbd class="key">Start</kbd> Controls`;
    this.verb = hint.querySelector('span') ?? hint;
    sheet.append(this.name, this.about, this.facts, this.option, hint);
    this.model.className = 'model';
    this.root.append(this.model, list, sheet);
    container.append(this.root);
  }

  /** @param last la última pista en la que se ha estado, si se viene de alguna */
  open(plan: Plan, last: string | null = null): void {
    this.plan = plan;
    this.original = originalIndexOf(last ?? '') ?? this.original;
    // Desde la última vez se han podido marcar en otra pantalla, o borrar.
    const { id, door } = this.entries[this.index] ?? {};
    this.held = null;
    this.fill();
    this.index = Math.max(0, id || door ? this.entries.findIndex((entry) => entry.id === id && entry.door === door) : Math.min(this.index, this.entries.length - 1));
    this.root.hidden = false;
    this.refresh();
    this.expose();
  }

  close(): void { this.root.hidden = true; }

  step(input: Buttons): void {
    if (input.wasPressed('cancel')) {
      this.actions.sound('move');
      this.actions.back();
      return;
    }
    if (input.wasPressed('pause')) {
      this.actions.help();
      return;
    }
    const turn = Number(input.wasPressed('next')) - Number(input.wasPressed('previous'));
    if (turn !== 0) {
      this.turnTo(this.shelf === 'all' ? 'favourites' : 'all');
      return;
    }
    if (input.wasPressed('favourite')) {
      this.star.toggle();
      return;
    }
    const down = Number(input.wasPressed('menuDown')) - Number(input.wasPressed('menuUp')), across = Number(input.wasPressed('menuRight')) - Number(input.wasPressed('menuLeft'));
    if (down !== 0 && this.entries.length > 0) this.select((this.index + down + this.entries.length) % this.entries.length);
    if (across !== 0) this.adjust(across);
    if (input.wasPressed('accept')) this.accept();
  }

  /** Lo que se hace con lo señalado. */
  get verbNow(): string { return this.door ? 'Open' : this.entries.length > 0 ? 'Race' : ''; }

  /** Las entradas que se ofrecen: la de las originales, solo con sus pistas cargadas. */
  private get offered(): readonly Door[] { return this.doors.filter(({ name }) => name !== ORIGINALS.name || originalCourses().length > 0); }
  private get door(): Door | null { return this.entries[this.index]?.door ?? null; }
  /** La señalada; con la entrada a otra pantalla, una de las de allí, si hay alguna. */
  private get course(): CourseSpec | null { return this.entries[this.index]?.course() ?? null; }

  /** Una favorita lista para enseñarla. Se guarda solo la última: hay que construirla, y ocupa. */
  private recall(id: string): CourseSpec {
    if (this.held?.id !== id) this.held = { id, spec: findCourse(id) };
    return this.held.spec;
  }

  /** Pone en la lista lo que le toca. */
  private fill(): void {
    const { shelf, tracks, gates } = this;
    this.entries = shelf === 'favourites'
      ? favourites().map(({ id, name, neon }, i) => this.entry(i, { name, neon, id, door: null, course: () => this.recall(id), sign: originalIndexOf(id) !== null ? SIGNS.original : codeOf(id) ? SIGNS.generated : ownIdOf(id) !== null ? SIGNS.own : '' }))
      : [
        ...this.courses.map((course, i) => this.entry(i, { name: course.name, neon: course.neon, id: course.id, door: null, course: () => course, sign: String(i + 1) })),
        ...this.offered.map((door, i) => this.entry(this.courses.length + i, { name: door.name, neon: door.neon, id: null, door, course: door.course, sign: door.sign })),
      ];
    const rows = (doors: boolean): HTMLElement[] => this.entries.filter(({ door }) => (door !== null) === doors).map(({ element }) => element);
    tracks.replaceChildren(...rows(false));
    gates.replaceChildren(...rows(true));
    gates.hidden = shelf === 'favourites';
    this.mark();
  }

  private entry(i: number, row: Omit<Entry, 'element' | 'star'>): Entry {
    const element = document.createElement('button');
    element.className = 'entry';
    element.tabIndex = -1;
    element.style.setProperty('--neon', hex(row.neon));
    element.append(Object.assign(document.createElement('i'), { textContent: row.sign }), Object.assign(document.createElement('span'), { textContent: row.name }));
    const { id, name, neon } = row, star = id === null ? null : makeStar(() => {
      this.actions.sound(toggleFavourite({ id, name, neon }) ? 'accept' : 'move');
      this.mark();
      this.refresh(false);
    });
    if (star) element.append(star);
    pointAt(element, { pointed: () => this.index === i, point: () => this.select(i), choose: () => this.accept() });
    return { ...row, element, star };
  }

  /** Enciende las estrellas de las marcadas y las cuenta. Una que se quita sigue en la lista de favoritas hasta que se sale de ella, por si ha sido sin querer. */
  private mark(): void {
    for (const { id, star } of this.entries) if (id !== null && star) lightStar(star, isFavourite(id));
    const { tabs, shelf } = this, count = favourites().length;
    tabs.all.textContent = 'All courses';
    tabs.favourites.textContent = `★ Favourites${count > 0 ? ` ${count}` : ''}`;
    for (const one of ['all', 'favourites'] as const) tabs[one].classList.toggle('lit', one === shelf);
  }

  /** Pasa a la otra lista, por donde se dejó. */
  private turnTo(shelf: Shelf): void {
    if (shelf === this.shelf) return;
    this.shelf = shelf;
    [this.index, this.other] = [this.other, this.index];
    this.fill();
    this.index = Math.max(0, Math.min(this.index, this.entries.length - 1));
    this.actions.sound('move');
    this.refresh();
    this.expose();
  }

  private select(i: number): void {
    if (i === this.index) return;
    this.index = i;
    this.actions.sound('move');
    this.refresh();
    this.expose();
  }

  /** Deja a la vista la señalada y las de al lado, que se vea que la lista sigue. En un teléfono se desplaza la lista entera. */
  private expose(): void {
    const entry = this.entries[this.index]?.element;
    if (entry) {
      if (!this.door) reveal(entry, entry.offsetHeight, this.tracks);
      reveal(entry, 0, this.list);
    }
    this.fade();
  }

  /** Difumina el borde por el que quedan pistas sin ver. */
  private fade(): void {
    const { tracks } = this, { scrollTop, scrollHeight, clientHeight } = tracks;
    tracks.classList.toggle('above', scrollTop > 2);
    tracks.classList.toggle('below', scrollTop + clientHeight < scrollHeight - 2);
  }

  private accept(): void {
    if (this.entries.length === 0) return;
    this.actions.sound('accept');
    const { door, course } = this;
    if (door) door.open();
    else if (course) this.actions.race(course);
  }

  /** Lo que se elige con izquierda y derecha: los rivales o, a solas, si se corre contra el fantasma. A distancia, los rivales se eligen en la sala. */
  private get choice(): { readonly label: string; readonly key: 'difficulty' | 'ghost'; readonly values: readonly string[] } | null {
    const { door, course } = this;
    if (door || !course || this.plan.online) return null;
    if (this.plan.mode !== 'trial') return { label: 'Rivals', key: 'difficulty', values: DIFFICULTIES.map(({ name }) => name) };
    const { best } = marksOf(course, RULES[inForce(this.settings).physics]).ghosts;
    return best ? { label: 'Ghost', key: 'ghost', values: [formatTime(best.steps), GHOSTS[1]] } : null;
  }

  private adjust(direction: number): void {
    const { choice, settings } = this;
    if (!choice) return;
    settings[choice.key] = (settings[choice.key] + direction + choice.values.length) % choice.values.length;
    this.actions.sound('move');
    this.actions.changed();
    this.refresh(false);
  }

  /** @param fresh es otra pista: su maqueta se traza desde el principio */
  private refresh(fresh = true): void {
    const { door, course, plan, choice, settings } = this, { name, about, neon } = door ?? course ?? { ...FAVOURITES, about: `None yet. ${byTouch() ? 'Tap the star of a course' : 'Point at a course and press Y or F, or click its star,'} to keep it here` };
    this.entries.forEach(({ element }, i) => element.classList.toggle('lit', i === this.index));
    this.root.style.setProperty('--neon', hex(neon));
    this.root.style.setProperty('--sky', hex(course?.theme.skyHorizon ?? 0x10203a));
    this.star.show(name, door ? null : course);
    this.about.textContent = about;
    const facts: Array<readonly [string, string]> = [...door?.facts(course) ?? []];
    if (!door && course) facts.push(['Length', `${modelOf(course).kilometres.toFixed(1)} km`], ...recordFacts(course, inForce(settings), plan.mode));
    this.model.hidden = course === null;
    this.facts.replaceChildren(...facts.map(([label, value]) => {
      const pair = document.createElement('div');
      pair.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
      return pair;
    }));
    this.verb.textContent = this.verbNow || 'Race';
    this.option.hidden = choice === null;
    if (choice) {
      const [label, , value] = this.option.children;
      label.textContent = choice.label;
      value.textContent = choice.values[settings[choice.key]];
    }
    if (fresh) this.since = performance.now() / 1000;
  }

  /** Una llamada por fotograma. */
  draw(seconds: number): void {
    const { course, door } = this;
    if (!course) return;
    fitCanvas(this.model);
    const shown = Math.min(1, (seconds - this.since) / SWEEP);
    drawModel(this.model, modelOf(course), 0.5 + seconds * TURN_RATE, (door ?? course).neon, 1 - (1 - shown) ** 2);
  }
}
