import type { MenuSound } from '../audio/moments';
import type { Channel } from '../audio/volumes';
import { CHANNELS, CHANNEL_NAMES, DEFAULT_VOLUMES, nudge } from '../audio/volumes';
import { VIEW_NAMES } from '../camera/chaseCamera';
import type { Championship, TimedArrival } from '../game/championship';
import type { Extra } from '../game/gripFeel';
import { EXTRAS, GRIP_OFF, GRIP_OUTPUTS, GRIP_STARTS, GRIP_STARTS_AT, GRIP_STRENGTHS, byEar, defaultFeel, inHand, startOf } from '../game/gripFeel';
import type { GripTrial } from '../game/gripTrial';
import { TRIAL_FULL } from '../game/gripTrial';
import type { Plan } from '../game/modes';
import { fastest, formatGap, formatMark, formatTime } from '../game/records';
import { hasOriginals } from '../game/originalOptions';
import { hasSound } from '../game/originalSound';
import type { Settings } from '../game/settings';
import { EFFECTS, EFFECTS_NOTES, FULLSCREENS, GRAPHICS, GRAPHICS_NOTES, GRAPHICS_NOTES_DESK, KNOCKS, KNOCK_OFF, PACES, PHYSICS, PHYSICS_NOTES, REFLECTIONS, RUMBLES, SCENERIES, SCENERY_NOTES, SHIP_MODELS, SHIP_MODEL_NOTES, SPLITS, THROTTLES, THROTTLE_NOTES } from '../game/settings';
import type { Buttons } from '../input/inputManager';
import type { SensorState } from '../input/knock';
import { canBuzz, canRumble } from '../input/rumble';
import { isHandheld } from '../input/touch';
import type { RaceView } from '../race/race';
import type { Racer } from '../race/racer';
import type { MenuRow } from './menu';
import { Menu } from './menu';
import { Flames } from './flames';
import { playerColor } from './minimap';
import { ordinal } from './signs';
import { byTouch } from './touchMode';

export type ScreenName = 'pause' | 'help' | 'results' | 'volume' | 'options' | 'gp' | 'pack' | 'data' | 'handheld' | 'feel';
/** Lo que ofrece GP Race: seguir la copa a medias, una nueva para uno o para dos, o una carrera suelta. */
export type GrandPrix = 'continue' | 'one' | 'two' | 'single';
/** Cómo acaba una carrera del campeonato: puntúa, hay que repetirla o se han terminado las naves. */
export type Verdict = 'scored' | 'lost' | 'over';
/** Lo que se ofrece del editor desde una carrera: volver a él, abrir esta pista en él, o nada. */
export type Editing = 'back' | 'open' | null;

export interface ScreenActions {
  readonly resume: () => void;
  readonly retry: () => void;
  /** A retocar la nave y repetir la carrera. */
  readonly setup: () => void;
  /** A elegir otra pista, u otra nave. */
  readonly courses: () => void;
  readonly ships: () => void;
  /** Al menú principal. */
  readonly leave: () => void;
  /** De una carrera a distancia, a la sala: el otro sigue. */
  readonly room: () => void;
  /** Guardar la pista en la que se ha corrido, si la ha hecho el otro y aún no se tiene. */
  readonly lent: { readonly offered: () => boolean; readonly keep: () => void };
  readonly grandPrix: (choice: GrandPrix) => void;
  /** De una vuelta de prueba, o de correr en una pista que se puede cambiar, al editor. */
  readonly edit: () => void;
  /** Del resultado de una carrera del campeonato a la clasificación general. */
  readonly standings: () => void;
  /** Otra copa desde el principio. */
  readonly again: () => void;
  /** Se ha cambiado algún ajuste. */
  readonly changed: () => void;
  /** Se ha movido un mando de volumen. */
  readonly tuned: (channel: Channel) => void;
  /** La pantalla completa de un teléfono: si este navegador la da y, si no, si vale la pena añadir el juego a la pantalla de inicio. */
  readonly fullscreen: { readonly offered: () => boolean; readonly installable: () => boolean };
  /** Cómo va lo de dar el turbo con un golpecito, para probarlo. */
  readonly knock: () => KnockTrial;
  /** La prueba del aviso de adherencia: cómo va, y que se enseñe sola. */
  readonly grip: { readonly trial: () => GripTrial; readonly play: () => void };
  /** Copia el registro de tirones. */
  readonly copyLog: () => void;
  /** El pack del jugador: el de la carpeta de al lado, o el que haya cargado. */
  readonly pack: PackActions;
  /** Los datos del jugador, para llevárselos a otro navegador. */
  readonly data: DataActions;
  readonly sound: (sound: MenuSound) => void;
}

export interface KnockTrial {
  readonly sensor: SensorState;
  /** Lo fuerte que ha sido lo último, de 0 a 1; el golpe cuenta desde KNOCK_MARK. */
  readonly force: number;
  /** Acaba de contar uno. */
  readonly felt: boolean;
}
/** Dónde está en la barra de prueba lo que tiene que pesar un golpe. */
export const KNOCK_MARK = 0.5;

