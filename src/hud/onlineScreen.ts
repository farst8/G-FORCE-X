import type { MenuSound } from '../audio/moments';
import { canShare, copyText, shareText } from '../game/copyText';
import type { CourseSpec } from '../game/courses';
import { findCourse } from '../game/courses';
import type { Online, OnlineStep } from '../game/online';
import { cleanRoomCode, isCrowdCode, isRoomCode } from '../game/online';
import { canKeep } from '../game/lentCourses';
import { hasOriginals } from '../game/originalOptions';
import { PHYSICS, SCENERIES, SCENERY_NOTES } from '../game/settings';
import type { Buttons } from '../input/inputManager';
import { clamp } from '../math/vec3';
import { ROOM_CODE_LENGTH } from '../net/meeting';
import type { Lobby } from '../net/lobby';
import { MOST_PLAYERS } from '../net/party';
import type { NetPilot, Terms, Whereabouts } from '../net/room';
import { cleanName } from '../net/room';
import { computeStats } from '../physics/machine';
import { DIFFICULTIES } from '../race/difficulty';
import { keyOf } from '../rendering/shipModel';
import type { Showroom, Slot } from '../rendering/showroom';
import { shipAt } from '../shipyard/fleet';
import { CodeEntry } from './codeEntry';
import { drawModel, fitCanvas, lengthOf, modelOf } from './courseArt';
import './courses.css';
import { CrowdList } from './crowdList';
import './cup.css';
import { LineEntry } from './lineEntry';
import { Menu } from './menu';
import './online.css';
import type { Paints } from './shipCard';
import { hex } from './shipCard';
import { dragToSpin } from './spin';
import { byTouch } from './touchMode';
import { typeBox } from './typeBox';

export interface OnlineActions {
  /** Al menú principal. */
  readonly back: () => void;
  /** De la sala, a elegir otra nave, a ajustar la que se lleva o a elegir otra pista. */
  readonly ships: () => void;
  readonly setup: () => void;
  readonly courses: () => void;
  /** Guardar con las propias la pista que ha traído el otro, y elegir el archivo del cartucho para tener las originales. */
  readonly keep: (course: string) => void;
  readonly originals: () => void;
  readonly help: () => void;
  /** Un aviso breve. */
  readonly tell: (text: string) => void;
  readonly sound: (sound: MenuSound) => void;
}

const TURN_RATE = 0.22;
/** Segundos que tarda en trazarse la maqueta al cambiar de pista. */
const SWEEP = 0.7;
/** Cada cuánto se pone al día lo que tarda un mensaje, en segundos. */
const PING_EVERY = 1;
/** Cuánto se nota la distancia, por lo que tarda un mensaje en llegar, en ms. */
const DISTANCES: ReadonlyArray<readonly [ms: number, text: string]> = [[45, 'very good'], [90, 'good'], [150, 'fair'], [Infinity, 'poor: the other ship will jump about']];

const TITLES: Record<OnlineStep, string> = {
  start: 'Race your friends', host: 'Your room code', seek: 'Looking for room', offer: 'Invite with a text', answer: 'Answer an invitation', room: '',
};
/** Qué hay que hacer en cada paso. */
const STEPS: Record<OnlineStep, readonly string[]> = {
  start: [
    'One of you creates a room and sends its code to the others, on WhatsApp or however you like. They type it, and that is all.',
  ],
  host: ['Send it to your friend, who has to choose “Join with a code”. Leave this screen open until they arrive.'],
  seek: ['Your friend’s game has to be waiting on the screen that shows the code.'],
  offer: ['Copy the invitation and send it to your friend.', 'They paste it into their game and get an answer for you.', 'Paste their answer here.'],
  answer: ['Paste the invitation you were sent.', 'Copy the answer and send it back.', 'When your friend pastes it, you are both in.'],
  room: [],
};
/** Lo mismo, en las salas de muchos. */
const CROWD_STEPS: Partial<Record<OnlineStep, string>> = { host: 'Opening a big room…', seek: 'Somebody has to be in the room already.' };
/** Por dónde van a hablarse, y qué se puede llegar a saber del otro. */
const DIRECTLY = 'There is no server: your two devices talk to each other directly. Because of that, each of you could find out the other one’s IP address.';
const BY_BRIDGE = 'Your two devices talk to each other directly, so each of you could find out the other one’s IP address. If your networks refuse that, a small bridge passes the race along.';
/** Y si son muchos. */
const BIG_ROOMS = `A big room takes up to ${MOST_PLAYERS} players. Everything goes through the bridge, nobody waits for anybody, and nobody can find out your address.`;
const PASTE_HELP = 'The browser will not let the game read it. Press Ctrl+V, or ⌘V on a Mac';
const PLACES: Record<Whereabouts, string> = { room: 'Not ready yet', ship: 'Choosing', race: 'Racing' };

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, textContent: text });

