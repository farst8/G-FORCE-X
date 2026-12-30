import type { DriveInput } from '../input/driveInput';
import { neutralInput } from '../input/driveInput';
import { clamp } from '../math/vec3';
import * as C from '../physics/constants';
import type { Rules } from '../physics/rules';
import { OWN_RULES } from '../physics/rules';
import { Autopilot } from '../track/autopilot';
import type { CornerLimits } from '../track/cornerLimits';
import { LeapPilot } from '../track/leapPilot';
import type { GroundKind, LeapPad, Track, TrackZone } from '../track/track';
import { createFrame, isSteep } from '../track/track';
import type { Difficulty } from './difficulty';
import type { Racer } from './racer';
import { shortcutsOf } from './shortcuts';

/** Lo que cada rival puede ver de la carrera. */
export interface RaceField {
  readonly racers: readonly Racer[];
  /** Los que llevan personas. */
  readonly players: readonly Racer[];
  readonly laps: number;
  /** Pasos desde la salida. */
  readonly clock: number;
}

// Referencia: cpu.c, Cpu_GenerateInputs.
/** Cada rival decide una vez cada cuatro pasos, por turnos. */
const DECISION_STEPS = 4;
/** Velocidad extra por cada unidad de retraso respecto al plan, y respecto al jugador. */
const PLAN_GAIN = 0.05;
const HUNT_GAIN = 0.01;
/** Retraso a partir del cual se corre al máximo y se usa el boost. */
const FAR_BEHIND = 1000;
const BOOST_BEHIND = 200;
const HUNT_RANGE = 2000;
const GAP_REFRESH_STEPS = 256;
/** En Death Race, quien se ha quedado atrás no persigue: afloja a esta parte de su ritmo y espera a que el jugador dé la vuelta (propio). */
const AMBUSH = 0.6;
/** Alcance de los ataques: distancia a lo largo de la pista y entre carriles. */
const ATTACK_AHEAD = 184;
const ATTACK_ASIDE = 92;
/** Último puesto de una parrilla completa. */
const LAST_RANK = 28;
/** El doble toque se teclea en los pasos 3 y 1 de una cuenta de 5, como en el original. */
const TAP_COUNT = 5;
/** Tregua tras la salida, con la parrilla todavía apretada. */
const TRUCE_STEPS = 6 * C.STEPS_PER_SECOND;

// Ajustes propios para esta pista.
const LANE_SPEED = 5;
const WALL_MARGIN = 48;
const EDGE_MARGIN = 105;
/** Sin margen que recoja a quien pisa el borde de un tramo abierto, hay que dejar sitio también para el empujón de otra nave. */
const BARE_EDGE_MARGIN = 150;
const INSIDE_LINE = 95_000;
/**
 * Hasta dónde se cierran en las curvas, en partes de la media calzada, y cuánto conservan entonces de su carril de salida. Medido en los
 * fantasmas de quien juega: en curva va de media a un 40 % del centro hacia dentro, y uno de cada cuatro momentos, a más del 60 %.
 */
