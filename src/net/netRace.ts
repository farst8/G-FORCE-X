import { AUTOPILOT, NO_ORDERS, keepGoing } from './orders';
import { SharedRace } from './sharedRace';

/** Pasos que se puede ir por delante de lo último que se sabe seguro de los demás: un cuarto de segundo. Más allá se les espera. */
export const MOST_AHEAD = 15;

/** Una carrera entre equipos que se hablan de tú a tú: cada uno manda sus órdenes a los demás, y un paso es seguro cuando se tienen las de todos. */
export class NetRace extends SharedRace {
  /** Los que se han ido. */
  private readonly gone: boolean[] = this.log.map(() => false);

  get stuck(): boolean { return this.guessed >= MOST_AHEAD; }

  override reset(lead: number): void {
    for (const log of this.log) log.length = 0;
    this.gone.fill(false);
    super.reset(lead);
  }

  /** Órdenes ajenas que han llegado: las de unos pasos seguidos. Las que ya se tenían no cuentan. @param player su número en la carrera */
  hear(player: number, first: number, orders: readonly number[]): void {
    const log = this.log[player];
    if (player === this.me || this.gone[player] || first > log.length) return;
    for (let i = log.length - first; i < orders.length; i++) log.push(orders[i]);
  }

  /** Pasos de los que se tienen las órdenes de un jugador. */
  heard(player: number): number { return this.log[player].length; }

  /** Las órdenes propias desde un paso. */
  since(first: number): readonly number[] { return this.log[this.me].slice(first); }

  /** Un jugador se ha ido: a partir de la última orden suya que se tiene, lleva su nave el piloto automático. */
  part(player: number): void { this.gone[player] = true; }
  hasLeft(player: number): boolean { return this.gone[player]; }
  protected isGone(player: number): boolean { return this.gone[player]; }

  rewind(): void {
    this.hush();
    const known = Math.min(this.present, ...this.log.map((log, player) => (this.gone[player] ? Infinity : log.length)));
    if (known > this.settled) this.redo(known);
  }

  protected note(orders: number): void { this.log[this.me].push(orders); }

  protected orderOf(player: number, step: number): number {
    const log = this.log[player];
    return step < log.length ? log[step] : this.gone[player] ? AUTOPILOT : keepGoing(log[log.length - 1] ?? NO_ORDERS);
  }
}