/** Contra quién se corre, además del otro. */
const rivalsOf = (terms: Terms | undefined): string => (terms?.rivals ? DIFFICULTIES[terms.difficulty].name : 'None');

const cleanAddress = (text: string): string => text.replace(/[^\d.]/g, '').slice(0, 15);

/** Sitio de la nave en la ficha: a la derecha de lo que se lee, en tanto por uno del ancho y del alto. */
const SHIP_PLACE = { x: 0.68, y: 0.56, width: 0.6, height: 1.25 } as const;

/** La ficha de un jugador de la sala, con su nave dentro. La nave se dibuja en el lienzo del hangar, que queda detrás de las dos fichas. */
class PilotCard {
  readonly element = make('article', 'pilot');
  private readonly name = make('h3');
  private readonly ship = make('p', 'ship');
  private readonly state = make('p', 'state');
  private drawn = '';

  constructor(private readonly paints: Paints, private readonly showroom: Showroom, private readonly player: number) {
    this.element.append(this.name, this.ship, this.state);
    dragToSpin(this.element, showroom, player);
  }

  /** El hangar enseña otras naves en ese lienzo: al volver hay que poner otra vez la de cada uno. */
  forget(): void { this.drawn = ''; }

  /** Su trozo de pantalla. */
  get slot(): Slot {
    const { left, top, width, height } = this.element.getBoundingClientRect();
    return { left, top, width, height, x: left + width * SHIP_PLACE.x, y: top + height * SHIP_PLACE.y, size: Math.min(width * SHIP_PLACE.width, height * SHIP_PLACE.height) };
  }

  show(name: string, pilot: NetPilot | null, state: string, ready: boolean): void {
    this.name.textContent = name;
    this.state.textContent = state;
    // Al decir que se está listo, un fogonazo, como al elegir nave en el hangar.
    if (ready && !this.element.classList.contains('ready')) this.showroom.ignite(this.player);
    this.element.classList.toggle('ready', ready);
    if (!pilot) return;
    const { ship, livery, engine } = pilot, key = `${ship}.${livery}.${keyOf(ship)}`;
    this.ship.textContent = `${shipAt(ship).name}, engine ${Math.round(engine * 100)}% top speed`;
    this.element.style.setProperty('--paint', hex(this.paints.of({ ship, livery }).accent));
    if (key === this.drawn) return;
    this.showroom.show(this.player, { ship, livery }, computeStats(shipAt(ship), engine), !this.drawn.startsWith(`${ship}.`));
    this.drawn = key;
  }
}

/** Quedar con alguien para correr a distancia, y la sala en la que se está con él. */
export class OnlineScreen {
  private readonly root = make('div', 'courses cup online');
  private readonly heading = make('h2', '', 'Online');
  private readonly menus: Record<OnlineStep, Menu>;
  private readonly version = make('p', 'version');
  /** Antes de encontrarse: qué hay que hacer, y el código o el texto que hay que pasar. */
  private readonly meeting = make('section', 'meeting');
  private readonly title = make('h1');
  private readonly steps = make('ol', 'steps');
  private readonly code = make('p', 'room-code');
  private readonly letter = make('p', 'letter');
  private readonly notice = make('p', 'news');
  /** Ya en la sala. */
  private readonly lounge = make('section', 'lounge');
  private readonly cards: readonly [PilotCard, PilotCard];
  private readonly crowd: CrowdList;
  private readonly pilots = make('div', 'pilots');
  private readonly link = make('p', 'link');
  private readonly model = make('canvas', 'model');
  private readonly course = make('h1');
  private readonly facts = make('dl');
  private readonly entry: CodeEntry;
  /** Lo que se escribe a mano: el nombre y la dirección privada. */
  private readonly name: LineEntry;
  private readonly address: LineEntry;
  private shown = '';
  private since = 0;
  private nextPing = 0;

