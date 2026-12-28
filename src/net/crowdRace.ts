import { AUTOPILOT, NO_ORDERS, keepGoing } from './orders';
import { SharedRace } from './sharedRace';

/** Pasos que se puede ir por delante de lo que ha cerrado el árbitro: segundo y medio. Más allá es que se ha perdido la conexión, y se espera. */
export const MOST_AHEAD = 90;
/** Quien entra con la carrera empezada la rehace desde el principio: tantos pasos por fotograma, para que no se quede todo parado. */
const CATCH_UP = 600;
/** Si lo cerrado va por delante de aquí en más de estos pasos, se salta hasta allí sin disimularlo. */
const LEAP = 8;
/** Pasos seguidos con el piloto automático para decir que alguien se ha ido, y para no contar con él al dar la carrera por acabada. */
const MISSING_STEPS = 180;
const GONE_STEPS = 600;

/**
 * Una carrera de muchos, con árbitro (bridge/src/referee.js). Las órdenes de todos van a él, que decide con cuáles se da cada paso y lo cuenta: esos
 * pasos están cerrados, y son iguales en todos los equipos. De ahí en adelante cada equipo se adelanta con lo que sabe, y lo demás lo supone. Nadie
 * espera a nadie: a quien no le llega algo a tiempo le corrigen lo suyo.
 */
export class CrowdRace extends SharedRace {
  /** Pasos que conviene ir por delante de lo cerrado para que las órdenes propias lleguen a tiempo (crowdWire.ts). */
  spare = 0;
  /** El jugador de este equipo ha acabado, en la meta o fuera, y es seguro: sus órdenes ya no cuentan. */
  done = false;
  /** Jugadores de los que se acaba de saber que se han ido sin terminar, con el número que tienen aquí. */
  readonly missing: number[] = [];
  private closed = 0;
  /** Las órdenes propias tal como se han dado. Las que valen son las que devuelve el árbitro. */
  private readonly mine: number[] = [];
  /** Pasos seguidos que lleva cada uno con el piloto automático. */
  private readonly idle: number[] = this.log.map(() => 0);
  private alone = false;

  get stuck(): boolean { return this.present - this.closed >= MOST_AHEAD; }
  /** Pasos cerrados por el árbitro, y los que se va por delante de ellos. */
  get closedSteps(): number { return this.closed; }
  get lead(): number { return this.present - this.closed; }
  /** Ya no hay contacto con los demás. */
  get detached(): boolean { return this.alone; }

  override reset(lead: number): void {
    this.mine.length = this.missing.length = 0;
    this.idle.fill(0);
    this.done = this.leapt = false;
    super.reset(lead);
  }

  /** Órdenes de un jugador que reparte el árbitro. @param first su primer paso; sin decirlo, van detrás de las que ya se tenían */
  hear(player: number, orders: readonly number[], first = this.log[player].length): void {
    const log = this.log[player];
    if (this.alone || first > log.length) return;
    log.length = first;
    for (const order of orders) log.push(order);
  }

  /** El árbitro ha cerrado los pasos hasta ese. */
  close(step: number): void { if (!this.alone) this.closed = Math.max(this.closed, Math.min(step, ...this.log.map(({ length }) => length))); }

  /** Las órdenes propias desde un paso. */
  since(first: number): readonly number[] { return this.mine.slice(first); }

  /** Se acabó el contacto con los demás: la carrera sigue solo aquí, y sus naves van con el piloto automático. */
  detach(): void {
    if (this.alone) return;
    this.alone = true;
    this.fill();
  }

  /** Sin árbitro, cada paso vale según se da. */
  private fill(): void {
    this.closed = this.present;
    this.log.forEach((log, player) => { for (let step = log.length; step < this.present; step++) log.push(player === this.me ? this.mine[step] : AUTOPILOT); });
  }

  rewind(): void {
    this.hush();
    this.leapt = false;
    this.missing.length = 0;
    const known = Math.min(this.closed, this.settled + CATCH_UP), behind = known - this.present;
    if (known <= this.settled) return;
    for (let step = this.present; step < known; step++) this.mine[step] = this.log[this.me][step];
    this.redo(known);
    if (behind <= LEAP) return;
    this.leapt = true;
    this.calm();
    for (const d of this.drift) d.set(0, 0, 0);
    // Aún queda carrera por rehacer: ya se adelantará cuando la alcance.
    if (known < this.closed) return;
    for (let i = 0; i < this.spare; i++) {
      this.note(keepGoing(this.mine[this.present - 1] ?? NO_ORDERS));
      this.simulate(this.present++);
    }
  }

  protected note(orders: number): void {
    this.mine[this.present] = orders;
    if (!this.alone) return;
    for (let player = 0; player < this.players; player++) this.log[player][this.present] = player === this.me ? orders : AUTOPILOT;
    this.closed = this.present + 1;
  }

  protected orderOf(player: number, step: number): number {
    const log = this.log[player];
    if (step >= this.closed && player === this.me) return this.mine[step];
    return step < log.length ? log[step] : keepGoing(log[log.length - 1] ?? NO_ORDERS);
  }

  protected isGone(player: number): boolean { return this.idle[player] >= GONE_STEPS || (this.alone && player !== this.me); }

  protected override settle(): void {
    const { idle, log, settled, race: { racers } } = this;
    for (let player = 0; player < idle.length; player++) {
      idle[player] = log[player][settled - 1] === AUTOPILOT ? idle[player] + 1 : 0;
      if (idle[player] === MISSING_STEPS && !this.alone && racers[player].finishSteps === 0 && racers[player].vehicle.present) this.missing.push(this.idOf(player));
    }
    super.settle();
    this.done = this.out[0] || this.racers[0].finishSteps > 0;
  }
}