const INSIDE_ROOM = 0.45;
const KEEP_LANE = 0.75;
const PIT_SIGHT = 3200;
const PAD_SIGHT = 1500;
const NARROWS_SIGHT = 2600;
const PASS_ASIDE = 78;
/** Distancia a la que ve el hielo y el barro, y hueco que les deja (cpu.c, segmentDirt y segmentIce: 46 unidades). */
const GROUND_SIGHT = 2400;
const GROUND_ROOM = 46;
/** Cuánto más deprisa cambia de carril cuando lo que viene es barro: a su ritmo normal no llegaría a apartarse. */
const DODGE_URGENCY = 2.2;
/** Potencia mínima al levantar el pie: evita que el motor se apague y se encienda a cada paso. */
const MIN_POWER = 0.2;
const POWER_GAIN = 0.12;
/** Un atajo por el aire se decide a esta distancia de su banda, con tiempo para coger el turbo que lleva delante. */
const LEAP_SIGHT = 3600;
/** Y a esta otra se confirma: hay que ir ya lanzado y en el carril. Más cerca no daría tiempo a apartarse de la banda. */
const LEAP_CHECK = 1150;
const LEAP_KMH = 700;
const LEAP_ASIDE = 80;
/** Lo que puede faltar entonces para el centro del carril, en partes de la media anchura de la banda: basta con pisarla, aún se está acercando, y de ahí se apunta. */
const LEAP_WITHIN = 1.1;
/** Cuánto más deprisa se cambia de carril para coger un atajo: es un sitio exacto, y hay menos de tres segundos. */
const LEAP_URGENCY = 2;
/** Los mejores puestos se atreven más que los últimos con los atajos: tanto más el primero, y tanto menos el último. */
const LEAP_TALENT = 0.3;
/** Desde aquí se da prisa en apartarse de una banda que no va a usar: a la salida de una esquina se cae encima de ella, y sin velocidad no se llega a ningún sitio. */
const LEAP_SHY = 1900;
/** Lo que le puede faltar entonces para la velocidad que pide la banda: aún queda recta para cogerla, y casi siempre un turbo. */
const LEAP_SLACK = 60;
/** Al confirmar puede faltar más: queda algo de recta, y al pisar la banda se vuelve a mirar. */
const LEAP_RUN = 110;
/** Y lo que tiene que faltarle para la que lo haría pasarse de largo: si no, levanta el pie, y si aun así llega pasado, no salta. */
const LEAP_SPARE = 80;
/** A lo que se quiere pisar la banda, en km/h: más deprisa, girar hacia la caída rompe el agarre y se vuela de lado. Si la banda pide más, lo que pida y un poco. */
const LEAP_IDEAL = 900;
const LEAP_OVER = 50;
/** Dónde se decide por qué camino seguir en una bifurcación, y cuánto se atreven con el difícil respecto a un atajo por el aire. */
const FORK_SIGHT = 5200;
const FORK_NERVE = 0.78;
/** Pasada una banda en estas unidades, un impulso nuevo es de la siguiente. */
const RELAUNCH = 1000;
/** Quien va retrasado se atreve más. */
const LEAP_HURRY = 1.5;
/** Potencia mínima con la que se ataca el salto. */
const LEAP_POWER = 1.08;
/** Desde dónde se coge carrera para un hueco. */
const GAP_RUN_UP = 3500;
/** Cuánto hay que pasarse de lo que admite una curva para frenar de verdad: en las del cartucho hay huecos y turbos que acaban en una horquilla. */
const BRAKE_OVER = 1.15;
/** Y en una cresta con la pista de canto, cuando la pista no sujeta a quien se despega. */
const CREST_BRAKE_OVER = 1.04;
/** Energía por debajo de la cual se cuida la nave, en partes de la que cabe, y lo que se afloja entonces en las curvas. */
const FRAIL = 0.4;
const FRAIL_CORNERING = 0.86;
/** Energía con la que se atreve a gastar boost y con la que ya busca la recarga, en partes de la que cabe; más si el boost puede dejarlo a cero. */
const BOOST_ENERGY = 0.45;
const PIT_ENERGY = 0.55;
const BARE_BOOST_ENERGY = 0.62;
const BARE_PIT_ENERGY = 0.7;
/** Deriva a partir de la cual levanta el pie para recuperar el agarre, si las físicas no lo recogen en el borde (racer.c, sin acelerar se vuelve a agarrar). */
const SLIP = 3;
/** Pasos que mira por delante antes de girar sobre sí mismo: en plena curva, o junto a un borde abierto, el giro lo saca de la pista. */
const SPIN_AHEAD = 70;
/** Curvatura a partir de la cual el rival no gasta el boost. */
const BOOST_CURVATURE = 1 / 5000;
/** Y en las del cartucho tampoco lo gasta si lo que habrá al acabarse, a tantos pasos, no admite ir tanto más deprisa. */
const BOOST_STEPS = 80;
const BOOST_ROOM = 1.3;

/** A cuánto hay que pisar una banda para llegar, en km/h. Desde 700 es lo menos que se prueba (track/leapAim.ts): con algo menos también suele salir. */
const leastFor = ({ landing }: LeapPad): number => { const kmh = landing?.kmh ?? LEAP_KMH; return kmh > LEAP_KMH ? kmh : kmh - LEAP_SLACK; };

