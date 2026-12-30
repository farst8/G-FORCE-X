// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Party as Bridge } from '../bridge/src/party.js';
import { GRACE, Referee, SILENT_MS } from '../bridge/src/referee.js';
import { findCourse, trackOf } from '../src/game/courses';
import { freshCode, isCrowdCode } from '../src/game/online';
import { rollDice, seededRandom } from '../src/math/random';
import type { CrowdRace } from '../src/net/crowdRace';
import type { CourseShelf, Match, NetPilot, Terms, Tie } from '../src/net/lobby';
import { AUTOPILOT, keepGoing } from '../src/net/orders';
import type { PartyNews } from '../src/net/party';
import { MOST_PLAYERS, Party } from '../src/net/party';
import { computeStats } from '../src/physics/machine';
import { DIFFICULTIES } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { FLEET, SHIPS } from '../src/race/roster';
import { CrowdList } from '../src/hud/crowdList';
import { Vec3 } from '../src/math/vec3';
import { NameTags } from '../src/rendering/nameTags';
import type { Showroom } from '../src/rendering/showroom';
import { Autopilot } from '../src/track/autopilot';

const STEP = 1000 / 60;
/** Lo que tarda un mensaje en cada sentido, en ms: uno de fibra, otro de wifi y otro de móvil. */
const DELAYS = [12, 35, 60];

/** El lado del puente de una llamada. */
class Plug {
  readyState = 0;
  client: Phone | null = null;
  private note: unknown = null;
  serializeAttachment(note: unknown): void { this.note = structuredClone(note); }
  deserializeAttachment(): unknown { return structuredClone(this.note); }
  accept(): void { this.readyState = 1; }
  send(data: string | ArrayBuffer): void { this.client?.hear(data); }
  close(code = 1000): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.client?.hungUp(code);
  }
}

/** Cloudflare con una sala dentro. */
class Cloud {
  readonly plugs: Plug[] = [];
  readonly bridge: InstanceType<typeof Bridge>;
  /** Sin línea nadie puede llamar. */
  down = false;
  constructor() {
    const ctx = { acceptWebSocket: (plug: Plug) => { plug.accept(); this.plugs.push(plug); }, getWebSockets: () => this.plugs.filter(({ readyState }) => readyState === 1), setWebSocketAutoResponse: () => undefined };
    this.bridge = new Bridge(ctx, {});
  }
}
let cloud: Cloud;

/** El lado del navegador. */
class Phone {
  static readonly OPEN = 1;
  readyState = 0;
  bufferedAmount = 0;
  binaryType = '';
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  private plug: Plug | null = null;
  private readonly delay = DELAYS[cloud.plugs.length % DELAYS.length];

  constructor(url: string) {
    setTimeout(() => {
      if (cloud.down) {
        this.hungUp(1006);
        return;
      }
      void cloud.bridge.fetch({ url }).then((answer: unknown) => {
        this.plug = (answer as { webSocket: { other: Plug } }).webSocket.other;
        this.plug.client = this;
        if (this.plug.readyState === 1) this.readyState = 1;
        for (const early of this.plug instanceof Eager ? this.plug.said.splice(0) : []) this.hear(early);
        if (this.plug instanceof Eager && this.plug.ended !== 0) this.hungUp(this.plug.ended);
      });
    }, this.delay);
  }

  hear(data: string | ArrayBuffer): void { setTimeout(() => { if (this.readyState === 1) this.onmessage?.({ data }); }, this.delay); }
  hungUp(code: number): void {
    setTimeout(() => {
      this.readyState = 3;
      this.onclose?.({ code });
    }, this.delay);
  }
  send(data: string | ArrayBuffer): void {
    const { plug } = this;
    if (data === '!ping') this.hear('!pong');
    else setTimeout(() => { if (plug?.readyState === 1) cloud.bridge.webSocketMessage(plug, data); }, this.delay);
  }
  close(): void {
    const { plug } = this;
    this.readyState = 3;
    setTimeout(() => this.drop(plug), this.delay);
  }
  /** Se corta la llamada, sin despedirse. */
  drop(plug = this.plug): void {
    if (plug?.readyState !== 1) return;
    plug.readyState = 3;
    cloud.bridge.webSocketClose(plug);
  }
}