  /** @param showroom donde se dibujan las dos naves; @param change cambia lo que decide quien ha creado la sala: los rivales, las físicas… */
  constructor(container: HTMLElement, private readonly online: Online, paints: Paints, private readonly showroom: Showroom, change: (terms: Partial<Terms>) => void, private readonly actions: OnlineActions) {
    const { sound } = actions, guest = (): boolean => !this.online.room?.host, ready = (): boolean => this.online.room?.ready ?? false, crowded = (): boolean => this.online.room?.crowded ?? false;
    const back = { label: 'Cancel', accept: () => this.leave() }, term = (key: 'difficulty' | 'physics' | 'scenery'): number => this.online.room?.terms[key] ?? 0;
    const course = (): string => this.online.room?.terms.course ?? '';
    this.entry = new CodeEntry({ done: (code) => online.join(code), cancel: () => this.refresh(), sound }, { length: ROOM_CODE_LENGTH, clean: cleanRoomCode, whole: isRoomCode });
    this.name = new LineEntry({ title: 'Your name', clean: cleanName, done: (name) => online.rename(name), changed: () => this.refresh() });
    this.address = new LineEntry({ title: 'Private address', clean: cleanAddress, done: (address) => online.setAddress(address), changed: () => this.refresh(), blank: true });
    this.menus = {
      start: new Menu([
        { label: 'Create a room', accept: () => online.create(), note: () => 'For two. You get a code to send' },
        { label: 'Create a big room', accept: () => online.create(true), hidden: () => !online.crowds, note: () => `For up to ${MOST_PLAYERS} players` },
        { label: 'Join with a code', accept: () => { this.entry.open(); this.refresh(); }, note: () => 'Type the one you were sent' },
        { label: 'Invite with a text', accept: () => void online.offer(), note: () => 'Slower, for when codes do not work' },
        { label: 'Answer an invitation', accept: () => void online.answer(null), note: () => 'You were sent a text that starts with AGR' },
        { label: 'Your name', accept: () => this.name.open(online.name), note: () => (this.name.editing ? this.name.shown : online.name || 'Not set') },
        { label: 'Private address', accept: () => this.address.open(online.address), note: () => (this.address.editing ? this.address.shown : online.address || 'Only if you both use Tailscale or similar') },
        { label: 'Back', accept: () => this.leave() },
      ], sound),
      host: new Menu([{ label: 'Send the code', accept: () => void shareText(online.code), hidden: () => !canShare() }, { label: 'Copy the code', accept: () => this.copy(online.code) }, back], sound),
      seek: new Menu([back], sound),
      offer: new Menu([
        { label: 'Send the invitation', accept: () => void shareText(online.letter), hidden: () => !online.letter || !canShare() },
        { label: 'Copy the invitation', accept: () => this.copy(online.letter), hidden: () => !online.letter },
        { label: 'Paste their answer', accept: () => void this.paste(), hidden: () => !online.letter },
        back,
      ], sound),
      answer: new Menu([
        { label: 'Paste the invitation', accept: () => void this.paste(), hidden: () => online.letter !== '' },
        { label: 'Send the answer', accept: () => void shareText(online.letter), hidden: () => !online.letter || !canShare() },
        { label: 'Copy the answer', accept: () => this.copy(online.letter), hidden: () => !online.letter },
        back,
      ], sound),
      room: new Menu([
        { label: 'Start the race', accept: () => online.room?.setReady(true), hidden: () => guest() || !crowded(), note: () => this.readiness() },
        { label: 'Ready to race', accept: () => online.room?.setReady(true), hidden: () => ready() || (crowded() && !guest()), note: () => (crowded() ? `${online.room?.hostName ?? ''} starts the race` : 'It starts when you both are') },
        { label: 'Wait, not ready', accept: () => online.room?.setReady(false), hidden: () => !ready() },
        { label: 'Send the code', accept: () => void shareText(online.code), hidden: () => !crowded() || !canShare() },
        { label: 'Copy the code', accept: () => this.copy(online.code), hidden: () => !crowded() },
        { label: 'Change ship', accept: actions.ships },
        { label: 'Set up your ship', accept: actions.setup },
        { label: 'Change course', accept: actions.courses, hidden: guest },
        { label: 'Save this course', accept: () => { actions.keep(course()); this.refresh(); }, hidden: () => !guest() || !canKeep(course()), note: () => 'It stays in My Courses' },
        { label: 'Add the original courses', accept: actions.originals, hidden: () => !guest() || hasOriginals(), note: () => (crowded() ? 'Everyone needs their own cartridge file' : 'You both need your own cartridge file') },
        {
          label: 'Rivals', value: () => rivalsOf(this.online.room?.terms), hidden: guest, note: () => (this.online.room?.terms.rivals === false ? 'Players only' : crowded() ? `They fill the grid up to ${MOST_PLAYERS}` : ''),
          change: (d) => {
            // «None» va delante del más fácil, y se da la vuelta por los dos lados.
            const many = DIFFICULTIES.length + 1, at = ((this.online.room?.terms.rivals ? term('difficulty') + 1 : 0) + d + many) % many;
            change(at > 0 ? { rivals: true, difficulty: at - 1 } : { rivals: false });
          },
        },
        { label: 'Physics', value: () => PHYSICS[term('physics')], change: (d) => change({ physics: (term('physics') + d + PHYSICS.length) % PHYSICS.length }), hidden: () => guest() || !hasOriginals() },
        { label: 'Look', value: () => SCENERIES[term('scenery')], change: (d) => change({ scenery: (term('scenery') + d + SCENERIES.length) % SCENERIES.length }), hidden: () => guest() || !findCourse(course()).look, note: () => SCENERY_NOTES[term('scenery')] },
        { label: 'Leave the room', accept: () => this.leave() },
      ], sound),
    };
    this.cards = [new PilotCard(paints, showroom, 0), new PilotCard(paints, showroom, 1)];
    this.crowd = new CrowdList(paints, showroom);
    this.root.hidden = true;
    const list = make('div', 'list'), pilots = this.pilots, sheet = make('div', 'terms');
    list.append(this.heading, ...Object.values(this.menus).map(({ element }) => element), this.version);
    this.meeting.append(this.title, this.code, this.entry.element, this.steps, this.letter, this.notice);
    pilots.append(...this.cards.map(({ element }) => element));
    sheet.append(this.course, this.facts);
    this.lounge.append(pilots, this.crowd.element, this.link, sheet);
    this.root.append(this.model, list, this.meeting, this.lounge);
    container.append(this.root);
    window.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text') ?? '';
      if (this.root.hidden || this.entry.editing) return;
      if (this.address.editing) this.address.open(cleanAddress(text));
      else if (this.name.editing || !online.paste(text)) return;
      event.preventDefault();
      sound('accept');
    });
  }

  open(): void {
    this.root.hidden = false;
    // El lienzo de las naves lo comparte con el hangar.
    this.lounge.prepend(this.showroom.canvas);
    for (const card of this.cards) card.forget();
    this.shown = '';
    this.refresh();
    this.menus[this.online.step].reset();
  }

  close(): void {
    for (const line of [this.name, this.address]) if (line.editing) line.close();
    this.showroom.canvas.hidden = false;
    this.root.hidden = true;
  }

  step(input: Buttons): void {
    const { online, entry, actions } = this, line = [this.name, this.address].find(({ editing }) => editing);
    online.watch();
    if (online.room && !online.room.crowded) this.showroom.step();
    if (entry.editing) entry.step(input);
    else if (line) line.step(input);
    else if (input.wasPressed('cancel')) {
      actions.sound('back');
      this.leave();
    } else if (input.wasPressed('pause')) actions.help();
    else this.menus[online.step].handle(input);
  }

  /** Un paso atrás: de la sala o de la espera, al principio; del principio, al menú. */
  private leave(): void {
    if (this.online.step === 'start') this.actions.back();
    else this.online.back();
  }

  private copy(text: string): void {
    void copyText(text).then((copied) => {
      const said = copied ? 'Copied: now paste it in a message' : 'The browser does not allow copying: write it down';
      if (this.online.room) this.actions.tell(said);
      else this.notice.textContent = said;
    });
  }

  /** Cuántos esperan la salida de una sala de muchos. */
  private readiness(): string {
    const others = this.online.room?.members.filter(({ me }) => !me) ?? [], ready = others.filter((one) => one.ready).length;
    return others.length === 0 ? 'Nobody else is here yet' : ready === others.length ? 'Everybody is ready' : `${ready} of ${others.length} ready: the rest stay here`;
  }

  /** Lee el portapapeles, si el navegador deja. */
  private async paste(): Promise<void> {
    try {
      if (!this.online.paste(await navigator.clipboard.readText())) this.notice.textContent = 'There is nothing useful in what you copied';
    } catch {
      if (byTouch()) this.pasteByHand();
      else this.notice.textContent = PASTE_HELP;
    }
  }

  /** En un teléfono no hay Ctrl+V: se pega en una casilla. */
  private pasteByHand(): void {
    typeBox({ title: 'Paste it here', value: '', clean: (text) => text, valid: (text) => text !== '', cancel: () => undefined, done: (text) => { if (!this.online.paste(text)) this.notice.textContent = 'There is nothing useful in what you copied'; } });
  }

  /** Lleva a la pantalla cómo está todo. */
  refresh(): void {
    if (this.root.hidden) return;
    const { online, menus } = this, { step, room } = online, typing = this.entry.editing;
    // Con el texto ya hecho salen filas nuevas: se empieza por la primera.
    const now = online.letter ? `${step}.ready` : step;
    if (this.root.dataset.step !== now) {
      this.root.dataset.step = now;
      if (step !== 'start') this.entry.show('');
      menus[step].reset();
    }
    for (const [key, { element }] of Object.entries(menus)) element.hidden = key !== step;
    menus[step].refresh();
    this.version.textContent = `Version ${online.version}. Everyone needs the same one`;
    this.meeting.hidden = room !== null;
    this.lounge.hidden = room === null;
    this.model.hidden = room === null;
    if (room) {
      this.showRoom(room);
      return;
    }
    this.root.style.setProperty('--neon', '#3cffc8');
    this.root.style.setProperty('--sky', '#10203a');
    this.title.textContent = typing ? 'Type the room code' : TITLES[step];
    this.steps.replaceChildren(...(typing ? ['Six letters and numbers. You can also paste it.'] : step === 'start' ? [...STEPS.start, online.bridge ? BY_BRIDGE : DIRECTLY, ...(online.crowds ? [BIG_ROOMS] : [])] : isCrowdCode(online.code) ? [CROWD_STEPS[step] ?? ''] : STEPS[step]).map((text) => make('li', '', text)));
    this.steps.classList.toggle('numbered', step === 'offer' || step === 'answer');
    this.entry.element.hidden = !typing;
    this.code.hidden = step !== 'host' && step !== 'seek';
    this.code.textContent = online.code;
    this.letter.hidden = !online.letter;
    this.letter.textContent = online.letter;
    this.notice.textContent = online.notice || (step === 'host' ? (isCrowdCode(online.code) ? '' : 'Waiting for your friend…') : step === 'seek' ? 'Looking for them…' : '');
  }

  private showRoom(room: Lobby): void {
    const { terms, host, crowded, members, hostName } = room, course = this.courseOf(room);
    this.root.style.setProperty('--neon', hex(course.neon));
    this.root.style.setProperty('--sky', hex(course.theme.skyHorizon));
    this.root.classList.toggle('crowded', crowded);
    this.pilots.hidden = crowded;
    this.crowd.element.hidden = !crowded;
    if (crowded) this.crowd.show(this.online.code, members, room.notice);
    else members.forEach(({ name, pilot, ready, where, me }, i) => this.cards[i].show(me ? (name ? `${name} (you)` : 'You') : name, pilot, ready ? 'Ready' : me ? PLACES.room : PLACES[where], ready));
    this.course.textContent = course.name;
    const facts: ReadonlyArray<readonly [string, string]> = [
      ['Length', lengthOf(course)], ['Rivals', rivalsOf(terms)], ...(terms.physics > 0 || hasOriginals() ? [['Physics', PHYSICS[terms.physics]] as const] : []), ...(course.look ? [['Look', SCENERIES[terms.scenery]] as const] : []), ...(course.code ? [['Course code', course.code] as const] : []), ...(host ? [] : [['Chosen by', hostName] as const]),
    ];
    this.facts.replaceChildren(...facts.map(([label, value]) => {
      const pair = make('div');
      pair.append(make('dt', '', label), make('dd', '', value));
      return pair;
    }));
    if (course.id === this.shown) return;
    this.shown = course.id;
    this.since = performance.now() / 1000;
  }

  private courseOf(room: Lobby): CourseSpec { return findCourse(room.terms.course); }

  /** Una llamada por fotograma. @param t fracción entre el paso anterior (0) y el actual (1) */
  draw(t: number, seconds: number): void {
    const { model, showroom, crowd, cards: [mine, theirs], online: { room } } = this;
    if (!room) return;
    if (seconds > this.nextPing) {
      this.nextPing = seconds + PING_EVERY;
      const { delay, bridged, crowded } = room, [, far] = DISTANCES.find(([ms]) => delay < ms) ?? DISTANCES[DISTANCES.length - 1], text = crowded && far.startsWith('poor') ? 'poor: the other ships will jump about' : far;
      const how = bridged ? 'Connected through the bridge' : 'Connected directly';
      this.link.textContent = delay > 0 ? `${how}. ${Math.max(1, Math.round(delay))} ms away, ${text}` : how;
    }
    showroom.canvas.hidden = room.crowded;
    if (room.crowded) crowd.drawNext();
    else {
      showroom.resize(window.innerWidth, window.innerHeight);
      showroom.draw(room.members[1].pilot ? [mine.slot, theirs.slot] : [mine.slot], t, seconds);
    }
    fitCanvas(model);
    const course = this.courseOf(room), shown = clamp((seconds - this.since) / SWEEP, 0, 1);
    drawModel(model, modelOf(course), 0.5 + seconds * TURN_RATE, course.neon, 1 - (1 - shown) ** 2);
  }
}
