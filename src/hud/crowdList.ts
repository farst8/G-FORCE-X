import type { Member } from '../net/lobby';
import { MOST_PLAYERS } from '../net/party';
import { keyOf } from '../rendering/shipModel';
import type { Showroom } from '../rendering/showroom';
import { shipAt } from '../shipyard/fleet';
import type { Paints } from './shipCard';
import { hex } from './shipCard';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, textContent: text });
/** Hasta cuántos caben con la ficha grande. */
const FEW = 8;
/** Retratos que se guardan: con treinta en la sala cambiando de nave, sobran. */
const KEPT = 90;
const STATES = { room: 'Not ready', ship: 'Choosing', race: 'Racing' } as const;

/** Una persona de la sala: su nave, cómo se llama y si está lista. */
class Chip {
  readonly element = make('li', 'guest');
  private readonly picture = make('canvas');
  private readonly name = make('b');
  private readonly ship = make('small');
  private readonly state = make('span', 'state');
  /** Nave que se ve, y la que tiene que verse. */
  private drawn = '';
  wanted = '';

  constructor() {
    const lines = make('div', 'who');
    lines.append(this.name, this.ship);
    this.element.append(this.picture, lines, this.state);
  }

  show({ name, pilot, ready, where, host, me }: Member, paints: Paints): void {
    this.name.textContent = me ? name || 'You' : name;
    const model = pilot ? shipAt(pilot.ship).name : 'Coming in…';
    this.ship.textContent = me && name ? `You, ${model}` : model;
    this.state.textContent = host ? 'Host' : ready ? 'Ready' : STATES[where];
    this.element.classList.toggle('ready', ready);
    this.element.classList.toggle('host', host);
    this.element.classList.toggle('me', me);
    this.element.classList.toggle('racing', where === 'race');
    if (!pilot) return;
    const { ship, livery } = pilot;
    this.wanted = `${ship}.${livery}.${keyOf(ship)}`;
    this.element.style.setProperty('--paint', hex(paints.of({ ship, livery }).accent));
  }

  get stale(): boolean { return this.wanted !== this.drawn; }

  draw(portrait: HTMLCanvasElement): void {
    const { picture } = this;
    picture.width = portrait.width;
    picture.height = portrait.height;
    picture.getContext('2d')?.drawImage(portrait, 0, 0);
    this.drawn = this.wanted;
  }
}

/** Todos los que están en una sala de muchos. */
export class CrowdList {
  readonly element = make('section', 'crowd');
  private readonly code = make('strong');
  private readonly count = make('span');
  private readonly notice = make('p', 'news');
  private readonly list = make('ul');
  private readonly chips = new Map<number, Chip>();
  private readonly portraits = new Map<string, HTMLCanvasElement>();

  constructor(private readonly paints: Paints, private readonly showroom: Showroom) {
    const head = make('header');
    head.append(this.code, this.count, this.notice);
    this.element.append(head, this.list);
  }

  show(code: string, members: readonly Member[], notice: string): void {
    const ready = members.filter((member) => member.ready).length;
    this.code.textContent = code;
    this.count.textContent = `${members.length} of ${MOST_PLAYERS} players${ready > 0 ? `, ${ready} ready` : ''}`;
    this.notice.textContent = notice || (members.length === 1 ? 'Send this code to your friends: they choose “Join with a code”' : '');
    this.element.classList.toggle('few', members.length <= FEW);
    const here = new Set(members.map(({ seat }) => seat));
    for (const [seat, { element }] of this.chips) {
      if (here.has(seat)) continue;
      element.remove();
      this.chips.delete(seat);
    }
    members.forEach((member, i) => {
      let chip = this.chips.get(member.seat);
      if (!chip) this.chips.set(member.seat, chip = new Chip());
      chip.show(member, this.paints);
      if (this.list.children[i] !== chip.element) this.list.insertBefore(chip.element, this.list.children[i] ?? null);
    });
  }

  /** Dibuja una de las naves que falten, si falta alguna. Una por fotograma, para que no se note. */
  drawNext(): void {
    const chip = [...this.chips.values()].find((one) => one.stale);
    if (!chip) return;
    const { portraits, showroom } = this, { wanted } = chip;
    let portrait = portraits.get(wanted);
    if (!portrait) {
      const [ship, livery] = wanted.split('.').map(Number);
      portraits.set(wanted, portrait = showroom.portrait(ship, livery));
      for (const old of portraits.keys()) {
        if (portraits.size <= KEPT) break;
        portraits.delete(old);
      }
    }
    chip.draw(portrait);
  }
}
