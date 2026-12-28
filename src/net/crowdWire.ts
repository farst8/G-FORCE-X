import { clamp } from '../math/vec3';
import type { CrowdRace } from './crowdRace';
import type { RaceWire } from './lobby';
import { SUM_EVERY } from './sharedRace';

/** Primer byte de los paquetes, y lo que miden sus cabeceras: órdenes de uno, reparto a todos y lo que se perdió quien vuelve (bridge/src/referee.js). */
const ORDERS = 4, SHARE = 5, PAST = 6;
const ORDERS_HEADER = 15, SHARE_HEADER = 8, PAST_HEADER = 7;
/** Órdenes que caben en un paquete. */
const MOST_ORDERS = 240;
/** Cada cuántos pasos se mandan las propias: veinte veces por segundo. */
const SEND_EVERY = 3;
/** Sin noticias del árbitro, a partir de aquí se dice. */
const QUIET_MS = 900;
/** El árbitro aún no sabe con cuánto margen llegan las órdenes. */
const UNKNOWN = -128;
/** Margen, en pasos, con que conviene que lleguen: con menos, al primer tropiezo de la red llegan tarde; con más, se va adivinando a los demás sin necesidad. */
const TIGHT = 3, LOOSE = 10;
/** Lo que se aprieta o se afloja el paso por cada uno de más o de menos, y como mucho: que no se note. */
const HURRY = 0.02, EASE = 0.01;
const MOST_HURRY = 0.08, MOST_EASE = 0.05;
/** Pasos que se va por delante de lo cerrado cuando ya no se mandan órdenes, y a partir de cuántos siempre es demasiado. */
const COAST = 14, FAR = 60;
const FIRST_SPARE = 15, MOST_SPARE = 45;

/** Por dónde se habla con el árbitro durante la carrera. */
export interface Courier {
  /** Ida y vuelta, en ms. */
  readonly delay: number;
  /** Lo anterior ya ha salido. */
  readonly clear: boolean;
  onPacket: (packet: DataView<ArrayBuffer>) => void;
  /** Se había cortado, y ya hay conexión otra vez. */
  onBack: () => void;
  /** El árbitro avisa de algo sobre una carrera. */
  onWord: (word: string, round: number) => void;
  sendPacket(packet: ArrayBuffer): void;
  tell(order: string): void;
}

export interface CrowdNews {
  /** Un jugador lleva un rato sin dar señales: su nave va con el piloto automático. @param id el número que tiene aquí */
  readonly left: (id: number) => void;
  /** Esta carrera ha dejado de ser la de los demás. */
  readonly split: () => void;
  /** Se ha perdido del todo el contacto con los demás: sigue solo aquí. */
  readonly alone: () => void;
  /** Ha llegado algo: aunque la ventana esté tapada y no haya fotogramas, el tiempo pasa. */
  readonly heard?: () => void;
}

/** Lleva las órdenes propias al árbitro y trae las de todos, y ajusta el paso para que las propias le lleguen a tiempo. */
export class CrowdWire implements RaceWire {
  private sent = 0;
  private turn = 0;
  private toldSum = 0;
  private rested = false;
  private finished = false;
  private heardAt: number;
  /** Con qué margen llegan las órdenes propias: de media, y cuánto varía. */
  private margin = (TIGHT + LOOSE) / 2;
  private wobble = 0;

  /** @param round número de la carrera en la sala */
  constructor(private readonly net: CrowdRace, private readonly round: number, private readonly courier: Courier, private readonly news: CrowdNews, private readonly now: () => number = () => performance.now()) {
    this.heardAt = now();
    net.spare = FIRST_SPARE;
    courier.onPacket = (packet) => {
      this.take(packet);
      news.heard?.();
    };
    courier.onBack = () => {
      // Lo que iba de camino se ha perdido por los dos lados.
      this.sent = net.closedSteps;
      courier.tell(`!ready ${round} ${net.closedSteps}`);
    };
    courier.onWord = (word, about) => {
      if (about !== round || this.finished) return;
      if (word === 'astray') news.split();
      else if (word === 'gone') this.partAll();
    };
  }

  /** Vuelta a empezar a contar el silencio: hasta ahora se estaba cargando la pista. */
  begin(): void { this.heardAt = this.now(); }

