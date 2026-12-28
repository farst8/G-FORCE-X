import { DurableObject } from 'cloudflare:workers';
import { ORDERS, Referee } from './referee.js';

/**
 * Sala de muchos: hasta treinta asientos numerados. Todo pasa por aquí. En la sala reparte lo que se dicen unos a otros, sin leerlo, y en la carrera
 * hace de árbitro de las órdenes (referee.js). No guarda nada: cuando se van todos, la sala deja de existir.
 *
 * Lo que dice el puente empieza por «!»:
 *   !seats <mi asiento> <el de quien manda, o -1> <todos, con comas>
 *   !go <carrera> <1 si ya había empezado>    a correr
 *   !astray <carrera>                         tu carrera ya no es la de los demás
 *   !gone <carrera>                           esa carrera ya no existe
 *   !pong                                     contesta a !ping sin despertar al objeto
 * Lo que se le dice a él, también:
 *   !race <carrera> <asientos, con comas>     quien manda forma una carrera; en ese orden son sus jugadores
 *   !ready <carrera> <paso>                   la tengo lista, y sé lo que pasó hasta ese paso: mándame lo demás
 *   !rest <carrera>                           no voy a dar más órdenes, pero la sigo viendo
 *   !quit <carrera>                           la dejo
 *   !bye                                      me voy de la sala, y no vuelvo
 * Lo demás es para otros: «*:{…}» para todos y «5:{…}» para el asiento 5. A quien lo recibe le llega con el asiento de quien lo manda delante.
 */
export const SEATS = 30;
/** Con qué se cuelga: sala llena, otra versión del juego, o alguien más manda ya en ella. */
const FULL = 4001, OTHER_VERSION = 4003, HOSTED = 4004;
const MOST_BYTES = 16 * 1024;
/** Por segundo y persona. A quien manda le puede tocar poner al día a muchos que llegan a la vez. */
const MOST_PER_SECOND = 1200;
/** Cada cuánto se reparten las órdenes. */
const SHARE_MS = 50;
/** Quien manda puede perder la conexión un momento, o irse a otra aplicación a pasar el código: pasado este rato, manda otro. */
const HOST_WAIT_MS = 30_000;
/** Y a cualquiera se le guarda el asiento este rato. */
const SEAT_WAIT_MS = 60_000;
/** La carrera empieza cuando todos la tienen cargada, o este rato después de tenerla la mitad. Quien falte entra en ella al terminar. */
const LATE_MS = 15_000;
/** Aunque la hayan cargado menos, no se espera más que esto; y si no la carga nadie, se olvida. */
const LATEST_MS = 60_000, NOBODY_MS = 180_000;
const TOKEN = /^[A-Za-z0-9]{8,40}$/;
const ADDRESSED = /^(\*|\d{1,2}):/;

/** Una carrera en marcha, o cargándose. */
class Heat {
  going = false;
  /** Enchufe de cada jugador que ya recibe el reparto, por su número. */
  listening = new Map();
  /** Los que ya no están en ella. */
  gone = new Set();
  born = Date.now();
  /** Cuándo se sale, esté quien esté. */
  deadline = this.born + LATEST_MS;
  /** Lo que lleva sin que la mire nadie, en ms. */
  lonely = 0;

  /** @param tokens quién es cada jugador: si se le corta y vuelve, sigue siendo el mismo */
  constructor(round, tokens) {
    this.round = round;
    this.tokens = tokens;
    this.referee = new Referee(round, tokens.length);
  }
}

