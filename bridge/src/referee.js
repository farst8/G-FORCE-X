/**
 * El árbitro de una carrera de muchos: junta las órdenes de todos y las reparte, ya en firme, a todos por igual. No sabe nada de la carrera; solo
 * decide con qué órdenes se da cada paso, para que en todos los equipos salga la misma. Si a alguien no le llegan a tiempo, se supone que sigue
 * haciendo lo mismo, y si pasa un rato sin decir nada, su nave la lleva el piloto automático hasta que vuelva. Así nadie espera a nadie.
 *
 * No usa nada de Cloudflare: las pruebas del juego (tests/party.test.ts) lo usan tal cual.
 */
const STEP_MS = 1000 / 60;
/** Lo que se espera una orden, en pasos: 0,2 s. */
export const GRACE = 12;
/** Pasado este rato sin noticias de alguien, su nave va sola. */
export const SILENT_MS = 1000;
/** Marca de que un paso lo da el piloto automático, y pulsaciones de un solo paso, que no se repiten (src/net/orders.ts, AUTOPILOT y ONCE). */
const AUTOPILOT = 1 << 9;
const ONCE = 0b1_1111_0000;
const keepGoing = (orders) => (orders & ~ONCE) >>> 0;

/** Primer byte de los paquetes: órdenes de uno, reparto a todos y lo que se perdió quien vuelve (src/net/crowdWire.ts). */
export const ORDERS = 4, SHARE = 5, PAST = 6;
/** Clase, carrera, primer paso, cuántos van, y el último resumen de cómo va la carrera: paso y número. */
const ORDERS_HEADER = 1 + 1 + 4 + 1 + 4 + 4;
/** Clase, carrera, pasos cerrados, con cuánto margen llegaron las últimas órdenes de quien lo recibe, y jugadores. */
const SHARE_HEADER = 1 + 1 + 4 + 1 + 1;
const PAST_HEADER = 1 + 1 + 1 + 4;
/** Lo más que se admite por delante de lo ya cerrado, y lo que dura como mucho una carrera, en pasos. */
const MOST_AHEAD = 600;
const LONGEST = 60 * 60 * 20;
/** Un margen que no se sabe: aún no ha llegado nada. */
const UNKNOWN = -128;
/** Pasos que se espera a que voten los demás antes de decidir quién va distinto. */
const VOTE_WAIT = 300;

export class Referee {
  /** Pasos cerrados: sus órdenes ya no cambian. */
  closed = 0;
  /** Quienes tienen una carrera que ya no es la de los demás, y aún no se les ha dicho. */
  astray = [];
  /** Cuándo fue el paso 0, según el primero que habla. */
  origin = null;

  /** @param round número de la carrera en la sala; @param players cuántos la corren */
  constructor(round, players) {
    this.round = round & 255;
    this.logs = Array.from({ length: players }, () => []);
    this.shared = this.logs.map(() => 0);
    this.heardAt = this.logs.map(() => -Infinity);
    /** Los que ya no van a mandar nada: han acabado o se han ido. */
    this.resting = this.logs.map(() => false);
    this.margins = this.logs.map(() => UNKNOWN);
    this.votes = new Map();
    this.warned = new Set();
  }

  get over() { return this.closed >= LONGEST; }

  /** De este jugador no se espera nada más. */
  rest(player) { this.resting[player] = true; }

  /** Órdenes de un jugador, tal como llegan. @returns falso si el paquete no se entiende */
  hear(player, data, now) {
    const packet = new DataView(data);
    if (packet.byteLength < ORDERS_HEADER || packet.getUint8(0) !== ORDERS) return false;
    const count = packet.getUint8(6), first = packet.getUint32(2, true), step = packet.getUint32(7, true), log = this.logs[player];
    if (packet.byteLength !== ORDERS_HEADER + count * 4) return false;
    // Un rezagado de la carrera anterior no molesta.
    if (packet.getUint8(1) !== this.round) return true;
    if (first + count > this.closed + MOST_AHEAD) return false;
    if (count > 0) {
      this.origin ??= now - (first + count) * STEP_MS;
      this.margins[player] = Math.max(UNKNOWN + 1, Math.min(127, Math.round(first - this.due(now))));
      this.heardAt[player] = now;
      this.resting[player] = false;
      while (log.length < first) log.push(keepGoing(log[log.length - 1] ?? 0));
      // Lo que ya se tenía, o se cerró sin ello, no cuenta.
      for (let i = log.length - first; i < count; i++) log.push(packet.getUint32(ORDERS_HEADER + i * 4, true));
    }
    if (step > 0) this.vote(player, step, packet.getUint32(11, true));
    return true;
  }