/** Lo que el puente dice antes de que la llamada esté hecha se guarda para cuando lo esté. */
class Eager extends Plug {
  readonly said: Array<string | ArrayBuffer> = [];
  ended = 0;
  override send(data: string | ArrayBuffer): void {
    if (this.client) super.send(data);
    else this.said.push(data);
  }
  override close(code = 1000): void {
    if (!this.client) {
      this.ended = code;
      this.readyState = 3;
    } else super.close(code);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Phone);
  vi.stubGlobal('WebSocketRequestResponsePair', class {});
  vi.stubGlobal('WebSocketPair', class { 0: { other: Plug }; 1 = new Eager(); constructor() { this[0] = { other: this[1] }; } });
  vi.stubGlobal('Response', class { readonly webSocket: unknown; readonly status: number; constructor(_: unknown, init: { status: number; webSocket?: unknown }) { this.status = init.status; this.webSocket = init.webSocket; } });
  cloud = new Cloud();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const SHELF: CourseShelf = { allows: (course) => ['metro', 'marea'].includes(course), originals: () => '', write: () => null, read: () => false };
const TERMS: Terms = { course: 'metro', difficulty: 1, physics: 0, rivals: true, scenery: 0 };
const pilotOf = (i: number): NetPilot => ({ name: `P${i}`, ship: FLEET[i % FLEET.length], livery: 0, engine: 0.5 });

/** Alguien que entra en la sala, y lo que le va pasando. */
function enter(i: number, opener = false, version = '1') {
  const seen = { entered: 0, starts: [] as Match[], goes: [] as boolean[], closed: '' };
  const news: PartyNews = {
    changed: () => undefined, waiting: () => undefined, quit: () => undefined,
    entered: () => { seen.entered++; }, start: (match) => seen.starts.push(match), go: (late) => seen.goes.push(late === true), closed: (why) => { seen.closed = why; },
  };
  return { seen, party: new Party('ws://bridge', 'XABCDE', opener, pilotOf(i), opener ? TERMS : { ...TERMS, course: 'marea' }, { version, liveries: 9, physics: 2, sceneries: 2, courses: SHELF }, news) };
}
type Person = ReturnType<typeof enter>;

const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
/** Una sala con esa gente ya dentro. El primero la ha abierto. */
async function gather(people: number): Promise<Person[]> {
  const all: Person[] = [];
  for (let i = 0; i < people; i++) {
    all.push(enter(i, i === 0));
    await wait(130);
  }
  await wait(300);
  return all;
}

describe('los códigos de sala', () => {
  it('por el código se sabe si la sala es de dos o de muchos', () => {
    for (let i = 0; i < 300; i++) {
      expect(isCrowdCode(freshCode(true))).toBe(true);
      expect(isCrowdCode(freshCode(false))).toBe(false);
      expect(freshCode(i % 2 === 0)).toMatch(/^[A-Z0-9]{6}$/);
    }
  });
});

describe('la sala de muchos', () => {
  it('se ven todos, cada uno el primero de su lista, y vale la pista de quien manda', async () => {
    const all = await gather(5);
    expect(all.map(({ seen }) => seen.entered)).toEqual([1, 1, 1, 1, 1]);
    expect(all.map(({ party }) => party.host)).toEqual([true, false, false, false, false]);
    for (const { party } of all) expect(party.terms).toEqual(TERMS);
    expect(all[2].party.members.map(({ name, host, me }) => [name, host, me])).toEqual([['P2', false, true], ['P0', true, false], ['P1', false, false], ['P3', false, false], ['P4', false, false]]);
    expect(all[4].party.hostName).toBe('P0');
  });

  it('se sale con los que están listos, y los demás se quedan en la sala', async () => {
    const all = await gather(5), [host, one, two, three] = all;
    host.party.setReady(true);
    expect(host.party.notice).toBe('Nobody is ready yet');
    for (const { party } of [one, three]) party.setReady(true);
    await wait(200);
    expect(two.party.members.filter(({ ready }) => ready).map(({ name }) => name)).toEqual(['P1', 'P3']);
    host.party.setReady(true);
    await wait(200);
    expect(all.map(({ seen }) => seen.starts.length)).toEqual([1, 1, 0, 1, 0]);
    const [match] = host.seen.starts;
    expect(match.pilots.map(({ name }) => name)).toEqual(['P0', 'P1', 'P3']);
    expect({ ...three.seen.starts[0], me: 0 }).toEqual(match);
    expect(three.seen.starts[0].me).toBe(2);
    expect(two.party.members.filter(({ where }) => where === 'race').map(({ name }) => name)).toEqual(['P0', 'P1', 'P3']);
    // No se corre hasta que la tienen cargada todos.
    for (const { party } of [host, one]) party.loaded();
    await wait(1000);
    expect(host.seen.goes).toEqual([]);
    three.party.loaded();
    await wait(300);
    expect([host, one, three].map(({ seen }) => seen.goes)).toEqual([[false], [false], [false]]);
  });

  it('a quien tarda mucho en cargar no se le espera, y entra con la carrera empezada', async () => {
    const all = await gather(4);
    for (const { party } of all.slice(1)) party.setReady(true);
    await wait(200);
    all[0].party.setReady(true);
    await wait(200);
    for (const { party } of all.slice(0, 3)) party.loaded();
    await wait(14_000);
    expect(all[0].seen.goes).toEqual([]);
    await wait(2000);
    expect(all.map(({ seen }) => seen.goes)).toEqual([[false], [false], [false], []]);
    all[3].party.loaded();
    await wait(300);
    expect(all[3].seen.goes).toEqual([true]);
  });

  it('si se cambia de pista hay que volver a decir que se está listo', async () => {
    const [host, guest] = await gather(2);
    guest.party.setReady(true);
    await wait(200);
    expect(host.party.members[1].ready).toBe(true);
    host.party.setTerms({ ...TERMS, course: 'marea' });
    expect(host.party.members[1].ready).toBe(false);
    await wait(200);
    expect([guest.party.ready, guest.party.terms.course]).toEqual([false, 'marea']);
  });

  it('si quien manda se va, manda el que más tiempo lleva; y si se le corta, se le espera', async () => {
    const [host, one, two] = await gather(3);
    host.party.leave();
    await wait(300);
    expect([one.party.host, two.party.host]).toEqual([true, false]);
    expect(one.party.members.map(({ name }) => name)).toEqual(['P1', 'P2']);
    expect(one.party.notice).toBe('You choose the course now');
    // Al que se le corta vuelve solo a su sitio, y sigue mandando.
    const seat = one.party.members[0].seat;
    cloud.plugs.filter(({ readyState }) => readyState === 1)[0].client?.drop();
    cloud.plugs.find(({ client }) => client?.readyState === 1 && client.onclose)?.client?.hungUp(1006);
    await wait(3000);
    expect([one.party.host, two.party.host, one.party.members[0].seat]).toEqual([true, false, seat]);
  });

  it('al volver a la sala se corre otra, aunque alguien siga en la anterior', async () => {
    const [host, one, two, three] = await gather(4);
    for (const { party } of [one, two]) party.setReady(true);
    await wait(200);
    host.party.setReady(true);
    await wait(200);
    for (const { party } of [host, one, two]) party.loaded();
    await wait(300);
    // Vuelven todos menos uno, que sigue corriendo.
    for (const { party } of [host, one]) party.quit();
    await wait(200);
    expect(host.party.members.map(({ name, where }) => [name, where])).toEqual([['P0', 'room'], ['P1', 'room'], ['P2', 'race'], ['P3', 'room']]);
    for (const { party } of [one, three]) party.setReady(true);
    await wait(200);
    host.party.setReady(true);
    await wait(200);
    for (const { party } of [host, one, three]) party.loaded();
    await wait(300);
    expect([host, one, two, three].map(({ seen }) => seen.starts.length)).toEqual([2, 2, 1, 1]);
    expect([host, one, two, three].map(({ seen }) => seen.goes.length)).toEqual([2, 2, 1, 1]);
    expect(host.seen.starts[1].round).toBe(host.seen.starts[0].round + 1);
    expect(cloud.bridge.heats.size).toBe(2);
    two.party.quit();
    await wait(200);
    expect(cloud.bridge.heats.size).toBe(1);
  });

  it('quien manda puede estar un buen rato en otra cosa, y al volver sigue en la sala aunque ya mande otro', async () => {
    const [host, one] = await gather(2), line = cloud.plugs[0].client;
    cloud.down = true;
    line?.drop();
    await wait(100_000);
    expect([one.party.host, one.party.members.length]).toEqual([true, 1]);
    cloud.down = false;
    line?.hungUp(1006);
    await wait(3000);
    expect(host.seen.closed).toBe('');
    expect([host.party.host, host.party.open, host.party.hostName]).toEqual([false, true, 'P1']);
    expect(one.party.members.map(({ name }) => name)).toEqual(['P1', 'P0']);
  });

  it('no entran más de treinta, ni quien tiene otra versión, ni quien quiere abrir una que ya existe', async () => {
    const all = await gather(MOST_PLAYERS), extra = enter(30), other = enter(31, false, '2'), rival = enter(32, true);
    await wait(500);
    expect(all.every(({ party }) => party.members.length === MOST_PLAYERS)).toBe(true);
    expect(extra.seen.closed).toMatch(/full/);
    expect(other.seen.closed).toMatch(/Different versions/);
    expect(rival.seen.closed).toMatch(/full|taken/);
    all[7].party.leave();
    await wait(200);
    const late = enter(33, true), next = enter(34);
    await wait(500);
    expect(late.seen.closed).toMatch(/taken/);
    expect(next.seen.entered).toBe(1);
    expect(next.party.members).toHaveLength(MOST_PLAYERS);
  });

  it('solo hace caso de quien manda para la pista y la salida', async () => {
    const [host, one, two] = await gather(3), plugs = cloud.plugs, { bridge } = cloud;
    two.party.setReady(true);
    await wait(100);
    bridge.webSocketMessage(plugs[1], `*:${JSON.stringify({ type: 'terms', ...TERMS, course: 'marea', revision: 9, round: 0 })}`);
    bridge.webSocketMessage(plugs[1], '!race 5 1,2');
    bridge.webSocketMessage(plugs[1], `*:${JSON.stringify({ type: 'start', ...TERMS, round: 5, seed: 1, pilots: [pilotOf(1), pilotOf(2)], seats: [1, 2] })}`);
    await wait(200);
    expect([host, one, two].map(({ party }) => party.terms.course)).toEqual(['metro', 'metro', 'metro']);
    expect(two.seen.starts).toEqual([]);
    expect(bridge.heats.size).toBe(0);
  });
});

/** Un paquete de órdenes como los de crowdWire.ts. */
function packetOf(round: number, first: number, orders: readonly number[], step = 0, sum = 0): ArrayBuffer {
  const packet = new DataView(new ArrayBuffer(15 + orders.length * 4));
  packet.setUint8(0, 4);
  packet.setUint8(1, round);
  packet.setUint32(2, first, true);
  packet.setUint8(6, orders.length);
  packet.setUint32(7, step, true);
  packet.setUint32(11, sum, true);
  orders.forEach((order, i) => packet.setUint32(15 + i * 4, order, true));
  return packet.buffer;
}

describe('el árbitro', () => {
  const PRESS = 0b1_0000_0001, HOLD = keepGoing(PRESS);

  it('cierra un paso en cuanto tiene las órdenes de todos', () => {
    const referee = new Referee(1, 2);
    referee.hear(0, packetOf(1, 0, [HOLD, HOLD, HOLD]), 1000);
    referee.hear(1, packetOf(1, 0, [HOLD]), 1000);
    referee.close(1000);
    expect(referee.closed).toBe(1);
    referee.hear(1, packetOf(1, 1, [HOLD, HOLD]), 1000);
    referee.close(1000);
    expect(referee.closed).toBe(3);
  });

  it('a quien no llega a tiempo le supone lo mismo, sin repetir pulsaciones, y si calla más de un segundo va el piloto automático', () => {
    const referee = new Referee(1, 2);
    let now = 1000;
    referee.hear(1, packetOf(1, 0, [PRESS]), now);
    for (let step = 0; step < 150; step++, now += STEP) {
      referee.hear(0, packetOf(1, step, [HOLD]), now);
      referee.close(now);
      expect(step - referee.closed).toBeLessThanOrEqual(GRACE);
    }
    const [, quiet] = referee.logs, silent = Math.round(SILENT_MS / STEP);
    expect(quiet[0]).toBe(PRESS);
    expect(quiet.slice(1, silent - GRACE - 2).every((order) => order === HOLD)).toBe(true);
    expect(quiet.slice(silent + 2).every((order) => order === AUTOPILOT)).toBe(true);
    // Vuelve: lo que ya está cerrado no cambia, y lo nuevo cuenta.
    const { closed } = referee;
    referee.hear(1, packetOf(1, closed - 5, Array.from({ length: 8 }, () => PRESS)), now);
    expect(quiet.slice(closed - 5, closed + 3)).toEqual([...Array.from({ length: 5 }, () => AUTOPILOT), PRESS, PRESS, PRESS]);
  });

  it('no se traga cualquier cosa', () => {
    const referee = new Referee(1, 2);
    expect(referee.hear(0, new ArrayBuffer(3), 0)).toBe(false);
    expect(referee.hear(0, packetOf(1, 0, [HOLD]).slice(0, 17), 0)).toBe(false);
    expect(referee.hear(0, packetOf(1, 50_000, [HOLD]), 0)).toBe(false);
    // Lo que queda de la carrera anterior no molesta, pero tampoco cuenta.
    expect(referee.hear(0, packetOf(2, 0, [HOLD]), 0)).toBe(true);
    expect(referee.logs[0]).toEqual([]);
  });

  it('avisa a quien lleva una carrera distinta de la de los demás, una sola vez', () => {
    const referee = new Referee(1, 5);
    for (let step = 60; step <= 240; step += 60) for (let player = 0; player < 5; player++) referee.hear(player, packetOf(1, 0, [], step, player === 3 && step > 60 ? 13 : step), 0);
    expect(referee.astray).toEqual([3]);
  });
});

const track = trackOf(findCourse('metro'));

/** La sala entera corre una carrera, cada uno en su equipo. @param hold lo que se deja sin cargar a alguno, en ms */
async function raceTogether(people: number, { hold = new Map<number, number>(), laps = 3 }: { hold?: ReadonlyMap<number, number>; laps?: number } = {}) {
  const all = await gather(people);
  for (const { party } of all.slice(1)) party.setReady(true);
  await wait(200);
  all[0].party.setReady(true);
  await wait(200);
  const said: string[] = [];
  const desks = all.map(({ party, seen }, i) => {
    const [match] = seen.starts, dice = rollDice(match.seed), stats = match.pilots.map(({ ship, engine }) => computeStats(SHIPS[ship], engine));
    const race = new Race(track, stats, DIFFICULTIES[match.difficulty], { random: dice, rivals: 30 - stats.length, laps });
    const tie: Tie = party.join(match, race, track, dice, { announce: (text) => said.push(`${i}: ${text}`), heard: () => undefined }), net = tie.net as CrowdRace;
    net.reset(0);
    return { party, seen, tie, net, race, pilot: new Autopilot(track), nerves: seededRandom(70 + i), owed: 0, frozen: false, stalls: 0, begun: false };
  });
  desks.forEach(({ party }, i) => setTimeout(() => party.loaded(), hold.get(i) ?? 10 * i));
  /** Pasa el tiempo en todos los equipos a la vez. */
  const run = async (ms: number): Promise<void> => {
    for (let t = 0; t < ms; t += STEP) {
      await wait(STEP);
      for (const desk of desks) {
        const { net, tie: { wire }, pilot, nerves, seen, frozen } = desk;
        if (seen.goes.length === 0 || frozen) continue;
        if (!desk.begun) wire.begin();
        desk.begun = true;
        for (desk.owed += wire.tempo; desk.owed >= 1; desk.owed--) {
          net.rewind();
          const orders = pilot.drive(net.ships[0]);
          // Volantazos y pulsaciones que nadie puede adivinar.
          if (nerves() < 0.3) orders.steer = Math.max(-1, Math.min(1, orders.steer + nerves() - 0.5));
          orders.strafeLeftPressed = nerves() < 0.04;
          orders.spinPressed = nerves() < 0.005;
          if (!net.step(orders)) desk.stalls++;
          wire.flush();
        }
      }
    }
  };
  /** Compara lo que tienen en firme todos: es la misma carrera o no lo es. */
  const compare = (): number => {
    let compared = 0;
    for (const { net } of desks.slice(1)) {
      for (let step = 60; step <= Math.min(net.settledSteps, desks[0].net.settledSteps); step += 60) {
        const [mine, theirs] = [desks[0].net.sumAt(step), net.sumAt(step)];
        if (mine === undefined || theirs === undefined) continue;
        expect(theirs, `paso ${step}`).toBe(mine);
        compared++;
      }
    }
    return compared;
  };
  return { all, desks, said, run, compare };
}

describe('la carrera de muchos', () => {
  it('con cada uno a su ritmo de red, todos llevan la misma y nadie se para', async () => {
    const { desks, said, run, compare } = await raceTogether(6);
    await run(16_000);
    expect(compare()).toBeGreaterThan(50);
    expect(said).toEqual([]);
    expect(desks.map(({ stalls }) => stalls)).toEqual([0, 0, 0, 0, 0, 0]);
    for (const { net } of desks) {
      expect(net.steps).toBeGreaterThan(900);
      expect(net.lead).toBeLessThan(40);
    }
    // Cada uno se ve el primero, y a los demás con su nombre.
    expect(desks[2].net.nameOf(0)).toBe('You');
    expect([1, 2, 3, 4, 5].map((id) => desks[2].net.nameOf(id))).toEqual(['P0', 'P1', 'P3', 'P4', 'P5']);
  }, 60_000);

  it('quien se queda parado, quien pierde la conexión y quien carga tarde no detienen a nadie y acaban en la misma carrera', async () => {
    const { desks, run, compare, said } = await raceTogether(5, { hold: new Map([[4, 22_000]]) });
    await run(17_000);
    expect(desks.map(({ begun }) => begun)).toEqual([true, true, true, true, false]);
    // A uno se le corta, y vuelve solo.
    const lost = cloud.plugs[2].client;
    cloud.down = true;
    lost?.drop();
    lost?.hungUp(1006);
    desks[1].frozen = true;
    await run(1500);
    desks[1].frozen = false;
    cloud.down = false;
    await run(6500);
    expect(desks.map(({ begun }) => begun)).toEqual([true, true, true, true, true]);
    expect(desks[4].seen.goes).toEqual([true]);
    const [first] = desks, { closedSteps } = first.net;
    for (const { net } of desks) expect(Math.abs(net.closedSteps - closedSteps)).toBeLessThan(20);
    expect(compare()).toBeGreaterThan(20);
    expect(first.stalls + desks[3].stalls).toBe(0);
    // Del que carga tarde se dice que no está; de uno mismo, nunca.
    expect(said).toContain('0: P4 is away: the autopilot has their ship');
    expect(said.filter((text) => /You is/.test(text))).toEqual([]);
  }, 60_000);
});

describe('la parrilla de muchos', () => {
  const grid = (people: number, seed: number): number[] => {
    const race = new Race(track, Array.from({ length: people }, (_, i) => computeStats(SHIPS[FLEET[i]], 0.5)), DIFFICULTIES[1], { random: rollDice(seed), rivals: 30 - people });
    race.reset();
    return [...race.racers].sort((a, b) => b.distance - a.distance).map(({ id }) => id);
  };

  it('las personas salen detrás de los rivales, por sorteo, y el mismo en todos los equipos', () => {
    const order = grid(12, 5);
    expect(order.slice(0, 18).every((id) => id >= 12)).toBe(true);
    expect(grid(12, 5)).toEqual(order);
    expect(grid(12, 6).slice(18)).not.toEqual(order.slice(18));
    expect([...grid(30, 8)].sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i));
  });
});