/** Un camino, y lo que se sabe de él. */
interface Way {
  readonly track: Track;
  readonly corners: CornerLimits;
  readonly pilot: Autopilot;
  readonly leaper: LeapPilot;
  /** Sus bandas de salto, sabiendo a dónde lleva cada una. */
  readonly bands: readonly LeapPad[];
  /** Suelo que rodea si puede. */
  readonly shunned: ReadonlyArray<TrackZone & { readonly kind?: GroundKind | 'mine' }>;
}

function wayOf(track: Track, corners: CornerLimits, hunted: boolean): Way {
  const { grounds, pits, mines } = track.zones;
  const shunned = Object.freeze([...grounds, ...(hunted ? pits : []), ...mines.map(({ s, lateral }) => ({ start: track.wrap(s - C.MINE_REACH), length: 2 * C.MINE_REACH, lateral, halfWidth: C.MINE_REACH, kind: 'mine' as const }))]);
  return { track, corners, pilot: new Autopilot(track), leaper: new LeapPilot(track), bands: shortcutsOf(track), shunned };
}

/** Conduce una nave rival: ritmo, trazada, adelantamientos, recarga, boost y ataques. */
export class RivalDriver {
  /** Carril que ocupa ahora mismo la nave, medido desde el centro. */
  lane = 0;
  private wantedLane = 0;
  private homeLane = 0;
  private targetSpeed = 0;
  private behind = 0;
  private huntGap = 0;
  private hunting = false;
  private charging = false;
  /** Cuánto se atreve con los atajos respecto a los demás de su nivel, según su puesto. */
  private nerve = 1;
  /** Hay barro o minas delante y se está apartando. */
  private dodging = false;
  private taps = 0;
  private spins = false;
  private boosts = false;
  /** Banda de salto que tiene delante, y si piensa usarla. */
  private band: LeapPad | null = null;
  private leaping = false;
  /** Carril exacto en el que quiere caer. */
  private readonly aim = { s: 0, lateral: 0 };
  /** Dónde y cuándo empezó el salto en curso. */
  private readonly takeoff = { distance: 0, clock: 0 };
  /** Lo ganado al plan por el aire en esta vuelta primera o en el resto de la carrera. */
  private bonus = 0;
  private bonusLap = 1;
  /** Parte de su ritmo que pierde en la vuelta en curso: nadie clava todas. Va de nada a lo que diga su nivel, y casi siempre es poco. */
  private slip = 0;
  private flying = false;
  /** Impulso de la banda en el paso anterior: si sube, ha pisado otra. */
  private lift = 0;
  /** Tiempo previsto para la primera vuelta y para el total de `laps`; de ahí en adelante se sigue al mismo ritmo. */
  private readonly plan = { firstLap: 0, race: 0, laps: 0 };
  /** Lo que sabe del camino por el que va: de la pista o del segundo, si lo hay. */
  private way: Way;
  private readonly ways: readonly Way[];
  /** Físicas que no recogen a quien se sale: aquí se cuida más. */
  private readonly bare: boolean;
  private readonly edgeMargin: number;
  private readonly boostEnergy: number;
  private readonly pitEnergy: number;
  /** Pista del cartucho: más rota que las nuestras, y con curvas que castigan más. */
  private readonly wary: boolean;
  private readonly ahead = createFrame();
  private readonly command = neutralInput();
  /** Va a coger el segundo camino en la próxima bifurcación. */
  private forks = false;
  private forkChosen = false;

  /** @param hunted en Death Race: ni recarga ni deja que lo pillen en la zona de energía (cpu.c, segmentPit) */
  constructor(track: Track, corners: CornerLimits, private readonly random: () => number, private readonly hunted = false, { openMargin, reserve }: Rules = OWN_RULES, besides?: CornerLimits) {
    this.ways = [wayOf(track, corners, hunted), ...(track.side && besides ? [wayOf(track.side.track, besides, hunted)] : [])];
    [this.way] = this.ways;
    this.wary = track.zones.rails.length > 0;
    this.bare = openMargin === 0;
    this.edgeMargin = openMargin > 0 ? EDGE_MARGIN : BARE_EDGE_MARGIN;
    this.boostEnergy = reserve > 0 ? BOOST_ENERGY : BARE_BOOST_ENERGY;
    this.pitEnergy = reserve > 0 ? PIT_ENERGY : BARE_PIT_ENERGY;
  }