  /** A qué ritmo hay que correr: 1, algo más si las órdenes llegan justas, o algo menos si sobra tiempo. */
  get tempo(): number {
    const { net } = this, { lead } = net;
    if (net.detached) return 1;
    if (this.rested || lead > FAR) return 1 - clamp((lead - COAST) * EASE, -MOST_EASE, MOST_EASE);
    const safe = this.margin - this.wobble * 2;
    return safe < TIGHT ? 1 + Math.min(MOST_HURRY, (TIGHT - safe) * HURRY) : 1 - Math.min(MOST_EASE, Math.max(0, safe - LOOSE) * EASE);
  }

  /** Lo que hay que decir si se está esperando algo, o nada. */
  get waiting(): string { return !this.net.detached && this.now() - this.heardAt > QUIET_MS ? 'Connection lost. Trying to get back…' : ''; }

  /** Lo que tarda en llegar algo al árbitro, en ms. */
  get delay(): number { return this.courier.delay / 2; }

  /** Después de cada paso, se haya podido dar o no. */
  flush(): void {
    const { net, courier, round } = this;
    for (const id of net.missing) this.news.left(id);
    if (this.finished) return;
    if (net.final.length > 0) {
      // Han acabado todos: lo que queda es rodar hasta que se deje la pista, y eso no hace falta contárselo a nadie.
      this.finished = true;
      courier.tell(`!quit ${round}`);
      net.detach();
      return;
    }
    if (net.done && !this.rested) {
      this.rested = true;
      courier.tell(`!rest ${round}`);
    }
    if (!this.rested && ++this.turn % SEND_EVERY === 0 && courier.clear) this.post();
  }

  /** Se deja de contar con los demás: la carrera se termina aquí sola. */
  partAll(): void {
    if (this.net.detached) return;
    this.net.detach();
    this.finished = true;
    this.news.alone();
  }

  /** Deja de escuchar: la carrera se ha acabado aquí. */
  hangUp(): void {
    this.finished = true;
    this.courier.onPacket = this.courier.onBack = this.courier.onWord = () => undefined;
  }

  private post(): void {
    const { net, round } = this, first = Math.max(this.sent, net.closedSteps), orders = net.since(first).slice(0, MOST_ORDERS), packet = new DataView(new ArrayBuffer(ORDERS_HEADER + orders.length * 4)), step = net.settledSteps - (net.settledSteps % SUM_EVERY), fresh = step > this.toldSum;
    packet.setUint8(0, ORDERS);
    packet.setUint8(1, round & 255);
    packet.setUint32(2, first, true);
    packet.setUint8(6, orders.length);
    packet.setUint32(7, fresh ? step : 0, true);
    packet.setUint32(11, net.sumAt(step) ?? 0, true);
    orders.forEach((order, i) => packet.setUint32(ORDERS_HEADER + i * 4, order, true));
    this.courier.sendPacket(packet.buffer);
    this.toldSum = Math.max(this.toldSum, step);
    this.sent = first + orders.length;
  }

  private take(packet: DataView): void {
    if (packet.byteLength < PAST_HEADER || packet.getUint8(1) !== (this.round & 255) || this.net.detached) return;
    this.heardAt = this.now();
    if (packet.getUint8(0) === SHARE && packet.byteLength >= SHARE_HEADER) this.takeShare(packet);
    else if (packet.getUint8(0) === PAST) this.takePast(packet);
  }

  private takeShare(packet: DataView): void {
    const { net } = this, players = packet.getUint8(7), margin = packet.getInt8(6);
    if (players !== net.players) return;
    let at = SHARE_HEADER;
    for (let player = 0; player < players; player++) {
      const count = packet.getUint8(at++);
      net.hear(player, Array.from({ length: count }, (_, i) => packet.getUint32(at + i * 4, true)));
      at += count * 4;
    }
    net.close(packet.getUint32(2, true));
    if (margin === UNKNOWN || this.rested) return;
    const off = margin - this.margin;
    this.margin += off * 0.08;
    this.wobble += (Math.abs(off) - this.wobble) * 0.05;
    // Lo que se va por delante ahora, más lo que falte para ir con holgura: es a donde hay que saltar si el equipo se queda atrás.
    if (net.lead > 0) net.spare += (clamp(net.lead + TIGHT + 2 - margin, 0, MOST_SPARE) - net.spare) * 0.05;
  }

  private takePast(packet: DataView): void {
    const player = packet.getUint8(2);
    if (player >= this.net.players) return;
    this.net.hear(player, Array.from({ length: (packet.byteLength - PAST_HEADER) / 4 }, (_, i) => packet.getUint32(PAST_HEADER + i * 4, true)), packet.getUint32(3, true));
  }
}