  /** Hasta qué paso hay que cerrar ya, falte quien falte. */
  due(now) { return this.origin === null ? 0 : (now - this.origin) / STEP_MS - GRACE; }

  /** Cierra los pasos que se pueda. */
  close(now) {
    if (this.origin === null) return;
    const { logs, resting, heardAt } = this, due = this.due(now), away = logs.map((_, i) => resting[i] || now - heardAt[i] > SILENT_MS);
    while (this.closed < LONGEST && (this.closed < due || (!away.every(Boolean) && logs.every((log, i) => away[i] || log.length > this.closed)))) {
      logs.forEach((log, i) => { if (log.length <= this.closed) log.push(away[i] ? AUTOPILOT : keepGoing(log[log.length - 1] ?? 0)); });
      this.closed++;
    }
  }

  /** Lo nuevo de todos desde el reparto anterior. El margen, que es de cada uno, se pone con `address`. */
  share() {
    const { logs, shared, closed } = this, fresh = logs.map((log, i) => Math.min(255, log.length - shared[i]));
    const packet = new DataView(new ArrayBuffer(SHARE_HEADER + fresh.reduce((sum, count) => sum + 1 + count * 4, 0)));
    packet.setUint8(0, SHARE);
    packet.setUint8(1, this.round);
    packet.setUint8(7, logs.length);
    let at = SHARE_HEADER, sure = closed;
    logs.forEach((log, i) => {
      packet.setUint8(at++, fresh[i]);
      for (let n = 0; n < fresh[i]; n++, at += 4) packet.setUint32(at, log[shared[i] + n], true);
      shared[i] += fresh[i];
      sure = Math.min(sure, shared[i]);
    });
    packet.setUint32(2, sure, true);
    return packet;
  }

  /** Pone en un reparto el margen de quien lo va a recibir. */
  address(packet, player) { packet.setInt8(6, this.margins[player]); }

  /** Todo lo repartido desde un paso, para quien llega tarde o vuelve: un paquete por jugador. */
  past(from) {
    return this.logs.map((log, player) => {
      const first = Math.min(from, this.shared[player]), count = this.shared[player] - first, packet = new DataView(new ArrayBuffer(PAST_HEADER + count * 4));
      packet.setUint8(0, PAST);
      packet.setUint8(1, this.round);
      packet.setUint8(2, player);
      packet.setUint32(3, first, true);
      for (let i = 0; i < count; i++) packet.setUint32(PAST_HEADER + i * 4, log[first + i], true);
      return packet;
    });
  }

  /** Cada equipo dice de vez en cuando cómo ve la carrera, en un número: el que no coincide con la mayoría está corriendo otra. */
  vote(player, step, sum) {
    const ballot = this.votes.get(step) ?? new Map();
    this.votes.set(step, ballot);
    ballot.set(player, sum);
    for (const [at, votes] of this.votes) {
      if (at > step - VOTE_WAIT && votes.size < this.logs.length) continue;
      this.votes.delete(at);
      const counts = new Map();
      for (const one of votes.values()) counts.set(one, (counts.get(one) ?? 0) + 1);
      const most = Math.max(...counts.values()), tied = [...counts.values()].filter((count) => count === most).length > 1;
      for (const [voter, one] of votes) {
        if ((counts.get(one) === most && !tied) || this.warned.has(voter)) continue;
        this.warned.add(voter);
        this.astray.push(voter);
      }
    }
  }
}
