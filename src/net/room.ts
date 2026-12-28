import type { Dice } from '../math/random';
import type { Race } from '../race/race';
import type { Track } from '../track/track';
import type { Link, Message } from './link';
import type { Lobby, Match, Member, NetPilot, RoomRules, Terms, Tie, TieNews, Whereabouts } from './lobby';
import { PlanReader, isPlace, namesOf, pilotFrom, planOf, printFrom, termsFrom, whole } from './lobby';
import { NetRace } from './netRace';
import { Wire } from './wire';

export type { CourseShelf, Match, NetPilot, RoomRules, Terms, Whereabouts } from './lobby';
export { NAME_LENGTH, cleanName } from './lobby';

export interface RoomNews {
  /** Algo de lo que se enseña en la sala es distinto. */
  readonly changed: () => void;
  /** Los dos están listos: a cargar la pista. */
  readonly start: (match: Match) => void;
  /** Los dos la tienen cargada: a correr. @param late los demás ya habían salido */
  readonly go: (late: boolean) => void;
  /** El otro ha dejado la carrera, pero sigue en la sala. */
  readonly quit: () => void;
  /** Se acabó la sala, y por qué. */
  readonly closed: (reason: string) => void;
}

/** Lo que dos equipos ya conectados se cuentan antes y después de cada carrera. No se da por bueno nada de lo que llega sin mirarlo. */
export class Room implements Lobby {
  readonly crowded = false;
  readonly notice = '';
  other: NetPilot | null = null;
  /** Dónde está el otro. */
  where: Whereabouts = 'room';
  /** Lista de espera: cada uno dice con qué condiciones está listo, por el número que tenían. */
  private mineReady = -1;
  private otherReady = -1;
  private revision = 0;
  private here: Whereabouts = 'room';
  /** Huella de las pistas del cartucho que tiene el otro. */
  private theirOriginals = '';
  /** La última pista que se ha contado, y la que está llegando. */
  private told = '';
  private readonly coming: PlanReader;
  private round = 0;
  private match: Match | null = null;
  private loadedHere = false;
  private loadedThere = false;
  private ended = false;

  constructor(readonly link: Link, readonly host: boolean, private pilot: NetPilot, private agreed: Terms, private readonly rules: RoomRules, private readonly news: RoomNews) {
    this.coming = new PlanReader(rules.courses);
    link.onMessage = (message) => { if (!this.ended) this.take(message); };
    link.onClose = () => this.finish('The connection was lost');
    link.send({ type: 'hello', version: rules.version });
    this.tellPilot();
    if (host) this.tellTerms();
  }

  get me(): NetPilot { return this.pilot; }
  get terms(): Terms { return this.agreed; }
  get ready(): boolean { return this.mineReady === this.revision; }
  get otherIsReady(): boolean { return this.other !== null && this.otherReady === this.revision; }
  /** Cómo se llama al otro. */
  get otherName(): string { return this.other?.name || `Player ${this.host ? 2 : 1}`; }
  /** Tiene el otro las pistas de su cartucho, y son las mismas que las de aquí. */
  get otherHasOriginals(): boolean { return this.theirOriginals !== ''; }
  get sameOriginals(): boolean { return this.otherHasOriginals && this.theirOriginals === this.rules.courses.originals(); }
  /** ¿Pueden correr en ella los dos, tal como están ahora? */
  allows(course: string): boolean { return this.rules.courses.allows(course, this.sameOriginals); }
  /** Lo que tarda un mensaje en llegar, en ms. */
  get delay(): number { return this.link.delay / 2; }
  get bridged(): boolean { return this.link.bridged; }
  get awaited(): string { return this.otherName; }
  get hostName(): string { return this.host ? this.pilot.name : this.otherName; }
  get members(): readonly Member[] {
    const { host, pilot, other, where } = this;
    return [
      { seat: host ? 0 : 1, name: pilot.name, pilot, ready: this.ready, where: this.here, host, me: true },
      { seat: host ? 1 : 0, name: this.otherName, pilot: other, ready: this.otherIsReady, where, host: !host, me: false },
    ];
  }
  get originalsTrouble(): string {
    if (this.sameOriginals) return '';
    return this.otherHasOriginals ? 'Your cartridge files are not the same: their courses do not match' : `${this.otherName} has not added the original courses: you both need the cartridge file`;
  }

  /** Los dos se mandan sus órdenes directamente. */
  join(match: Match, race: Race, track: Track, dice: Dice, { announce, heard }: TieNews): Tie {
    const net = new NetRace(race, track, dice, match.seed, match.me, namesOf(match)), other = 1 - match.me;
    const wire: Wire = new Wire(net, match.round, [{ player: other, link: this.link }], {
      heard,
      left: () => {
        const { finishSteps, vehicle } = net.racers[1];
        if (finishSteps === 0 && vehicle.present) announce(`${net.nameOf(1)} is gone: the autopilot has their ship`);
      },
      split: () => {
        console.error(`Round ${match.round}: the two races are not the same any more`);
        wire.lose(other);
      },
    });
    return { net, wire };
  }

  setPilot(pilot: NetPilot): void {
    this.pilot = pilot;
    this.tellPilot();
  }