export interface PackActions {
  /** Qué hay puesto, en una frase; vacía si no hay nada. */
  readonly contents: () => string;
  /** Cómo va lo último que se ha pedido. */
  readonly news: () => string;
  /** Un zip, una carpeta entera o, donde el navegador no deja otra cosa, archivos sueltos. */
  readonly choose: (what: 'zip' | 'folder' | 'files') => void;
  /** Vuelve a la versión básica. */
  readonly forget: () => void;
  /** Hay carpeta junto al juego, o puede haberla, y se quitó a propósito. */
  readonly folderOff: () => boolean;
  readonly useFolder: () => void;
}

export interface DataActions {
  /** Guarda en un archivo todo lo del jugador. */
  readonly save: () => void;
  /** Deja elegir uno de esos archivos: lo junta en el acto con lo que hay, y vuelve a abrir el juego. */
  readonly choose: () => void;
  /** Se entra a elegirlo: lo que se dijera del anterior ya no cuenta. */
  readonly start: () => void;
  /** Cómo ha ido lo último que se ha pedido. */
  readonly news: () => string;
  readonly saved: () => string;
}

/** Dónde está el código del juego: la licencia obliga a decirlo (LICENSE, apartado 13). */
const SOURCE = 'https://github.com/farst8/G-FORCE-X';

/** Los mandos de la pantalla. */
const TOUCH_CONTROLS: ReadonlyArray<readonly [string, string]> = [
  ['Steer', 'The stick on the left, sideways'],
  ['Nose down (fly less), nose up (glide)', 'The same stick, well up or well down'],
  ['Accelerate', 'On its own, or with a Gas button: choose in Touch controls'],
  ['Brake', 'Brake'],
  ['Side slide', '« and »'],
  ['Side attack', '« or » twice'],
  ['Spin attack', 'Spin'],
  ['Boost (from lap 2)', 'Boost, or a tap on the phone itself'],
  ['Pause, and change camera', 'The button in the corner'],
];

const CONTROLS: ReadonlyArray<readonly [string, string, string]> = [
  ['Accelerate', '↑, Space or X', 'A'],
  ['Steer', '← → or A D', 'Left stick'],
  ['Nose down (fly less)', 'W', 'Stick up'],
  ['Nose up (glide)', 'S', 'Stick down'],
  ['Side slide', 'Q and E (or Z and C)', 'LB and RB'],
  ['Side attack', 'Q or E twice', 'LB or RB twice'],
  ['Spin attack', 'G', 'Y'],
  ['Boost (from lap 2)', 'Shift or F', 'B'],
  ['Brake', '↓', 'X'],
  ['Change camera', 'V', 'R3'],
  ['Restart the race', 'R or Backspace', 'Back'],
  ['Pause', 'P or Esc', 'Start'],
  ['Mute, and music on or off', 'M and N', ''],
  ['Stutter meter, and copy its log', 'T and L', ''],
  ['Courses: favourites, and mark one', 'Q and E, F', 'LB and RB, Y'],
  ['Ship Builder: sections, undo, test drive', 'Q and E, U (Y redoes), G', 'LB and RB, X, Y'],
];

const touchTable = (): string => `<table class="fingers"><tr><th></th><th>Touch screen</th></tr>${TOUCH_CONTROLS.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>
  <p class="fingers">You can also play with a controller: connect it to the phone and press any of its buttons.</p>`;

const controlsTable = (): string => `<table class="keys"><tr><th></th><th>Keyboard</th><th>Controller</th></tr>${
  CONTROLS.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`;

/** Lo que se dice al probar el golpecito, según cómo esté el sensor. */
const TRIAL: Record<SensorState, string> = {
  off: 'The Boost button is always there',
  waiting: 'Looking for the motion sensor',
  asking: 'Touch the screen to allow the motion sensor',
  denied: 'The motion sensor was refused. Allow it for this site in the browser settings, or open the game again and say yes',
  missing: 'This browser gives no motion data. Allow Motion sensors for this site in its settings, or try Chrome: Brave blocks them',
  ready: 'Try it now: tap the phone with a finger',
};

/** Las vibraciones que se pueden poner y quitar: cómo se llaman, qué se dice de ellas y sus dos posiciones. */
const EXTRA_ROWS: Record<Extra, { readonly label: string; readonly note: string; readonly states: readonly [string, string] }> = {
  boost: { label: 'Boost hum', note: 'Covers the grip warning while it burns', states: ['Off', 'On'] },
  energy: { label: 'Low energy pulse', note: 'It also beeps and glows red', states: ['Off', 'On'] },
  rush: { label: 'High speed tremble', note: 'Above 1000 km/h', states: ['Off', 'On'] },
  slide: { label: 'Side slide hum', note: 'While you hold LB or RB', states: ['Off', 'On'] },
  both: { label: 'Slides, walls and ground', note: 'The heavy motor is easier to tell apart', states: ['Heavy motor', 'Both motors'] },
};

/** Qué tiene que haber en la carpeta. */
const PACK_HELP = `<h1>Load pack</h1>
  <p>The game comes without music, voices, pilots or original courses. A pack brings them: a zip, or a folder, that holds</p>
  <ul>
    <li><b>Audio</b>, with <b>Music</b> and <b>Voice</b> inside</li>
    <li><b>Rotulos</b>, with the pictures of the title, the signs, the original cups and the pilots</li>
    <li>the file of your cartridge, for its 24 courses, and its music, voices and sound effects</li>
  </ul>
  <p>Any of them will do. It is copied into this browser once and stays on this device, even if the browser calls it an upload.</p>`;