export class Party extends DurableObject {
  pace = new WeakMap();
  /** Carreras por su número. Puede haber dos: una que acaban unos cuantos y otra que ya empiezan los demás. */
  heats = new Map();
  /** Asientos que se guardan a quien se le ha cortado: su número y hasta cuándo. */
  kept = new Map();
  /** Quien mandaba y se ha cortado, y cuándo se le deja de esperar. */
  absent = null;
  beat = 0;

  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('!ping', '!pong'));
  }

  async fetch(request) {
    const { searchParams } = new URL(request.url), token = searchParams.get('token') ?? '', version = searchParams.get('version') ?? '', wants = searchParams.get('host') === '1', back = searchParams.get('back') === '1';
    if (!TOKEN.test(token)) return new Response('Who are you?\n', { status: 400 });
    const { 0: theirs, 1: ours } = new WebSocketPair(), now = Date.now(), answer = new Response(null, { status: 101, webSocket: theirs });
    const refuse = (code, why) => {
      ours.accept();
      ours.close(code, why);
      return answer;
    };
    // Quien vuelve antes de que su llamada anterior se dé por muerta se sienta en el mismo sitio.
    const all = this.present([]), old = all.filter((socket) => this.of(socket).token === token), others = all.filter((socket) => !old.includes(socket)), sitting = others.map((socket) => this.of(socket));
    if (sitting.some((one) => one.version !== version)) return refuse(OTHER_VERSION, 'other version');
    for (const [who, { until }] of this.kept) if (until < now) this.kept.delete(who);
    const seat = old.length > 0 ? this.of(old[0]).seat : this.freeSeat(token, sitting);
    if (seat < 0) return refuse(FULL, 'full');
    const led = sitting.some(({ host }) => host), returning = this.absent?.token === token || old.some((socket) => this.of(socket).host);
    // Quien mandaba y ha tardado demasiado vuelve como uno más; a quien viene por primera vez a abrirla, se le dice que ya es de otro.
    if (wants && !back && !returning && (led || this.absent)) return refuse(HOSTED, 'hosted');
    const host = !led && (returning || (wants && !this.absent));
    if (host) this.absent = null;
    this.kept.delete(token);
    this.ctx.acceptWebSocket(ours);
    ours.serializeAttachment({ token, version, seat, host, since: old.length > 0 ? this.of(old[0]).since : now });
    for (const socket of old) {
      this.unplug(socket);
      socket.serializeAttachment({ ...this.of(socket), replaced: true });
      socket.close(1001, 'replaced');
    }
    this.tellSeats(old);
    return answer;
  }

  of(socket) { return socket.deserializeAttachment(); }

  present(gone) { return this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN && !gone.includes(socket) && !this.of(socket)?.replaced); }

  freeSeat(token, sitting) {
    const mine = this.kept.get(token);
    if (mine && !sitting.some(({ seat }) => seat === mine.seat)) return mine.seat;
    const taken = new Set([...sitting.map(({ seat }) => seat), ...[...this.kept.values()].map(({ seat }) => seat)]);
    for (let seat = 0; seat < SEATS; seat++) if (!taken.has(seat)) return seat;
    // Con todo lleno, los asientos guardados son para quien está en la puerta.
    for (const [who, { seat }] of this.kept) {
      if (sitting.some((one) => one.seat === seat)) continue;
      this.kept.delete(who);
      return seat;
    }
    return -1;
  }

  /** Dice a todos quién hay. */
  tellSeats(gone) {
    const here = this.present(gone), sitting = here.map((socket) => this.of(socket)), host = sitting.find((one) => one.host)?.seat ?? -1, list = sitting.map(({ seat }) => seat).sort((a, b) => a - b).join();
    here.forEach((socket, i) => socket.send(`!seats ${sitting[i].seat} ${host} ${list}`));
  }

  webSocketMessage(from, message) {
    const second = Math.floor(Date.now() / 1000), pace = this.pace.get(from), count = pace?.second === second ? pace.count + 1 : 1;
    this.pace.set(from, { second, count });
    if (count > MOST_PER_SECOND || (typeof message === 'string' ? message.length : message.byteLength) > MOST_BYTES) {
      this.dismiss(from, 'too much');
      return;
    }
    const me = this.of(from);
    if (me.replaced) return;
    if (typeof message !== 'string') this.hearOrders(from, me, message);
    else if (message.startsWith('!')) this.obey(from, me, message);
    else this.pass(from, me, message);
  }

  dismiss(socket, why) {
    socket.close(1008, why);
    this.lose(socket);
  }

  pass(from, me, message) {
    const to = ADDRESSED.exec(message)?.[1];
    if (to === undefined) return;
    const text = `${me.seat}:${message.slice(to.length + 1)}`;
    for (const socket of this.present([from])) if (to === '*' || this.of(socket).seat === Number(to)) socket.send(text);
  }

  obey(from, me, message) {
    const [what, first = '', second = ''] = message.split(' '), round = Number(first), heat = this.heats.get(round), player = heat?.tokens.indexOf(me.token) ?? -1;
    if (what === '!race') this.form(me, round, second);
    else if (what === '!bye') this.dropOut(from, me);
    else if (player < 0) {
      // De una carrera que ya no existe no se puede contar nada, y quien pregunta tiene que saberlo.
      if (what === '!ready') from.send(`!gone ${round}`);
    } else if (what === '!ready') this.admit(from, heat, player, Math.max(0, Math.floor(Number(second)) || 0));
    else if (what === '!rest') heat.referee.rest(player);
    else if (what === '!quit') this.quit(heat, player);
  }

  /** Quien manda forma una carrera. */
  form(me, round, list) {
    const seats = list.split(',').map(Number), sitting = new Map(this.present([]).map((socket) => [this.of(socket).seat, this.of(socket).token]));
    if (!me.host || !Number.isInteger(round) || round < 1 || this.heats.has(round) || seats.length < 2 || seats.length > SEATS || new Set(seats).size !== seats.length) return;
    // Quien se acabe de ir corre igualmente, con el piloto automático: los demás ya cuentan con su nave.
    this.heats.set(round, new Heat(round, seats.map((seat) => sitting.get(seat) ?? '')));
    this.run();
  }

  /** Un jugador la tiene cargada, o vuelve a ella. */
  admit(socket, heat, player, step) {
    heat.listening.set(player, socket);
    heat.gone.delete(player);
    if (heat.going) {
      for (const packet of heat.referee.past(step)) socket.send(packet.buffer);
      socket.send(`!go ${heat.round} 1`);
    } else if (heat.listening.size * 2 >= heat.tokens.length) heat.deadline = Math.min(heat.deadline, Date.now() + LATE_MS);
    this.tryGo(heat);
  }

  tryGo(heat) {
    if (heat.going || (Date.now() < heat.deadline && heat.tokens.some((token, player) => token !== '' && !heat.gone.has(player) && !heat.listening.has(player)))) return;
    if (heat.listening.size === 0) return;
    heat.going = true;
    for (const socket of heat.listening.values()) this.send(socket, `!go ${heat.round} 0`);
  }

  /** Un jugador deja la carrera. Cuando no queda nadie, se acaba. */
  quit(heat, player) {
    heat.referee.rest(player);
    heat.listening.delete(player);
    heat.gone.add(player);
    if (heat.listening.size === 0 && heat.tokens.every((token, i) => token === '' || heat.gone.has(i))) this.heats.delete(heat.round);
    else this.tryGo(heat);
  }

  hearOrders(from, me, message) {
    const round = message.byteLength > 1 && new Uint8Array(message)[0] === ORDERS ? new Uint8Array(message)[1] : -1;
    for (const heat of this.heats.values()) {
      if ((heat.round & 255) !== round) continue;
      const player = heat.tokens.indexOf(me.token);
      if (player < 0 || !heat.going) return;
      if (!heat.referee.hear(player, message, Date.now())) this.dismiss(from, 'nonsense');
      for (const lost of heat.referee.astray.splice(0)) {
        const socket = heat.listening.get(lost);
        if (socket) this.send(socket, `!astray ${heat.round}`);
      }
      return;
    }
  }

  /** Mientras haya carreras, un latido cada poco: cierra pasos y los reparte. */
  run() {
    if (this.beat !== 0) return;
    this.beat = setInterval(() => {
      const now = Date.now();
      for (const heat of this.heats.values()) {
        if (heat.going) this.share(heat, now);
        else if (now - heat.born > NOBODY_MS) this.heats.delete(heat.round);
        else this.tryGo(heat);
      }
      if (this.heats.size > 0) return;
      clearInterval(this.beat);
      this.beat = 0;
    }, SHARE_MS);
  }

  share(heat, now) {
    const { referee, listening } = heat;
    referee.close(now);
    const packet = referee.share();
    for (const [player, socket] of listening) {
      referee.address(packet, player);
      this.send(socket, packet.buffer);
    }
    // Nadie la mira desde hace mucho, o no se acaba nunca: se deja.
    heat.lonely = listening.size > 0 ? 0 : heat.lonely + SHARE_MS;
    if (!referee.over && heat.lonely < SEAT_WAIT_MS) return;
    this.heats.delete(heat.round);
    for (const socket of listening.values()) this.send(socket, `!gone ${heat.round}`);
  }

  send(socket, data) { if (socket.readyState === WebSocket.OPEN) socket.send(data); }

  /** Deja de mandarle carreras a un enchufe. Quien lo tenía puede volver con otro. */
  unplug(socket) {
    for (const { listening } of this.heats.values()) for (const [player, one] of listening) if (one === socket) listening.delete(player);
  }

  /** Se ha cortado. Puede que vuelva: se le guarda el asiento y, si mandaba, el mando, durante un rato. */
  lose(socket) {
    const me = this.of(socket);
    if (!me || me.replaced) return;
    socket.serializeAttachment({ ...me, replaced: true });
    this.unplug(socket);
    const now = Date.now();
    this.kept.set(me.token, { seat: me.seat, until: now + SEAT_WAIT_MS });
    if (me.host && this.present([socket]).length > 0) {
      this.absent = { token: me.token };
      setTimeout(() => { if (this.absent?.token === me.token) this.crown(); }, HOST_WAIT_MS);
    }
    this.tellSeats([socket]);
  }

  /** Se va porque quiere: ni se le guarda el sitio ni se le espera. */
  dropOut(socket, me) {
    this.unplug(socket);
    for (const heat of [...this.heats.values()]) {
      const player = heat.tokens.indexOf(me.token);
      if (player >= 0) this.quit(heat, player);
    }
    socket.serializeAttachment({ ...me, replaced: true });
    socket.close(1000, 'bye');
    if (me.host) this.crown([socket]);
    else this.tellSeats([socket]);
  }

  /** Pasa a mandar quien más tiempo lleva en la sala. */
  crown(gone = []) {
    this.absent = null;
    const here = this.present(gone), [next] = [...here].sort((a, b) => this.of(a).since - this.of(b).since);
    if (next && !here.some((socket) => this.of(socket).host)) next.serializeAttachment({ ...this.of(next), host: true });
    this.tellSeats(gone);
  }

  webSocketClose(socket) { this.lose(socket); }

  webSocketError(socket) { this.lose(socket); }
}