  /** @param rank puesto previsto, desde 0; @param hunter si persigue a un jugador en lugar de seguir su plan; @param laps vueltas en las que se abren los huecos previstos */
  reset(me: Racer, rank: number, hunter: boolean, level: Difficulty, laps: number): void {
    const { surface } = me.vehicle;
    this.lane = this.wantedLane = this.homeLane = surface.lateral;
    this.hunting = hunter;
    this.charging = this.spins = this.boosts = false;
    this.nerve = 1 + LEAP_TALENT * (1 - (2 * rank) / LAST_RANK);
    this.lift = 0;
    this.leaping = this.flying = this.forks = this.forkChosen = false;
    [this.way] = this.ways;
    this.band = null;
    this.bonus = 0;
    this.bonusLap = 1;
    this.slip = 0;
    this.taps = 0;
    this.huntGap = 200;
    this.targetSpeed = level.raceKmh / C.KMH_PER_UNIT;
    // Tiempos previstos por puesto: los huecos crecen hacia la cola (cpu.c, func_i3_80116A50).
    const delay = (rank * level.gap + (level.gapGrowth * rank * (rank - 1)) / 2) * C.STEPS_PER_SECOND;
    const steps = (distance: number, kmh: number): number => (distance * C.KMH_PER_UNIT) / kmh;
    this.plan.laps = laps;
    this.plan.firstLap = steps(this.track.length, level.firstLapKmh) + delay / laps;
    this.plan.race = this.plan.firstLap + steps(this.track.length * (laps - 1), level.raceKmh) + (delay * (laps - 1)) / laps;
  }

  /** Deja de correr por su cuenta y va a por el jugador. */
  hunt(): void { this.hunting = true; }

  private get track(): Track { return this.way.track; }
  private get corners(): CornerLimits { return this.way.corners; }

  drive(me: Racer, field: RaceField, level: Difficulty): DriveInput {
    const v = me.vehicle;
    if (this.ways.length > 1) this.takeWay(v, level);
    this.followLeap(me, field, level);
    if (field.clock % DECISION_STEPS === me.id % DECISION_STEPS) this.decide(me, field, level);
    const pace = this.dodging ? LANE_SPEED * DODGE_URGENCY : this.leaping ? LANE_SPEED * LEAP_URGENCY : LANE_SPEED;
    this.lane += clamp(this.wantedLane - this.lane, -pace, pace);

    const shy = !this.leaping && !v.airborne && this.track.leapAhead(v.s, LEAP_SHY) !== null;
    Object.assign(this.command, this.way.pilot.drive(v, this.lane, Infinity, this.leaping, this.dodging || shy ? DODGE_URGENCY : this.leaping ? LEAP_URGENCY : 1));
    const { command } = this;
    if (this.leaping && this.band) this.way.leaper.steer(v, this.band, this.aim, command);
    command.accelerate = true;
    // Mantiene la velocidad pedida: la de equilibrio más una corrección por la diferencia.
    const cruise = (this.targetSpeed * (1 - C.DRAG_FORWARD)) / v.stats.thrustHigh;
    v.power = this.leaping ? (v.kmh > this.leapLimit() ? MIN_POWER : Math.max(LEAP_POWER, level.maxPower)) : clamp(cruise + (this.targetSpeed - v.speed) * POWER_GAIN, MIN_POWER, level.maxPower);
    // Un hueco se salta lanzado, vaya como vaya la carrera: quien llega despacio se queda corto.
    if (this.track.gapAhead(v.s, GAP_RUN_UP)) v.power = Math.max(v.power, 1);
    command.brake = (this.wary || this.bare) && !v.airborne && !this.leaping && v.speed > this.corners.at(v.s) * (this.bare && isSteep(v.surface.basis.up) ? CREST_BRAKE_OVER : BRAKE_OVER);
    if (this.bare && !v.airborne && v.ground !== 'ice' && Math.abs(v.localLateral) > SLIP) command.accelerate = command.strafeLeft = command.strafeRight = false;
    if (command.brake) command.accelerate = false;
    // Con el morro abajo se vuela menos, igual que un jugador experto.
    if (v.airborne && command.pitch === 0) command.pitch = -0.5;

    command.boostPressed = this.boosts;
    command.spinPressed = this.spins;
    command.strafeLeftPressed = command.strafeRightPressed = false;
    this.boosts = this.spins = false;
    if (this.taps !== 0) {
      const left = this.taps > 0, count = Math.abs(this.taps);
      if (count === 3 || count === 1) {
        if (left) command.strafeLeftPressed = true;
        else command.strafeRightPressed = true;
      }
      this.taps -= Math.sign(this.taps);
    }
    return command;
  }

