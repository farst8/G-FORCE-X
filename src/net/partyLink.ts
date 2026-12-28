import type { Courier } from './crowdWire';
import type { Message } from './link';

/** Cada cuánto se da señales de vida y se mide lo que tardan, y cuántas pueden quedar sin contestar antes de llamar otra vez. */
const ALIVE_MS = 2000;
const MOST_UNANSWERED = 3;
/** Si se corta, se vuelve a llamar enseguida, cada vez con más calma, y pasado este rato se da por perdido. */
const REDIAL_MS = 300, LONGEST_REDIAL_MS = 5000;
const GIVE_UP_MS = 60_000;
/** Lo que puede haber esperando a salir antes de callarse un momento: las órdenes que no salgan ahora van con las siguientes. */
const MOST_WAITING = 2048;
/** Con qué cuelga el puente, y no tiene arreglo volviendo a llamar (bridge/src/party.js). */
const FULL = 4001, OTHER_VERSION = 4003, HOSTED = 4004, TOO_MUCH = 1008;

/** Por qué se ha acabado: sala llena · otra versión del juego · ese código ya es de otra sala · se ha cortado y no hay manera de volver. */
export type Farewell = 'full' | 'version' | 'hosted' | 'lost';

export interface PartyEars {
  /** Quién hay en la sala, por asientos. @param host el de quien manda, o -1 si ahora mismo no hay nadie; @param arrived este equipo se acaba de sentar */
  readonly seats: (me: number, host: number, seats: readonly number[], arrived: boolean) => void;
  readonly message: (from: number, message: Message) => void;
  /** Una carrera empieza. @param late ya había empezado sin nosotros */
  readonly go: (round: number, late: boolean) => void;
  /** Se ha cortado: se está volviendo a llamar. */
  readonly cut: () => void;
  readonly closed: (why: Farewell) => void;
}

/** La llamada al puente desde una sala de muchos. Todo pasa por él: lo que se dicen en la sala y las órdenes de la carrera. */
export class PartyLink implements Courier {
  delay = 0;
  onPacket: Courier['onPacket'] = () => undefined;
  onBack: Courier['onBack'] = () => undefined;
  onWord: Courier['onWord'] = () => undefined;
  private socket: WebSocket | null = null;
  /** Con él, quien vuelve tras un corte es el mismo de antes. */
  private readonly token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  private left = false;
  /** Ha llegado a sentarse alguna vez, y está sentado ahora. */
  private known = false;
  private seated = false;
  private lostAt = 0;
  private redials = 0;
  private timer = 0;
  private alive = 0;
  private unanswered = 0;
  private pinged = 0;

  /** @param place dirección de la sala; @param host se quiere abrir, y mandar en ella; @param version solo se juntan los que tienen la misma */
  constructor(private readonly place: string, private readonly host: boolean, private readonly version: string, private readonly ears: PartyEars) {
    this.lostAt = performance.now();
    this.dial();
  }

  get open(): boolean { return this.seated; }
  get clear(): boolean { return this.socket?.readyState === WebSocket.OPEN && this.socket.bufferedAmount < MOST_WAITING; }

  private dial(): void {
    let socket: WebSocket;
    try { socket = new WebSocket(`${this.place}?token=${this.token}&version=${encodeURIComponent(this.version)}${this.host ? '&host=1' : ''}${this.known ? '&back=1' : ''}`); } catch (error) {
      console.error('The address of the bridge is wrong:', error);
      this.end('lost');
      return;
    }
    socket.binaryType = 'arraybuffer';
    socket.onmessage = ({ data }) => {
      this.unanswered = 0;
      if (typeof data === 'string') this.hear(data);
      else if (data instanceof ArrayBuffer && data.byteLength > 1) this.onPacket(new DataView(data));
    };
    socket.onclose = ({ code }) => {
      if (code === FULL) this.end('full');
      else if (code === OTHER_VERSION) this.end('version');
      else if (code === HOSTED) this.end('hosted');
      else if (code === TOO_MUCH) this.end('lost');
      else this.redial();
    };
    this.socket = socket;
    this.unanswered = this.pinged = 0;
    window.clearInterval(this.alive);
    this.alive = window.setInterval(() => this.beat(), ALIVE_MS);
  }

  private beat(): void {
    const { socket } = this;
    if (!socket) return;
    // Si se cambia de red, la llamada se queda abierta pero muerta, y el navegador tarda minutos en darse cuenta.
    if (this.unanswered++ >= MOST_UNANSWERED) {
      socket.onclose = socket.onmessage = null;
      socket.close();
      this.redial();
    } else if (socket.readyState === WebSocket.OPEN) {
      this.pinged = performance.now();
      socket.send('!ping');
    }
  }

  private redial(): void {
    const now = performance.now();
    window.clearInterval(this.alive);
    this.socket = null;
    if (this.left) return;
    if (this.seated) {
      this.seated = false;
      this.lostAt = now;
      this.ears.cut();
    }
    // Antes de haber entrado nunca se insiste hasta que quien espera se canse: puede que aún no haya red.
    if (this.known && now - this.lostAt > GIVE_UP_MS) this.end('lost');
    else this.timer = window.setTimeout(() => this.dial(), Math.min(LONGEST_REDIAL_MS, REDIAL_MS * 2 ** this.redials++));
  }

  private end(why: Farewell): void {
    if (this.left) return;
    this.hangUp();
    this.ears.closed(why);
  }

  private hear(text: string): void {
    if (!text.startsWith('!')) {
      const colon = text.indexOf(':'), from = Number(text.slice(0, colon));
      let message: unknown = null;
      try { message = JSON.parse(text.slice(colon + 1)); } catch { return; }
      if (colon > 0 && typeof message === 'object' && message !== null && typeof (message as Message).type === 'string') this.ears.message(from, message as Message);
      return;
    }
    const [word, ...rest] = text.slice(1).split(' ');
    if (word === 'pong') {
      const took = performance.now() - this.pinged;
      this.delay = this.delay === 0 ? took : this.delay + (took - this.delay) * 0.3;
    } else if (word === 'seats') {
      const arrived = !this.seated, back = this.known && arrived;
      this.known = this.seated = true;
      this.redials = 0;
      this.ears.seats(Number(rest[0]), Number(rest[1]), (rest[2] ?? '').split(',').map(Number), arrived);
      if (back) this.onBack();
    } else if (word === 'go') this.ears.go(Number(rest[0]), rest[1] === '1');
    else this.onWord(word, Number(rest[0]));
  }

  private say(data: string | ArrayBuffer): void { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(data); }

  tell(order: string): void { this.say(order); }
  sendPacket(packet: ArrayBuffer): void { this.say(packet); }
  /** @param to asiento de quien tiene que saberlo; sin decirlo, todos */
  send(message: Message, to?: number): void { this.say(`${to ?? '*'}:${JSON.stringify(message)}`); }

  /** Se va de la sala. */
  leave(): void {
    if (this.left) return;
    this.tell('!bye');
    this.hangUp();
  }

  private hangUp(): void {
    const { socket } = this;
    this.left = true;
    window.clearInterval(this.alive);
    window.clearTimeout(this.timer);
    this.seated = false;
    // Lo último que se ha dicho tiene que salir antes de cerrar: de eso se encarga el navegador.
    if (socket) {
      socket.onclose = socket.onmessage = null;
      socket.close();
    }
  }
}

/** Dónde está una sala de muchos en el puente. */
export const partyAt = (bridge: string, code: string): string => `${bridge.replace(/\/+$/, '')}/party/${code}`;
