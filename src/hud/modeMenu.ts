import type { MenuSound } from '../audio/moments';
import type { Buttons } from '../input/inputManager';
import type { BoardArt, BoardName, MenuArt } from './boardArt';
import { BOARD, GLOW_ROOM, loadMenuArt } from './boardArt';
import { lettering } from './lettering';

export type Choice = 'race' | 'trial' | 'death' | 'duel' | 'online' | 'practice' | 'editor' | 'yard' | 'options';

interface Board {
  /** Con él se busca su dibujo. */
  readonly name: BoardName;
  readonly choice: Choice;
  readonly title: string;
  readonly about: string;
}

/** Carteles por filas, como en el original (main_menu.c): cada uno, con la figura que lo levanta. */
const ROWS: ReadonlyArray<readonly Board[]> = [
  [
    {
      name: 'race', choice: 'race', title: 'GP Race', about: 'Six-race cups for one or two players, or just one race',
    },
    {
      name: 'trial', choice: 'trial', title: 'Time Attack', about: 'The course all to yourself, against your best times',
    },
    {
      name: 'death', choice: 'death', title: 'Death Race', about: 'Destroy all 29 rivals inside the Kill Box, as fast as you can',
    },
    {
      name: 'duel', choice: 'duel', title: 'VS Battle', about: 'Two players on a split screen, each with a controller, and 28 rivals',
    },
  ],
  [
    {
      name: 'online', choice: 'online', title: 'Online Race', about: 'Race a friend, or up to 30 of them, each on their own device. One of you makes a room and sends its code',
    },
    {
      name: 'practice', choice: 'practice', title: 'Practice', about: 'As many laps as you like, with boost from the start. Records do not count',
    },
    {
      name: 'editor', choice: 'editor', title: 'Course Editor', about: 'Make your own courses, starting from a generated one, and race on them',
    },
    {
      name: 'yard', choice: 'yard', title: 'Ship Builder', about: 'Build your own ships out of parts, paint them, and race them in any mode',
    },
    {
      name: 'options', choice: 'options', title: 'Options', about: 'Volume, camera, frame rate and controls',
    },
  ],
];

/** Las medidas del dibujo, para colocar sus dos lienzos en el cartel desde la hoja de estilo. */
const SHAPE = { wide: BOARD.left + BOARD.right, tall: BOARD.top + BOARD.bottom } as const;

interface Placed { readonly board: Board; readonly element: HTMLButtonElement }

/** Menú principal: rejilla de carteles de neón, con el elegido encendido y los demás a media luz. */
export class ModeMenu {
  private readonly root = document.createElement('div');
  private readonly heading = document.createElement('div');
  private readonly about = document.createElement('p');
  private readonly boards: ReadonlyArray<readonly Placed[]>;
  private row = 0;
  private column = 0;
  private loading = false;

  constructor(container: HTMLElement, private readonly choose: (choice: Choice) => void, private readonly onSound: (sound: MenuSound) => void) {
    this.root.className = 'modes waiting';
    this.root.hidden = true;
    this.root.style.setProperty('--shape', String(SHAPE.wide / SHAPE.tall));
    this.root.style.setProperty('--room-x', `${(-GLOW_ROOM / SHAPE.wide) * 100}%`);
    this.root.style.setProperty('--room-y', `${(-GLOW_ROOM / SHAPE.tall) * 100}%`);
    this.heading.className = 'heading';
    this.root.append(this.heading);
    this.boards = ROWS.map((row, r) => {
      const line = document.createElement('div');
      line.className = 'boards';
      this.root.append(line);
      return row.map((board, c) => {
        const element = document.createElement('button');
        element.className = 'board';
        element.ariaLabel = board.title;
        element.addEventListener('pointermove', () => this.select(r, c));
        element.addEventListener('click', () => { this.select(r, c); this.accept(); });
        line.append(element);
        return { board, element };
      });
    });
    this.about.className = 'about';
    this.root.append(this.about);
    container.append(this.root);
    this.refresh();
  }

  /** Monta los carteles la primera vez que se pide. La letra de los rótulos ya tiene que estar cargada. */
  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    const { boards, heading } = await loadMenuArt().catch((error: unknown): MenuArt => {
      console.error('The menu boards could not be prepared:', error);
      return { boards: new Map(), heading: null };
    });
    this.heading.append(heading ?? lettering('Select mode', 'gold'));
    this.heading.classList.toggle('drawn', heading !== null);
    for (const { board, element } of this.boards.flat()) this.fit(element, board, boards.get(board.name));
    this.root.classList.remove('waiting');
  }

  private fit(element: HTMLButtonElement, board: Board, art: BoardArt | undefined): void {
    if (art) {
      art.figure.className = 'figure';
      art.light.className = 'light';
      element.classList.add('drawn');
      element.append(art.figure, art.light);
    } else element.textContent = board.title;
  }

  set visible(visible: boolean) { this.root.hidden = !visible; }

  handle(input: Buttons): void {
    const across = Number(input.wasPressed('menuRight')) - Number(input.wasPressed('menuLeft'));
    const down = Number(input.wasPressed('menuDown')) - Number(input.wasPressed('menuUp'));
    if (across !== 0) this.select(this.row, (this.column + across + this.boards[this.row].length) % this.boards[this.row].length);
    if (down !== 0) {
      const row = (this.row + down + this.boards.length) % this.boards.length, from = this.boards[this.row].length, to = this.boards[row].length;
      // Al cartel que queda debajo: las filas van centradas.
      this.select(row, Math.min(to - 1, Math.max(0, Math.round(this.column + (to - from) / 2))));
    }
    if (input.wasPressed('accept') || input.wasPressed('pause')) this.accept();
  }

  private accept(): void {
    this.onSound('accept');
    this.choose(this.boards[this.row][this.column].board.choice);
  }

  private select(row: number, column: number): void {
    if (row === this.row && column === this.column) return;
    this.row = row;
    this.column = column;
    this.onSound('move');
    this.refresh();
  }

  private refresh(): void {
    this.boards.forEach((line, r) => line.forEach(({ element }, c) => element.classList.toggle('lit', r === this.row && c === this.column)));
    this.about.textContent = this.boards[this.row][this.column].board.about;
  }
}