  /** Al llegar a una bifurcación decide por dónde ir, y al cambiar de camino empieza a contar por el suyo. */
  private takeWay(v: Racer['vehicle'], level: Difficulty): void {
    const way = this.ways.find(({ track }) => track === v.track) ?? this.ways[0], [{ track, pilot }] = this.ways, { side } = track;
    if (way !== this.way) {
      this.way = way;
      this.lane = this.wantedLane = v.surface.lateral;
    }
    if (!side) return;
    const near = track.wrap(side.span.start - v.s) < FORK_SIGHT;
    // Por fuera no hay energía ni muros: quien va justo de una cosa o de la otra, por dentro.
    if (near && !this.forkChosen) this.forks = this.random() < level.leaps * FORK_NERVE && v.energy > v.stats.maxEnergy * this.pitEnergy;
    this.forkChosen = near;
    pilot.aside = near && this.forks;
  }

  /** Termina el atajo al volver al asfalto y suma al plan lo ganado: si no, el rival se pararía a esperar su hora. */
  private followLeap(me: Racer, field: RaceField, level: Difficulty): void {
    const { leaping, lift } = me.vehicle;
    // Quien cae justo encima de otra banda sale otra vez volando antes de haber rodado: el sitio al que apuntaba ya queda atrás.
    if (leaping && this.flying && lift > this.lift && this.band && this.track.wrap(me.vehicle.s - this.band.start) > RELAUNCH) {
      this.leaping = false;
      this.makeTheBest(me);
    }
    this.lift = lift;
    if (leaping && !this.flying) {
      this.takeoff.distance = me.distance;
      this.takeoff.clock = field.clock;
      // Y si al final le ha faltado velocidad, no se empeña: cae más cerca, en la pista.
      if (this.leaping && this.band && me.vehicle.kmh < leastFor(this.band)) this.leaping = false;
      else if (!this.leaping) this.makeTheBest(me);
    }
    if (!leaping && this.flying) {
      const pace = this.track.length / this.plan.firstLap, gained = me.distance - this.takeoff.distance - (field.clock - this.takeoff.clock) * pace;
      if (this.leaping && gained > 0) {
        this.bonus += gained;
        if (this.bonusLap === 1) this.plan.race -= gained / pace;
      }
      this.leaping = false;
    }
    this.flying = leaping;
    // Desde la segunda vuelta el plan parte del tiempo real de la primera, que ya cuenta sus atajos.
    if (this.bonusLap === 1 && me.lap > 1) this.bonus = 0;
    if (this.bonusLap !== me.lap) {
      // Elevado a uno y medio con una raíz, que da lo mismo en todos los navegadores; una potencia, no.
      const luck = this.random();
      this.slip = level.slips * luck * Math.sqrt(luck);
    }
    this.bonusLap = me.lap;
  }

  /** Quien pisa una banda sin querer, porque ha caído justo delante o lo han empujado, ya vuela: que al menos apunte a donde lleva. */
  private makeTheBest(me: Racer): void {
    const { s, speed, kmh } = me.vehicle, band = this.way.bands.find(({ start, length }) => this.track.wrap(s - start) < length + speed * 2);
    // Solo si se sabe desde qué velocidad se llega, y va a ella: si no, con las manos quietas se cae más cerca y mejor.
    if (!band?.landing?.kmh || kmh < leastFor(band)) return;
    this.band = band;
    this.leaping = true;
    this.aim.s = band.landing.s;
    this.aim.lateral = band.landing.lateral;
  }

