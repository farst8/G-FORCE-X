import type { Dice } from '../math/random';
import type { Race } from '../race/race';
import type { Track } from '../track/track';
import { CrowdRace } from './crowdRace';
import { CrowdWire } from './crowdWire';
import type { Message } from './link';
import type { Lobby, Match, Member, NetPilot, RoomRules, Terms, Tie, TieNews, Whereabouts } from './lobby';
import { PlanReader, isPlace, namesOf, pilotFrom, planOf, printFrom, termsFrom, whole } from './lobby';
import type { Farewell } from './partyLink';
import { PartyLink, partyAt } from './partyLink';
import type { RoomNews } from './room';

/** Gente que cabe en una sala: las naves que hay en la pista (bridge/src/party.js, SEATS). */
export const MOST_PLAYERS = 30;

export interface PartyNews extends RoomNews {
  /** Ya se está en la sala: quien la abre, en cuanto tiene asiento; los demás, cuando quien manda les ha dicho a qué se corre. */
  readonly entered: () => void;
  /** Aún no se ha llegado a entrar, y hay algo que decir. */
  readonly waiting: (notice: string) => void;
}

/** Lo que se sabe de otro. */
interface Guest {
  readonly pilot: NetPilot;
  readonly where: Whereabouts;
  readonly ready: number;
  readonly originals: string;
}

const FAREWELLS: Record<Farewell, string> = {
  full: `That room is full: there are ${MOST_PLAYERS} players in it already`, version: 'Different versions of the game: everybody in a room needs the same one',
  hosted: 'That code is taken. Create another room', lost: 'The connection was lost',
};
const NOBODY = 'Nobody is ready yet';

/**
 * Una sala de hasta treinta, por el puente. Cada uno cuenta a los demás quién es y si está listo; uno manda, y es quien elige la pista y da la salida
 * con los que estén listos. Los que no lo estén se quedan en la sala, y se puede llegar o irse en cualquier momento. Si quien manda se va, manda el
 * que más tiempo lleva. No se da por bueno nada de lo que llega sin mirarlo.
 */
export class Party implements Lobby {
  readonly crowded = true;
  readonly bridged = true;
  private readonly link: PartyLink;
  private readonly guests = new Map<number, Guest>();
  /** Todos los asientos ocupados, el propio y el de quien manda. */
  private seats: readonly number[] = [];
  private seat = -1;
  private hostSeat = -1;
  private here: Whereabouts = 'room';
  /** Con qué condiciones se está listo, por su número. */
  private readyFor = -1;
  private revision = 0;
  private entered = false;
  /** Lo último que ha pasado y conviene saber. */
  private remark = '';
  /** Lo que propone quien manda no se puede correr aquí: falta el archivo del cartucho. */
  private lacking = false;
  private readonly coming: PlanReader;
  private round = 0;
  private match: Match | null = null;
  private going = false;
  private ended = false;

  constructor(bridge: string, code: string, opener: boolean, private pilot: NetPilot, private agreed: Terms, private readonly rules: RoomRules, private readonly news: PartyNews) {
    this.coming = new PlanReader(rules.courses);
    this.link = new PartyLink(partyAt(bridge, code), opener, rules.version, {
      seats: (me, host, seats, arrived) => this.sit(me, host, seats, arrived),
      message: (from, message) => this.take(from, message),
      go: (round, late) => this.go(round, late),
      cut: () => {
        if (this.entered) this.news.changed();
      },
      closed: (why) => this.finish(FAREWELLS[why]),
    });
  }

  get host(): boolean { return this.seat >= 0 && this.seat === this.hostSeat; }
  get me(): NetPilot { return this.pilot; }
  get terms(): Terms { return this.agreed; }
  get ready(): boolean { return this.readyFor === this.revision; }
  get delay(): number { return this.link.delay / 2; }
  /** Hay conexión con el puente. */
  get open(): boolean { return this.link.open; }
  get hostName(): string { return this.host ? this.pilot.name : this.nameOf(this.hostSeat); }
  get awaited(): string { return 'the others'; }
  get notice(): string {
    if (!this.link.open) return 'Connection lost. Trying to get back…';
    if (this.hostSeat < 0) return 'Waiting for the one who opened the room…';
    return this.lacking ? 'They have chosen an original course: add your cartridge file to race on it' : this.remark;
  }