const DATA_HELP = `<h1>Load my data</h1>
  <p>Choose the file that <b>Save my data</b> made. It brings your own courses and ships, records, ghosts, cups, favourites and settings.</p>
  <p>It is added to what you have here, and nothing is deleted. Where both have a time, the best one stays. The settings are the ones in the file.</p>`;

const RESULT_ROWS = 10;
/** Estrellas y número, para la clasificación. */
const killStars = (kills: number): string => (kills > 0 ? `${'★'.repeat(Math.min(kills, 10))} ${kills}` : '0');

/** Cómo va una carrera, para su clasificación. */
export interface Outcome {
  readonly race: RaceView;
  /** Jugadores que hay delante de esta pantalla. */
  readonly seats: number;
  /** Cómo estaba al terminar para los jugadores. */
  readonly arrivals: readonly TimedArrival[];
  /** Mejor vuelta y mejor carrera guardadas de la pista. */
  readonly lap: number;
  readonly best: number;
  /** El código de la pista, si es generada. */
  readonly code?: string;
  /** El jugador acaba de batir la de la carrera. */
  readonly record: boolean;
  /** Diferencia con el fantasma, si se corría contra uno. */
  readonly gap: number | null;
  /** Y con el del desarrollador. */
  readonly staffGap: number | null;
}

/** Un dato del resumen: su nombre y su valor. */
type Fact = readonly [string, string];

/** Cómo le ha ido a alguien, en grande. */
const ending = (r: Racer, field: number): string =>
  (r.finishSteps > 0 ? (field === 1 ? formatTime(r.finishSteps) : `${ordinal(r.position)} of ${field}`) : r.vehicle.status === 'lost' ? 'Off track' : 'Destroyed');

/** Por dónde va una copa. */
const progress = ({ round, cup: { name, courses }, players }: Championship): string => `${name}, race ${round + 1} of ${courses.length}${players > 1 ? ', two players' : ''}`;

/** Quién de los dos ha ganado al otro; si no ha llegado ninguno, nadie. */
function duelTitle(mine: readonly Racer[]): string {
  const [first] = [...mine].sort((a, b) => a.position - b.position);
  return first.finishSteps > 0 ? `Player ${first.id + 1} wins` : 'Nobody made it';
}

/** Contra alguien de otro equipo: cómo le ha ido a uno mientras el otro siga corriendo, y después, quién ha ganado. */
function remoteTitle(race: RaceView, mine: readonly Racer[], field: number): string {
  const [you, other] = mine;
  if (mine.length > 2) return you.finishSteps > 0 && you.position === 1 ? 'You win' : ending(you, field);
  if (you.finishSteps === 0 && other.finishSteps === 0 && !other.vehicle.present) return 'Nobody made it';
  if (other.finishSteps === 0 && other.vehicle.present) return ending(you, field);
  return you.position < other.position ? 'You win' : `${race.nameOf(other.id)} wins`;
}

/** En una carrera de muchos: quién ha ganado y, si también corren rivales de la máquina, cómo se ha quedado entre las personas. */
function crowdFacts(race: RaceView, people: readonly Racer[]): Fact[] {
  const { order } = race.standings, [first] = order, facts: Fact[] = [];
  if (first.id !== 0 && first.finishSteps > 0) facts.push(['Winner', race.nameOf(first.id)]);
  if (people.length < order.length) facts.push(['Among players', `${ordinal(people.filter(({ position }) => position <= people[0].position).length)} of ${people.length}`]);
  return facts;
}

/** Pantallas con menú que se ponen encima de la carrera o del menú principal: pausa, opciones, volumen, ayuda, GP Race y clasificación. */
export class Screens {
  private readonly panels: Record<ScreenName, HTMLElement>;
  private readonly menus: Record<ScreenName, Menu>;
  private readonly root = document.createElement('div');
  private current: ScreenName | null = null;
  /** Pantallas de las que se viene, para volver a ellas. */
  private readonly trail: ScreenName[] = [];
  private readonly flames = new Flames();
  private shared = false;
  /** Death Race: la pista no se elige. */
  private hunt = false;
  /** El campeonato que se está jugando y cómo ha acabado en él la última carrera. */
  private cup: Championship | null = null;
  private verdict: Verdict = 'scored';
  /** La copa a medias que se puede seguir. */
  private saved: Championship | null = null;
  /** Se ha pedido quitar el pack, y falta confirmarlo. */
  private removing = false;
  /** Es una vuelta de prueba, y si es de una nave: entonces no hay otra que elegir. */
  private testing = false;
  private shipTest = false;
  /** Se corre en una pista que se puede cambiar: se está haciendo, y se vuelve a ella; o se podría hacer propia. */
  private editing: Editing = null;
  /** El otro jugador está en otro equipo: ni se para la carrera ni se empieza de nuevo por cuenta propia. */
  private online = false;