  /** Elige si saltará la banda que viene. Quien va retrasado se arriesga más; quien llega lento o descolocado, se echa atrás. */
  private considerLeap(me: Racer, level: Difficulty): void {
    const v = me.vehicle, { s, lateral } = v.surface;
    if (v.leaping) return;
    const band = this.way.bands.find((one) => this.track.wrap(one.start + one.length - s) < LEAP_SIGHT) ?? null;
    if (band !== this.band) {
      this.band = band;
      this.leaping = !!band?.landing && this.random() < level.leaps * this.nerve * (this.behind > BOOST_BEHIND ? LEAP_HURRY : 1) && !this.wouldStarve(v, band);
      if (band?.landing) {
        this.lane = lateral;
        this.aim.s = band.landing.s;
        this.aim.lateral = band.landing.lateral + (this.random() - 0.5) * LEAP_ASIDE;
      }
    }
    if (!this.leaping || !band) return;
    const ahead = this.track.wrap(band.start - s), { kmh, most } = band.landing ?? {};
    if (ahead > LEAP_CHECK || ahead <= LEAP_CHECK - 2 * DECISION_STEPS * v.speed) return;
    const slow = v.kmh < (kmh === undefined ? LEAP_KMH : kmh - LEAP_RUN), fast = v.kmh > (most ?? Infinity) - LEAP_SPARE / 2;
    if (slow || fast || Math.abs(lateral - LeapPilot.lane(band)) > band.halfWidth * LEAP_WITHIN) this.leaping = false;
  }

  /** Lo más deprisa que conviene llegar a la banda que se va a usar, en km/h. */
  private leapLimit(): number {
    const { kmh = 0, most = Infinity } = this.band?.landing ?? {};
    return Math.min(Math.max(LEAP_IDEAL, kmh + LEAP_OVER), most - LEAP_SPARE);
  }

  /** Va justo de energía y el atajo pasa por encima de la recarga: mejor por el asfalto. */
  private wouldStarve({ energy, stats: { maxEnergy } }: Racer['vehicle'], { start, landing }: LeapPad): boolean {
    return landing !== null && energy < maxEnergy * this.pitEnergy && this.track.zones.pits.some((pit) => this.track.wrap(pit.start - start) < this.track.wrap(landing.s - start));
  }

  private decide(me: Racer, field: RaceField, level: Difficulty): void {
    this.setPace(me, field, level);
    this.considerLeap(me, level);
    if (this.leaping && this.band) this.wantedLane = LeapPilot.lane(this.band);
    else this.chooseLane(me, field, level);
    if (field.clock > TRUCE_STEPS && !this.leaping) this.considerAttack(me, field, level);
    const v = me.vehicle;
    this.track.sample(v.s + v.speed * 25, this.ahead);
    this.boosts = v.boostUnlocked && !v.boosting && !v.airborne && this.behind > BOOST_BEHIND
      && v.energy > v.stats.maxEnergy * this.boostEnergy && Math.abs(this.ahead.curvature) < BOOST_CURVATURE
      && (!(this.wary || this.bare) || this.corners.at(v.s + v.speed * BOOST_STEPS) > v.speed * BOOST_ROOM);
    // Como quien juega: si para llegar al otro lado de un atajo falta velocidad, se gasta en él.
    if (this.leaping) this.boosts = false;
    if (this.leaping && this.band && !v.airborne && v.boostUnlocked && !v.boosting && v.energy > v.stats.maxEnergy * this.boostEnergy && v.kmh < (this.band.landing?.kmh ?? LEAP_KMH)) this.boosts = true;
  }