  get members(): readonly Member[] {
    const { pilot, seat, hostSeat } = this;
    return [
      { seat, name: pilot.name, pilot, ready: this.ready, where: this.here, host: this.host, me: true },
      ...this.seats.filter((one) => one !== seat).map((one): Member => {
        const guest = this.guests.get(one);
        return { seat: one, name: this.nameOf(one), pilot: guest?.pilot ?? null, ready: this.isReady(guest), where: guest?.where ?? 'room', host: one === hostSeat, me: false };
      }),
    ];
  }

  /** En las del cartucho corren los que tengan las mismas: basta con que haya otro. */
  get originalsTrouble(): string { return this.guests.size === 0 || [...this.guests.values()].some((guest) => this.sharesOriginals(guest)) ? '' : 'Nobody else in the room has added the same original courses'; }

  private nameOf(seat: number): string { return this.guests.get(seat)?.pilot.name || `Player ${seat + 1}`; }
  private sharesOriginals({ originals }: Guest): boolean { return originals !== '' && originals === this.rules.courses.originals(); }
  private isReady(guest: Guest | undefined): boolean { return guest !== undefined && guest.ready === this.revision && guest.where === 'room'; }

  setPilot(pilot: NetPilot): void {
    this.pilot = pilot;
    this.tellPilot();
  }

  setTerms(terms: Terms): void {
    if (!this.host) return;
    const same = terms.course === this.agreed.course;
    this.agreed = terms;
    this.lacking = false;
    this.revision++;
    // La pista solo se manda si es otra: quien la tenga ya no la necesita dos veces.
    if (same) this.tellTerms();
    else this.brief();
    this.news.changed();
  }

  /** Quien manda no espera a nadie: al decir que está listo, salen con él los que ya lo estén. */
  setReady(ready: boolean): void {
    if (this.lacking && ready) return;
    this.remark = '';
    if (this.host) {
      if (ready) this.start();
    } else {
      this.readyFor = ready ? this.revision : -1;
      this.tellPilot();
    }
    this.news.changed();
  }

  goTo(here: Whereabouts): void {
    if (here !== 'room') this.readyFor = -1;
    this.here = here;
    this.tellPilot();
  }

  loaded(): void { if (this.match) this.link.tell(`!ready ${this.round} 0`); }

  quit(): void {
    if (this.match) this.link.tell(`!quit ${this.match.round}`);
    this.match = null;
    this.going = false;
    this.goTo('room');
  }

  leave(): void {
    if (this.ended) return;
    this.ended = true;
    this.link.leave();
  }

  /** Las órdenes de todos van al puente, que las reparte. */
  join(match: Match, race: Race, track: Track, dice: Dice, { announce, heard }: TieNews): Tie {
    const net = new CrowdRace(race, track, dice, match.seed, match.me, namesOf(match));
    const wire = new CrowdWire(net, match.round, this.link, {
      heard,
      // De uno mismo no se dice: si se ha perdido la conexión ya lo cuenta la pantalla. Puede que aún esté cargando la pista, o que vuelva.
      left: (id) => {
        if (id !== 0) announce(`${net.nameOf(id)} is away: the autopilot has their ship`);
      },
      split: () => {
        console.error(`Round ${match.round}: this race is not the same as the others any more`);
        announce('Your race is no longer the same as the others’: the results may not match');
      },
      alone: () => announce('The others are gone: you finish this race on your own'),
    });
    return { net, wire };
  }

  /** @param asks se quiere saber también quiénes son los demás */
  private tellPilot(to?: number, asks = false): void { this.link.send({ type: 'pilot', ...this.pilot, ready: this.readyFor, where: this.here, originals: this.rules.courses.originals(), asks }, to); }
  private tellTerms(to?: number): void { this.link.send({ type: 'terms', ...this.agreed, revision: this.revision, round: this.round }, to); }

  /** Alguien ha llegado, se ha ido o ha pasado a mandar. @param arrived quien acaba de sentarse es este equipo, o ha vuelto tras un corte */
  private sit(me: number, host: number, seats: readonly number[], arrived: boolean): void {
    const led = this.host;
    this.seat = me;
    this.hostSeat = host;
    this.seats = seats;
    for (const one of this.guests.keys()) if (!seats.includes(one)) this.guests.delete(one);
    // Se presenta a todos, y ellos contestan.
    if (arrived) this.tellPilot(undefined, true);
    if (this.host) {
      if (!led && this.entered) {
        this.readyFor = -1;
        this.remark = 'You choose the course now';
      }
      // Lo que haya cambiado mientras no había conexión no le ha llegado a nadie.
      if (arrived && this.entered) this.brief();
      this.enter();
    }
    if (this.entered) this.news.changed();
    else this.news.waiting(host < 0 ? '' : 'Going in…');
  }