  constructor(container: HTMLElement, private readonly settings: Settings, private readonly actions: ScreenActions) {
    const [pilot] = settings.pilots;
    this.root.className = 'screens';
    container.append(this.root);
    /** Las naves del original, como sus pistas, solo salen con el cartucho cargado. */
    // Lo del original solo se ofrece con sus pistas cargadas.
    const basic = (): boolean => !hasOriginals();
    /** Quitar el pack pide dos veces, porque vuelve a abrir el juego y uno cargado hay que elegirlo otra vez. */
    const removePack: MenuRow = {
      label: 'Remove pack', hidden: () => actions.pack.contents() === '',
      note: () => (this.removing ? 'Press again to go back to the basic game' : 'Your records, ships and courses stay'),
      accept: () => {
        if (this.removing) actions.pack.forget();
        this.removing = !this.removing;
        this.refreshPack();
      },
    };
    const cycle = (key: 'split' | 'reflections' | 'pace' | 'rumble' | 'scenery' | 'models' | 'physics' | 'effects' | 'throttle' | 'knock' | 'graphics' | 'fullscreen', count: number) => (d: number): void => {
      settings[key] = (settings[key] + d + count) % count;
      actions.changed();
    };
    /** La cámara de cada jugador se cambia también en marcha, con su mando. */
    const view: MenuRow = {
      label: 'Camera', value: () => VIEW_NAMES[pilot.view], hidden: () => this.shared,
      change: (d) => {
        pilot.view = (pilot.view + d + VIEW_NAMES.length) % VIEW_NAMES.length;
        actions.changed();
      },
    };
    const split = (hidden?: () => boolean): MenuRow => ({ label: 'Two-player split', value: () => SPLITS[settings.split], change: cycle('split', SPLITS.length), hidden });
    const rumble: MenuRow = {
      label: 'Vibration', value: () => RUMBLES[settings.rumble], change: cycle('rumble', RUMBLES.length),
      note: () => ((byTouch() ? canBuzz() : canRumble()) ? '' : byTouch() ? 'This phone does not let a web page vibrate' : 'This browser cannot make a controller vibrate'),
    };
    const { grip } = settings, silent = (): boolean => grip.output === GRIP_OFF;
    const pick = (key: 'output' | 'start' | 'strength', count: number) => (d: number): void => {
      grip[key] = (grip[key] + d + count) % count;
      actions.changed();
    };
    /** Por qué no se va a notar en la mano, si se ha pedido ahí. */
    const numb = (): string => (!inHand(grip) ? '' : byTouch() ? 'A phone only shakes with knocks: choose Sound' : !canRumble() ? 'This browser cannot make a controller vibrate: choose Sound' : settings.rumble === RUMBLES.length - 1 ? 'Vibration is off in Options' : '');
    const feel: MenuRow = {
      label: 'Grip warning', accept: () => this.open('feel'),
      note: () => (silent() ? 'Off' : `${GRIP_OUTPUTS[grip.output] === 'Both' ? 'Controller and sound' : GRIP_OUTPUTS[grip.output]}, ${GRIP_STARTS[grip.start].toLowerCase()} start, ${GRIP_STRENGTHS[grip.strength].toLowerCase()} strength`),
    };
    // Lo de los teléfonos solo se ofrece en ellos. En un ordenador, los reflejos se eligen aparte mientras el nivel gráfico los lleve.
    const desk = isHandheld, plain = (): boolean => isHandheld() || settings.graphics > 1, table = (): boolean => !isHandheld();
    const throttle: MenuRow = { label: 'Accelerate', value: () => THROTTLES[settings.throttle], change: cycle('throttle', THROTTLES.length), note: () => THROTTLE_NOTES[settings.throttle] };
    const handheld: MenuRow = { label: 'Touch controls', accept: () => this.open('handheld'), hidden: table, note: () => `Accelerate: ${THROTTLES[settings.throttle].toLowerCase()}. Tap to boost: ${settings.knock === KNOCK_OFF ? 'off' : 'on'}` };
    const graphics: MenuRow = { label: 'Graphics', value: () => GRAPHICS[settings.graphics], change: cycle('graphics', GRAPHICS.length), note: () => (table() ? GRAPHICS_NOTES_DESK : GRAPHICS_NOTES)[settings.graphics] };
    // Empezar otra vez una carrera de una copa gasta una nave, también si es para ajustarla (menus.c, Menus_DrawGpRacePause).
    const spare = (): string => (this.cup ? `Uses a spare ship. You have ${this.cup.spares}` : '');
    const back: MenuRow = { label: 'Back to the editor', accept: actions.edit, hidden: () => this.editing !== 'back' }, edit: MenuRow = { label: 'Edit this course', accept: actions.edit, hidden: () => this.editing !== 'open' };
    const inCup = (): boolean => this.cup !== null, remote = (): boolean => this.online, fixed = (): boolean => this.hunt || inCup() || remote();
    this.menus = {
      pause: new Menu([
        back,
        { label: 'Continue', accept: actions.resume, note: () => (this.online ? 'The race does not stop' : '') },
        edit,
        handheld,
        view,
        split(() => !this.shared),
        graphics,
        { label: 'Reflections', value: () => REFLECTIONS[settings.reflections], change: cycle('reflections', REFLECTIONS.length), hidden: plain },
        { label: 'Frame rate', value: () => PACES[settings.pace], change: cycle('pace', PACES.length), hidden: desk },
        rumble,
        feel,
        { label: 'Volume', accept: () => this.open('volume') },
        { label: 'Controls', accept: () => this.open('help') },
        { label: 'Start again from there', accept: actions.retry, hidden: () => !this.testing },
        { label: 'Restart the race', accept: actions.retry, hidden: () => this.testing || remote() || this.cup?.spares === 0, note: spare },
        { label: 'Set up your ship', accept: actions.setup, hidden: () => this.shipTest || remote() || this.cup?.spares === 0, note: spare },
        { label: 'Change course', accept: actions.courses, hidden: () => this.testing || fixed() },
        { label: 'Change ship', accept: actions.ships, hidden: () => this.shipTest || inCup() || remote() },
        { label: 'Back to the room', accept: actions.room, hidden: () => !remote(), note: () => 'The autopilot takes your ship' },
        { label: 'Copy the performance log', accept: actions.copyLog, hidden: table },
        { label: 'Main menu', accept: actions.leave, hidden: remote, note: () => (this.cup ? 'Your cup is saved: carry on from this race' : '') },
      ], actions.sound),
      gp: new Menu([
        { label: 'Continue the cup', accept: () => actions.grandPrix('continue'), hidden: () => this.saved === null, note: () => (this.saved ? progress(this.saved) : '') },
        { label: 'Six-race cup, one player', accept: () => actions.grandPrix('one'), note: () => this.fresh('The most points after six races wins') },
        { label: 'Six-race cup, two players', accept: () => actions.grandPrix('two'), note: () => this.fresh('Split screen, each with a controller') },
        { label: 'Single race', accept: () => actions.grandPrix('single'), note: () => 'One player, on the course you choose' },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound),
      options: new Menu([
        handheld,
        { label: 'Volume', accept: () => this.open('volume') },
        view,
        split(desk),
        graphics,
        {
          label: 'Full screen', value: () => (actions.fullscreen.offered() ? FULLSCREENS[settings.fullscreen] : 'No'), change: cycle('fullscreen', FULLSCREENS.length), hidden: table,
          note: () => (actions.fullscreen.installable() ? 'Share, then Add to Home Screen' : ''),
        },
        { label: 'Reflections', value: () => REFLECTIONS[settings.reflections], change: cycle('reflections', REFLECTIONS.length), hidden: plain },
        { label: 'Frame rate', value: () => PACES[settings.pace], change: cycle('pace', PACES.length), hidden: desk },
        rumble,
        feel,
        { label: 'Physics', value: () => PHYSICS[settings.physics], change: cycle('physics', PHYSICS.length), note: () => PHYSICS_NOTES[settings.physics], hidden: basic },
        { label: 'Original courses look', value: () => SCENERIES[settings.scenery], change: cycle('scenery', SCENERIES.length), note: () => SCENERY_NOTES[settings.scenery], hidden: basic },
        { label: 'Ship models', value: () => SHIP_MODELS[settings.models], change: cycle('models', SHIP_MODELS.length), note: () => SHIP_MODEL_NOTES[settings.models], hidden: basic },
        { label: 'Sound effects', value: () => EFFECTS[settings.effects], change: cycle('effects', EFFECTS.length), note: () => EFFECTS_NOTES[settings.effects], hidden: () => !hasSound() },
        { label: 'Load pack', accept: () => { this.open('pack'); this.refreshPack(); }, note: () => actions.pack.contents() || 'Music, voices, pictures and original courses, from a zip' },
        removePack,
        { label: 'Save my data', accept: () => { actions.data.save(); this.menus.options.refresh(); }, note: () => actions.data.saved() || 'Your courses, ships, records and settings, in one file' },
        { label: 'Load my data', accept: () => { actions.data.start(); this.open('data'); this.refreshData(); }, note: () => 'Adds them to what you have here' },
        { label: 'Controls', accept: () => this.open('help') },
        { label: 'Source code', accept: () => { window.open(SOURCE, '_blank', 'noopener'); }, note: () => `Free software, AGPL-3.0. Waterfall sound by straget (freesound 489073), CC BY 4.0, modified. Version ${__BUILD__}` },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound, () => this.back()),
      handheld: new Menu([
        throttle,
        { label: 'Tap the phone to boost', value: () => KNOCKS[settings.knock], change: cycle('knock', KNOCKS.length), note: () => (settings.knock === KNOCK_OFF ? 'Only with the Boost button' : 'Knock on it with a finger, anywhere') },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound, () => this.back()),
      feel: new Menu([
        { label: 'Warn me with', value: () => GRIP_OUTPUTS[grip.output], change: pick('output', GRIP_OUTPUTS.length), note: numb },
        { label: 'It starts', value: () => GRIP_STARTS[grip.start], change: pick('start', GRIP_STARTS.length), hidden: silent, note: () => `With ${Math.round(GRIP_STARTS_AT[grip.start] * 100)}% of your grip used` },
        { label: 'Strength', value: () => GRIP_STRENGTHS[grip.strength], change: pick('strength', GRIP_STRENGTHS.length), hidden: silent },
        { label: 'Show me', accept: actions.grip.play, hidden: silent, note: () => (byTouch() ? 'A turn that goes past the limit' : 'A turn past the limit. Or move the right stick sideways') },
        ...EXTRAS.map((extra, i): MenuRow => ({
          label: EXTRA_ROWS[extra].label, heading: i === 0 ? 'Other vibrations' : undefined, note: () => EXTRA_ROWS[extra].note, hidden: byTouch,
          value: () => EXTRA_ROWS[extra].states[Number(grip.extras[extra])],
          change: () => {
            grip.extras[extra] = !grip.extras[extra];
            actions.changed();
          },
        })),
        {
          label: 'Reset to default',
          accept: () => {
            Object.assign(grip, defaultFeel());
            actions.changed();
            this.menus.feel.refresh();
          },
        },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound, () => this.back()),
      pack: new Menu([
        { label: 'Choose the zip', accept: () => actions.pack.choose('zip'), note: () => (byTouch() ? '' : 'Or drop it on this page') },
        { label: 'Choose a folder', accept: () => actions.pack.choose('folder'), note: () => 'The same, already unzipped' },
        { label: 'Choose the cartridge', accept: () => actions.pack.choose('files'), hidden: byTouch, note: () => 'A .z64, .n64 or .v64 file: its 24 courses, music and sound' },
        { label: 'Choose the files', accept: () => actions.pack.choose('files'), hidden: () => !byTouch(), note: () => 'All at once, if this browser cannot open folders' },
        { label: 'Use the pack folder', accept: actions.pack.useFolder, hidden: () => !actions.pack.folderOff(), note: () => 'The one next to the game, which you removed' },
        removePack,
        { label: 'Back', accept: () => this.back() },
      ], actions.sound),
      data: new Menu([
        { label: 'Choose the file', accept: actions.data.choose, note: () => 'Everything in it is added, and the game opens again' },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound),
      volume: new Menu([
        ...CHANNELS.map((channel) => ({
          label: CHANNEL_NAMES[channel],
          level: () => settings.volumes[channel],
          value: () => String(Math.round(settings.volumes[channel] * 10)),
          change: (d: number) => {
            settings.volumes[channel] = nudge(settings.volumes[channel], d);
            actions.tuned(channel);
          },
        })),
        {
          label: 'Reset to default',
          accept: () => {
            Object.assign(settings.volumes, DEFAULT_VOLUMES);
            actions.tuned('general');
            this.menus.volume.refresh();
          },
        },
        { label: 'Back', accept: () => this.back() },
      ], actions.sound, () => this.back()),
      help: new Menu([{ label: 'Back', accept: () => this.back() }], actions.sound),
      results: new Menu([
        { label: 'Standings', accept: actions.standings, hidden: () => !this.cup || this.verdict !== 'scored' },
        { label: 'Race again', accept: actions.retry, hidden: () => !this.cup || this.verdict !== 'lost' },
        { label: 'New cup', accept: actions.again, hidden: () => !this.cup || this.verdict !== 'over' },
        { label: 'Back to the room', accept: actions.room, hidden: () => !remote() },
        { label: 'Save this course', accept: () => { actions.lent.keep(); this.menus.results.refresh(); }, hidden: () => !remote() || !actions.lent.offered(), note: () => 'It stays in My Courses' },
        back,
        { label: 'Restart the race', accept: actions.retry, hidden: () => inCup() || remote() },
        { label: 'Set up your ship', accept: actions.setup, hidden: () => remote() || (this.cup !== null && this.verdict !== 'lost') },
        edit,
        { label: 'Change course', accept: actions.courses, hidden: fixed },
        { label: 'Change ship', accept: actions.ships, hidden: () => inCup() || remote() },
        { label: 'Main menu', accept: actions.leave, hidden: remote },
      ], actions.sound),
    };
    this.panels = {
      pause: this.panel('pause', '<h1>Pause</h1>', ''),
      help: this.panel('help', '<h1>Controls</h1>' + touchTable() + controlsTable(), ''),
      options: this.panel('options', '<h1>Options</h1>', ''),
      gp: this.panel('gp', '<h1>GP Race</h1>', ''),
      pack: this.panel('pack', PACK_HELP, '<p data-id="state"></p>'),
      data: this.panel('data', DATA_HELP, '<p data-id="state"></p>'),
      handheld: this.panel('handheld', '<h1>Touch controls</h1>', '<p data-id="trial"></p><div class="strength" data-id="strength"></div>'),
      feel: this.panel('feel', '<h1>Grip warning</h1><p class="hint">It grows as you use up your grip, and stops the moment you slide.</p>', '<p data-id="trial"></p><div class="gripbar" data-id="limit"></div>'),
      volume: this.panel('volume', '<h1>Volume</h1>', '<p class="hint">Left and right turn each one down and up. You hear it as you move it.</p>'),
      results: this.panel('results', '<h1 data-id="title"></h1><dl data-id="summary"></dl><ol data-id="table"></ol>', ''),
    };
    this.show(null);
  }

  get shown(): ScreenName | null { return this.current; }

  /** Enseña una pantalla sin tocar la fila en la que estaba. */
  private reveal(name: ScreenName | null): void {
    this.current = name;
    this.removing = false;
    if (name && name !== 'results') {
      this.panels[name].prepend(this.flames.element);
      this.flames.update(performance.now());
    }
    for (const key of Object.keys(this.panels) as ScreenName[]) this.panels[key].hidden = key !== name;
  }

  show(name: ScreenName | null): void {
    this.trail.length = 0;
    this.reveal(name);
    if (name) this.menus[name].reset();
  }

  /** Abre una pantalla encima de la que haya: al cerrarla se vuelve a ella, en la misma fila. */
  open(name: ScreenName): void {
    if (this.current) this.trail.push(this.current);
    this.reveal(name);
    this.menus[name].reset();
  }

  /** Lleva a la pantalla cómo está el pack del jugador. */
  refreshPack(): void {
    const { pack: { contents, news } } = this.actions, has = contents();
    this.menus.pack.refresh();
    this.menus.options.refresh();
    this.find('pack', 'state').textContent = news() || (has ? `Loaded: ${has}` : 'No pack: this is the basic game');
  }

  /** Lleva a la pantalla cómo va el archivo de datos elegido, y deja señalado el botón. */
  refreshData(): void {
    const { data } = this.actions;
    this.menus.data.reset();
    this.find('data', 'state').textContent = data.news();
  }

  /** Lo que se ve moverse sin tocar nada: el fuego del fondo y las pruebas del golpecito y del aviso de adherencia. Se llama en cada fotograma. */
  update(): void {
    if (this.current === 'feel') this.updateGrip();
    if (this.current && this.current !== 'results') this.flames.update(performance.now());
    if (this.current !== 'handheld') return;
    const { sensor, force, felt } = this.actions.knock(), strength = this.find('handheld', 'strength'), text = felt ? 'Boost!' : TRIAL[sensor], trial = this.find('handheld', 'trial');
    if (trial.textContent !== text) trial.textContent = text;
    trial.classList.toggle('felt', felt);
    strength.hidden = sensor !== 'ready';
    strength.classList.toggle('felt', felt);
    strength.style.setProperty('--level', force.toFixed(2));
  }

  private updateGrip(): void {
    const { load, tension, sliding } = this.actions.grip.trial(), { grip } = this.settings, limit = this.find('feel', 'limit'), trial = this.find('feel', 'trial');
    const text = sliding ? 'Sliding: ease off to grip again' : tension > 0 ? 'Close to the limit' : `Grip used: ${Math.round(Math.min(1, load) * 100)}%`;
    if (trial.textContent !== text) trial.textContent = text;
    limit.classList.toggle('warned', tension > 0);
    limit.classList.toggle('slipped', sliding);
    limit.hidden = trial.hidden = !inHand(grip) && !byEar(grip);
    limit.style.setProperty('--level', Math.min(1, load / TRIAL_FULL).toFixed(3));
    limit.style.setProperty('--from', (startOf(grip) / TRIAL_FULL).toFixed(3));
    limit.style.setProperty('--edge', (1 / TRIAL_FULL).toFixed(3));
  }

  /** Cierra la pantalla y vuelve a la anterior. */
  back(): void {
    this.reveal(this.trail.pop() ?? null);
    // Lo que se haya cambiado en ella puede contarse en la de debajo.
    if (this.current) this.menus[this.current].refresh();
  }

  /** Es una pantalla que se abre encima de otra cosa y se cierra volviendo a ella. */
  get nested(): boolean { return this.trail.length > 0 || this.current === 'help' || this.current === 'volume' || this.current === 'options' || this.current === 'gp' || this.current === 'handheld' || this.current === 'feel'; }

  /** Abre las opciones de GP Race. @param saved la copa a medias, si hay alguna */
  openGrandPrix(saved: Championship | null): void {
    this.saved = saved;
    this.menus.gp.refresh();
    this.open('gp');
  }

  /** Lo que se dice de empezar una copa. */
  private fresh(about: string): string { return this.saved ? 'Replaces the one you have halfway' : about; }

  /** Cambia lo que se ofrece según a qué se juegue. @param cup el campeonato, si es una de sus carreras; @param editing si se puede ir al editor con esta pista */
  setPlan({ mode, players, from, online, making }: Plan, cup: Championship | null = null, editing: Editing = null): void {
    this.shared = players > 1;
    this.hunt = mode === 'death';
    this.testing = from !== undefined;
    this.shipTest = this.testing && !making;
    this.editing = editing;
    this.online = online === true;
    this.cup = cup;
    for (const menu of Object.values(this.menus)) menu.refresh();
  }

  handle(input: Buttons): void { if (this.current) this.menus[this.current].handle(input); }

  /**
   * Clasificación completa, o las vueltas de quien corre solo; se vuelve a llamar mientras van llegando los demás.
   * @param cup el campeonato con esta carrera ya sumada, si es de alguno: la clasificación es la que puntúa, y no cambia
   */
  showResults(outcome: Outcome, cup: { readonly verdict: Verdict; readonly championship: Championship } | null = null): void {
    const { race, seats, race: { players, racers, standings } } = outcome, mine = racers.slice(0, players);
    const order = cup ? outcome.arrivals.map(({ id }) => racers[id]) : standings.order, facts = players > 2 ? [...this.facts(mine[0], outcome), ...crowdFacts(race, mine)] : players > 1 ? this.duelFacts(race, mine, outcome.lap) : this.facts(mine[0], outcome);
    const points = cup?.verdict === 'scored' ? new Map(cup.championship.table().map(({ id, gained }) => [id, gained])) : null;
    if (cup) {
      this.verdict = cup.verdict;
      const { spares, round, cup: { courses } } = cup.championship;
      facts.push(cup.verdict === 'over' ? ['No spare ships left', `Out of the cup in race ${round + 1} of ${courses.length}`] : ['Spare ships', String(spares)]);
      this.menus.results.reset();
    }
    if (outcome.code) facts.push(['Course code', outcome.code]);
    this.find('results', 'title').textContent = cup?.verdict === 'over' ? 'Game over' : seats < players ? remoteTitle(race, mine, order.length) : players > 1 ? duelTitle(mine) : outcome.race.hunt && mine[0].finishSteps > 0 ? 'Nobody left' : ending(mine[0], order.length);
    this.fill(this.find('results', 'summary'), facts);
    const list = this.find('results', 'table');
    list.classList.toggle('scored', points !== null);
    // Ni una carrera que no ha contado ni Death Race tienen clasificación que enseñar.
    list.hidden = order.length === 1 || outcome.race.hunt || (cup !== null && points === null);
    list.style.gridTemplateRows = `repeat(${Math.min(RESULT_ROWS, order.length)}, auto)`;
    list.replaceChildren(...order.map((r, i) => {
      const item = document.createElement('li');
      const person = r.id < players, crowd = players > 2;
      // Con mucha gente solo se resalta entera la fila propia; las de las demás personas, con una marca.
      item.classList.toggle('you', crowd ? r.id === 0 : person);
      item.classList.toggle('mate', crowd && person && r.id !== 0);
      if (person && players > 1 && (!crowd || r.id === 0)) item.style.background = playerColor(r.id);
      item.classList.toggle('out', r.retiredAt > 0);
      const steps = r.finishSteps || (cup && !outcome.arrivals[i].out ? outcome.arrivals[i].steps : 0), time = steps > 0 ? formatTime(steps) : r.retiredAt > 0 ? 'Out' : 'Racing';
      item.append(...[String(i + 1), race.nameOf(r.id), time, ...(points ? [`+${points.get(r.id) ?? 0}`] : [])].map((text) => Object.assign(document.createElement('span'), { textContent: text })));
      return item;
    }));
  }

  private facts(you: Racer, { race, lap: bestLap, best, record, gap, staffGap }: Outcome): Fact[] {
    const { laps } = race.standings, alone = race.racers.length === 1;
    const lap: Fact = ['Lap record', formatMark(bestLap)], kills: Fact[] = alone ? [] : [['KOs', killStars(you.kos)]];
    if (race.hunt) {
      const target: Fact = ['Best time', formatMark(best)];
      return you.finishSteps > 0 ? [['Time', formatTime(you.finishSteps) + (record ? ', record' : '')], target, ...kills] : [['Rivals left', String(race.left)], ['Time', formatTime(race.clock)], target, ...kills];
    }
    if (race.endless) return [['Laps', String(you.lapSteps.length)], ['Best lap', formatMark(fastest(you.lapSteps))], ...kills];
    if (you.finishSteps === 0) return [['Lap', `${Math.min(you.lap, laps)} of ${laps}`], lap, ...kills];
    if (alone) return [...you.lapSteps.map((steps, i): Fact => [`Lap ${i + 1}`, formatTime(steps)]), lap, ['Course record', formatMark(best) + (record ? ', new' : '')], ...(gap === null ? [] : [['Against the ghost', formatGap(gap)] as const]), ...(staffGap === null ? [] : [['Against the staff ghost', formatGap(staffGap) + (staffGap < 0 ? ', beaten' : '')] as const])];
    return [['Time', formatTime(you.finishSteps) + (record ? ', record' : '')], ['Best lap', formatTime(Math.min(...you.lapSteps))], lap, ...kills];
  }

  private duelFacts(race: RaceView, mine: readonly Racer[], lap: number): Fact[] {
    return [
      ...mine.map((r): Fact => [race.nameOf(r.id), [r.finishSteps === 0 && r.vehicle.present ? 'Still racing' : r.finishSteps > 0 ? `${ordinal(r.position)}, best lap ${formatTime(Math.min(...r.lapSteps))}` : ending(r, 0), ...(r.kos > 0 ? [`KOs ${killStars(r.kos)}`] : [])].join(', ')]),
      ['Lap record', formatMark(lap)],
    ];
  }

  private fill(list: HTMLElement, facts: readonly Fact[]): void {
    list.replaceChildren(...facts.map(([label, value]) => {
      const pair = document.createElement('div');
      pair.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
      return pair;
    }));
  }

  private panel(name: ScreenName, before: string, after: string): HTMLElement {
    const panel = document.createElement('section');
    // La clasificación va sobre la carrera; los submenús, en un recuadro con fuego, como los del original. Dentro se desplaza solo el contenido.
    panel.className = `screen ${name}${name === 'results' ? '' : ' fiery'}`;
    const body = document.createElement('div');
    body.className = 'body';
    body.innerHTML = `<div class="before">${before}</div><div class="after">${after}</div>`;
    body.insertBefore(this.menus[name].element, body.lastElementChild);
    panel.append(body);
    this.root.append(panel);
    return panel;
  }

  private find(screen: ScreenName, id: string): HTMLElement {
    const element = this.panels[screen].querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!element) throw new Error(`Missing element ${id} on screen ${screen}`);
    return element;
  }
}