  /** Velocidad pedida: la del plan de carrera, o la necesaria para vigilar a un jugador. */
  private setPace(me: Racer, field: RaceField, level: Difficulty): void {
    const { clock, laps } = field;
    const { length } = this.track;
    const lastStretch = me.lap >= laps && me.distance > length * (laps - 1 / 3);
    const prey = this.hunting && !lastStretch ? this.nearestPlayer(me, field) : null;
    const top = (level.raceKmh * level.maxPower) / (level.pace ?? 1) / C.KMH_PER_UNIT;

    const firstLap = me.lapSteps[0] ?? this.plan.firstLap;
    const pace = me.lap === 1 ? length / firstLap : (length * (this.plan.laps - 1)) / Math.max(1, this.plan.race - firstLap);
    // Lo que falla en esta vuelta no lo recupera: el plan se retrasa con él.
    this.bonus -= pace * this.slip * DECISION_STEPS;
    const planned = (me.lap === 1 ? clock * pace : length + (clock - firstLap) * pace) + this.bonus;
    if (prey) {
      if ((me.id + clock) % GAP_REFRESH_STEPS < DECISION_STEPS) this.huntGap = this.random() * 400 - 10;
      // En Death Race no se persigue a quien saca vueltas, sino a quien se tiene cerca.
      this.behind = (this.hunted ? this.gapTo(me, prey) : prey.distance - me.distance) + this.huntGap;
      const near = this.behind < HUNT_RANGE;
      this.targetSpeed = near ? prey.vehicle.speed + this.behind * HUNT_GAIN : this.hunted ? pace * AMBUSH : top;
      // En la primera vuelta nadie corre más que su plan.
      if (me.lap === 1) this.targetSpeed = Math.min(this.targetSpeed, pace * 1.08);
    } else {
      this.behind = planned - me.distance;
      this.targetSpeed = this.behind > FAR_BEHIND ? top : pace + this.behind * PLAN_GAIN;
    }
    this.targetSpeed = Math.min(clamp(this.targetSpeed, pace * 0.6, top), this.corners.at(me.vehicle.s) * level.cornering * (this.wary && me.vehicle.energy < me.vehicle.stats.maxEnergy * FRAIL ? FRAIL_CORNERING : 1));
  }

  private chooseLane(me: Racer, field: RaceField, level: Difficulty): void {
    const v = me.vehicle;
    const { energy, stats: { maxEnergy }, s } = v;
    this.track.sample(s + v.speed * 20, this.ahead);
    // Se cierra hacia el interior de la curva que viene, sin que todos acaben en el mismo carril.
    const most = this.ahead.halfWidth * INSIDE_ROOM, cut = clamp(this.ahead.curvature * INSIDE_LINE, -most, most);
    let lane = this.homeLane * KEEP_LANE * (1 - Math.abs(cut) / (2 * most)) + cut;

    if (!this.hunted && (this.charging ? energy > maxEnergy * 0.97 : energy < maxEnergy * this.pitEnergy)) this.charging = !this.charging;
    const pit = this.charging ? this.upcoming(this.track.zones.pits, s, PIT_SIGHT) : null;
    const pad = level.seeksPads ? this.upcoming(this.track.zones.boostPads, s, PAD_SIGHT) : null;
    const zone = pit ?? pad;
    if (zone) lane = zone.lateral + clamp(this.homeLane * 0.2, -zone.halfWidth * 0.5, zone.halfWidth * 0.5);

    // Se mira el suelo antes de buscar hueco y otra vez después: nadie adelanta por el barro si puede evitarlo.
    const { halfWidth: room } = v.surface;
    lane = this.avoidGrounds(this.avoidTraffic(me, field, this.avoidGrounds(lane, s, room)), s, room);
    // Se cuenta también el ancho que viene: a la salida del tubo hay que estar ya en el centro.
    const halfWidth = Math.min(this.ahead.halfWidth, v.surface.halfWidth, this.track.sample(s + NARROWS_SIGHT, this.ahead).halfWidth);
    const open = this.track.isOpen(s) || this.track.isOpen(s + v.speed * 25);
    const limit = Math.max(0, halfWidth - (open ? this.edgeMargin : WALL_MARGIN));
    this.wantedLane = clamp(lane, -limit, limit);
  }

  /** Rodea el hielo, el barro y lo demás que no quiere pisar por el lado más cercano a su carril. Si no dejan paso, sigue recto. */
  private avoidGrounds(lane: number, s: number, halfWidth: number): number {
    const { shunned } = this.way;
    this.dodging = false;
    if (shunned.length === 0) return lane;
    const near = shunned.filter((z) => this.track.wrap(z.start - s) < GROUND_SIGHT || this.track.wrap(s - z.start) < z.length), limit = halfWidth - WALL_MARGIN;
    const free = (l: number): boolean => Math.abs(l) <= limit && near.every((z) => Math.abs(l - z.lateral) >= z.halfWidth + GROUND_ROOM - 1);
    this.dodging = near.some((z) => z.kind === 'mud' || z.kind === 'mine');
    if (free(lane)) return lane;
    const ways = near.flatMap((z) => [z.lateral - z.halfWidth - GROUND_ROOM, z.lateral + z.halfWidth + GROUND_ROOM]).filter(free);
    return ways.length === 0 ? lane : ways.reduce((best, l) => (Math.abs(l - lane) < Math.abs(best - lane) ? l : best));
  }