  /** Pone al día a quien acaba de llegar, o a todos: a qué se corre y, si hace falta, la pista entera. */
  private brief(seat?: number): void {
    for (const part of planOf(this.agreed.course, this.rules.courses)) this.link.send(part, seat);
    this.tellTerms(seat);
  }

  private enter(): void {
    if (this.entered) return;
    this.entered = true;
    this.news.entered();
  }

  private finish(reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.news.closed(reason);
  }

  private take(from: number, message: Message): void {
    if (this.ended) return;
    if (message.type === 'pilot') this.meet(from, message);
    // Lo demás solo lo dice quien manda.
    else if (from !== this.hostSeat || this.host) return;
    else if (message.type === 'plan') this.coming.take(message);
    else if (message.type === 'terms') this.agree(message);
    else if (message.type === 'start') this.follow(message);
  }

  private meet(from: number, message: Message): void {
    const pilot = pilotFrom(message, this.rules.liveries), { where, ready, originals } = message;
    if (!pilot || !this.seats.includes(from) || !isPlace(where) || typeof ready !== 'number') return;
    this.guests.set(from, { pilot, where, ready, originals: printFrom(originals) });
    if (this.remark === NOBODY) this.remark = '';
    if (message.asks === true) {
      this.tellPilot(from);
      if (this.host) this.brief(from);
    }
    if (this.entered) this.news.changed();
  }

  private agree(message: Message): void {
    const { revision, round, course } = message, allows = (id: string): boolean => this.rules.courses.allows(id, true), terms = termsFrom(message, this.rules, allows);
    if (typeof revision !== 'number' || !whole(round, 2 ** 31)) return;
    this.revision = revision;
    this.round = Math.max(this.round, round);
    this.lacking = terms === null && typeof course === 'string';
    this.remark = '';
    if (terms) this.agreed = terms;
    if (!this.ready) this.readyFor = -1;
    this.enter();
    this.news.changed();
  }

  /** Da la salida con los que estén listos. */
  private start(): void {
    const { agreed, seat, guests } = this, ready = this.seats.filter((one) => one !== seat && this.isReady(guests.get(one)));
    if (this.match || !this.link.open) return;
    if (ready.length === 0) {
      this.remark = NOBODY;
      return;
    }
    const seats = [seat, ...ready], pilots = seats.map((one) => (one === seat ? this.pilot : guests.get(one)?.pilot)).filter((pilot) => pilot !== undefined).map((pilot, i): NetPilot => ({ ...pilot, name: pilot.name || `Player ${seats[i] + 1}` }));
    const match: Match = { ...agreed, round: this.round + 1, seed: Math.floor(Math.random() * 2 ** 31), pilots, me: 0 };
    this.link.tell(`!race ${match.round} ${seats.join()}`);
    this.link.send({ type: 'start', ...agreed, round: match.round, seed: match.seed, pilots, seats });
    this.begin(match);
  }

  /** Quien manda ha dado la salida. */
  private follow(message: Message): void {
    const { round, seed, pilots, seats } = message, terms = termsFrom(message, this.rules, (id) => this.rules.courses.allows(id, true));
    if (!whole(round, 2 ** 31)) return;
    this.round = Math.max(this.round, round);
    if (!terms || !whole(seed, 2 ** 31) || !Array.isArray(pilots) || !Array.isArray(seats) || pilots.length !== seats.length || pilots.length < 2 || pilots.length > MOST_PLAYERS) return;
    const all = pilots.map((pilot) => pilotFrom(pilot, this.rules.liveries)).filter((pilot) => pilot !== null), me = seats.indexOf(this.seat);
    if (me < 0 || this.match || all.length !== pilots.length) return;
    this.begin({ ...terms, round, seed, pilots: all, me });
  }

  private begin(match: Match): void {
    this.match = match;
    this.round = match.round;
    this.going = false;
    this.remark = '';
    this.goTo('race');
    this.news.start(match);
  }

  private go(round: number, late: boolean): void {
    if (this.match?.round !== round || this.going) return;
    this.going = true;
    this.news.go(late);
  }
}