  /** Solo quien ha creado la sala. El otro tiene que volver a decir que está listo. */
  setTerms(terms: Terms): void {
    if (!this.host) return;
    this.agreed = terms;
    this.revision++;
    this.tellTerms();
    this.news.changed();
  }

  setReady(ready: boolean): void {
    this.mineReady = ready ? this.revision : -1;
    this.tellPilot();
    this.news.changed();
    this.tryStart();
  }

  /** Dice dónde se está. Fuera de la sala no se puede estar listo. */
  goTo(here: Whereabouts): void {
    if (here !== 'room') this.mineReady = -1;
    this.here = here;
    this.tellPilot();
  }

  /** La pista de la carrera acordada ya está cargada aquí. */
  loaded(): void {
    if (!this.match) return;
    this.loadedHere = true;
    this.link.send({ type: 'loaded', round: this.round });
    this.tryGo();
  }

  /** Se deja la carrera, y se vuelve a la sala. */
  quit(): void {
    if (this.match) this.link.send({ type: 'quit', round: this.round });
    this.match = null;
    this.goTo('room');
  }

  /** Se deja la sala. */
  leave(): void {
    if (this.ended) return;
    this.ended = true;
    this.link.send({ type: 'bye' });
    // El adiós tiene que salir antes de que se cierre la puerta.
    setTimeout(() => this.link.close(), 200);
  }

  private tellPilot(): void { this.link.send({ type: 'pilot', ...this.pilot, ready: this.mineReady, where: this.here, originals: this.rules.courses.originals() }); }
  private tellTerms(): void {
    this.tellPlan(this.agreed.course);
    this.link.send({ type: 'terms', ...this.agreed, revision: this.revision });
  }

  /** Antes de proponer una pista que el otro no tiene, se le manda. */
  private tellPlan(course: string): void {
    if (course === this.told) return;
    this.told = course;
    for (const part of planOf(course, this.rules.courses)) this.link.send(part);
  }

  private finish(reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.link.close();
    this.news.closed(reason);
  }

  private take(message: Message): void {
    switch (message.type) {
      case 'hello':
        if (message.version !== this.rules.version) this.finish('Different versions of the game: copy the whole game folder from one computer to the other');
        break;
      case 'pilot': {
        const pilot = pilotFrom(message, this.rules.liveries), { where, ready, originals } = message;
        if (!pilot || !isPlace(where) || typeof ready !== 'number') break;
        this.other = pilot;
        this.where = where;
        this.otherReady = ready;
        this.theirOriginals = printFrom(originals);
        this.news.changed();
        this.tryStart();
        break;
      }
      case 'plan': if (!this.host) this.coming.take(message); break;
      case 'terms': {
        const terms = termsFrom(message, this.rules, (course) => this.allows(course));
        if (this.host || !terms || typeof message.revision !== 'number') break;
        this.agreed = terms;
        this.revision = message.revision;
        this.news.changed();
        break;
      }
      case 'start': {
        const terms = termsFrom(message, this.rules, (course) => this.allows(course)), { round, seed, pilots } = message, all = Array.isArray(pilots) && pilots.length === 2 ? pilots.map((pilot) => pilotFrom(pilot, this.rules.liveries)) : [];
        if (this.host || !terms || !whole(round, 2 ** 31) || !whole(seed, 2 ** 31) || all.length !== 2 || !all.every((pilot) => pilot !== null)) break;
        this.begin({ ...terms, round, seed, pilots: all, me: 1 });
        break;
      }
      case 'loaded':
        if (message.round !== this.round || !this.match) break;
        this.loadedThere = true;
        this.tryGo();
        break;
      case 'go': if (!this.host && message.round === this.round && this.match) this.news.go(false); break;
      case 'quit':
        this.where = 'room';
        if (message.round === this.round && this.match) this.news.quit();
        break;
      case 'bye': this.finish(`${this.otherName} has left the room`); break;
      default: break;
    }
  }

  /** Quien ha creado la sala da la salida en cuanto ve que los dos están listos con lo mismo. */
  private tryStart(): void {
    const { host, other, agreed, pilot } = this;
    if (!host || !other || !this.ready || !this.otherIsReady || this.match || this.where !== 'room' || !this.allows(agreed.course)) return;
    const match: Match = { ...agreed, round: this.round + 1, seed: Math.floor(Math.random() * 2 ** 31), pilots: [pilot, other], me: 0 };
    this.link.send({ type: 'start', ...agreed, round: match.round, seed: match.seed, pilots: match.pilots });
    this.begin(match);
  }

  private begin(match: Match): void {
    this.match = match;
    this.round = match.round;
    this.loadedHere = this.loadedThere = false;
    this.otherReady = -1;
    this.goTo('race');
    this.news.start(match);
  }

  /** Con la pista cargada en los dos, se sale a la vez: quien avisa espera lo que tarda el aviso en llegar. */
  private tryGo(): void {
    const { match } = this;
    if (!this.host || !match || !this.loadedHere || !this.loadedThere) return;
    this.link.send({ type: 'go', round: this.round });
    setTimeout(() => { if (this.match === match && !this.ended) this.news.go(false); }, this.delay);
  }
}