describe('lo que se ve de los demás', () => {
  it('la lista de la sala dice quién es quién, y sigue a quien llega y a quien se va', async () => {
    const all = await gather(4), asked: number[] = [];
    const showroom = { portrait: (ship: number) => { asked.push(ship); return document.createElement('canvas'); } } as unknown as Showroom;
    const list = new CrowdList({ of: () => ({ accent: 0xffffff }) } as unknown as ConstructorParameters<typeof CrowdList>[0], showroom), { party } = all[1];
    const rows = (): string[] => [...list.element.querySelectorAll('li')].map((row) => [...row.querySelectorAll('b, .state')].map(({ textContent }) => textContent).join(': '));
    all[2].party.setReady(true);
    await wait(200);
    list.show('XABCDE', party.members, party.notice);
    expect(rows()).toEqual(['P1: Not ready', 'P0: Host', 'P2: Ready', 'P3: Not ready']);
    expect(list.element.textContent).toContain('4 of 30 players, 1 ready');
    expect(list.element.querySelector('.me small')?.textContent).toMatch(/^You, /);
    // Un retrato por fotograma, y cada nave una sola vez.
    for (let i = 0; i < 9; i++) list.drawNext();
    expect(asked).toEqual([FLEET[1], FLEET[0], FLEET[2], FLEET[3]]);
    all[0].party.leave();
    await wait(300);
    list.show('XABCDE', party.members, party.notice);
    // Quien estaba listo lo sigue estando: la pista no ha cambiado.
    expect(rows()).toEqual(['P1: Host', 'P2: Ready', 'P3: Not ready']);
  });

  it('en carrera llevan el nombre puesto los seis más cercanos que sigan en la pista', () => {
    const tags = new NameTags(), up = new Vec3(0, 1, 0), ships = Array.from({ length: 12 }, (_, i) => ({ pos: new Vec3(0, 0, ((i * 5) % 12) * 100), basis: { up } })), racing = ships.map((_, i) => ({ present: i !== 5 }));
    const { geometry } = tags.mesh as unknown as { geometry: { instanceCount: number; attributes: { spot: { array: Float32Array } } } };
    tags.draw(ships, racing, new Vec3());
    expect([geometry.instanceCount, tags.mesh.visible]).toEqual([0, false]);
    // La propia, la 0, no lleva; y la 5, que es la siguiente más cercana, ya no corre.
    tags.write(ships.map((_, i) => (i === 0 ? '' : `P${i}`)));
    tags.draw(ships, racing, new Vec3());
    expect(geometry.instanceCount).toBe(6);
    expect(Array.from({ length: 6 }, (_, k) => geometry.attributes.spot.array[k * 4 + 3])).toEqual([10, 3, 8, 1, 6, 11]);
  });
});