  /** Busca hueco para adelantar: se aparta 92 unidades del que va delante (cpu.c, func_i3_80117A4C). */
  private avoidTraffic(me: Racer, field: RaceField, lane: number): number {
    const v = me.vehicle;
    let nearest = Infinity, chosen = lane;
    for (const other of field.racers) {
      if (other === me || !other.vehicle.present) continue;
      const gap = this.gapTo(me, other);
      const closing = v.speed - other.vehicle.speed;
      if (gap <= 0 || gap > 150 + Math.max(0, closing) * 40 || gap >= nearest) continue;
      const { lateral } = other.vehicle.surface;
      if (Math.abs(lateral - v.surface.lateral) > PASS_ASIDE && Math.abs(lateral - lane) > PASS_ASIDE) continue;
      nearest = gap;
      const side = v.surface.lateral === lateral ? Math.sign(-lateral || 1) : Math.sign(v.surface.lateral - lateral);
      const room = v.surface.halfWidth - WALL_MARGIN - side * lateral;
      chosen = lateral + (room > ATTACK_ASIDE ? side : -side) * ATTACK_ASIDE;
    }
    return chosen;
  }

  /** Con alguien al costado, a veces golpea; con un jugador justo detrás, a veces gira. */
  private considerAttack(me: Racer, field: RaceField, level: Difficulty): void {
    const v = me.vehicle;
    const { halfWidth, lateral } = v.surface;
    if (v.attack !== 'none' || v.airborne || this.taps !== 0 || halfWidth * 2 < ATTACK_AHEAD || this.track.isOpen(v.s + v.speed * 20)) return;
    for (const other of field.racers) {
      if (other === me || !other.vehicle.present || other.finishSteps > 0) continue;
      const gap = this.gapTo(me, other), aside = other.vehicle.surface.lateral - lateral;
      if (Math.abs(gap) > ATTACK_AHEAD || Math.abs(aside) > ATTACK_ASIDE * 1.4) continue;
      // Entre rivales también hay golpes, pero pocos: si no, la parrilla se vaciaría sola.
      const human = field.players.includes(other), rate = human ? 1 : 0.15;
      const roll = this.random();
      if (Math.abs(gap) < ATTACK_ASIDE && roll < level.sideAttack * rate) this.taps = Math.sign(aside || 1) * TAP_COUNT;
      else if (gap < 0 && human && roll < level.sideAttack * rate + level.spinAttack && !(this.bare && this.tricky(v))) this.spins = true;
      else continue;
      return;
    }
  }

  /** Si lo que viene pide ir agarrado: una curva justa o un borde sin muro. */
  private tricky({ s, speed }: Racer['vehicle']): boolean {
    return [0.5, 1].some((k) => this.track.isOpen(s + speed * SPIN_AHEAD * k) || this.corners.at(s + speed * SPIN_AHEAD * k) < speed * 1.1);
  }

  /** De los jugadores que siguen en carrera, el que tiene más cerca. */
  private nearestPlayer(me: Racer, field: RaceField): Racer | null {
    let nearest: Racer | null = null;
    for (const r of field.players) {
      if (r.finishSteps > 0 || r.retiredAt > 0) continue;
      if (!nearest || Math.abs(r.distance - me.distance) < Math.abs(nearest.distance - me.distance)) nearest = r;
    }
    return nearest;
  }

  /** Distancia con signo hasta otra nave, por el camino corto. */
  private gapTo(me: Racer, other: Racer): number {
    const d = this.track.wrap(other.vehicle.s - me.vehicle.s);
    return d > this.track.length / 2 ? d - this.track.length : d;
  }

  private upcoming(zones: readonly TrackZone[], s: number, sight: number): TrackZone | null {
    return zones.find((z) => this.track.wrap(z.start - s) < sight || this.track.wrap(s - z.start) < z.length) ?? null;
  }
}
