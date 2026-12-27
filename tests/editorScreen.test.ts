// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { addOwn, findOwn, ownCourses, plainOval, sketchFrom } from '../src/game/ownCourses';
import { generatedCourse } from '../src/game/generatedCourses';
import { findCode } from '../src/generator/traits';
import { EditorScreen } from '../src/hud/editorScreen';
import type { MenuRow } from '../src/hud/menu';
import { Menu } from '../src/hud/menu';
import type { Action, Controller } from '../src/input/inputManager';
import type { Random } from '../src/generator/courseCode';
import { pick } from '../src/generator/courseCode';
import { seededRandom } from '../src/math/random';

/** Un lienzo que se deja dibujar sin que haya nada detrás: lo que se prueba es que no falle al hacerlo. */
const brush = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 60 }) : () => undefined), set: () => true });
Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush, setPointerCapture: () => undefined });
Object.defineProperties(HTMLElement.prototype, { clientWidth: { value: 900 }, clientHeight: { value: 500 } });

/** Un mando que hace lo que se le dice. */
const hand = { pressed: new Set<string>(), look: { x: 0, y: 0 }, anyPressed: false, wasPressed(action: Action) { return this.pressed.has(action); }, isDown: () => false };
const pad = hand as unknown as Controller;

interface Bout { readonly screen: EditorScreen; readonly press: (...actions: string[]) => void; readonly root: HTMLElement; tried: number; ship: number; picked: number; left: number }
let bout: Bout, seconds = 0;
beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  const quiet = (): void => undefined, screen = new EditorScreen(document.body, { tryOut: () => { bout.tried++; }, back: () => { bout.left++; }, sound: quiet, ship: { name: () => `Ship ${bout.ship}`, step: (d) => { bout.ship += d; }, pick: () => { bout.picked++; } } });
  bout = {
    screen, tried: 0, ship: 1, picked: 0, left: 0, root: document.body.querySelector<HTMLElement>('.editor')!,
    press: (...actions) => {
      hand.pressed = new Set(actions);
      screen.step(pad);
      hand.pressed.clear();
      screen.draw(seconds += 1 / 60);
    },
  };
});

const shown = (): HTMLElement => [...bout.root.querySelectorAll<HTMLElement>('.menu')].find((menu) => !menu.hidden)!;
/** Una de las cosas que se pueden añadir, o una herramienta, por su nombre. */
const tile = (name: string): HTMLElement => [...shown().querySelectorAll<HTMLElement>('.tiles button')].find(({ textContent }) => textContent === name)!;
const kinds = (): string[] => { bout.screen.close(); bout.screen.reopen(); return findOwn(bout.screen.course)!.sketch.pieces.map(({ kind }) => kind); };
const focused = (): string => shown().querySelector('.focused .label')?.firstChild?.textContent ?? '';
/** Pasa por todas las filas de todas las herramientas, cambiando cada valor. */
function visitEverything(): void {
  for (let tool = 0; tool < 6; tool++) {
    for (let row = 1; row < shown().children.length; row++) {
      bout.press('menuDown');
      bout.press('menuRight');
      bout.press('menuLeft');
    }
    while (focused() !== 'Editing') bout.press('menuUp');
    bout.press('menuRight');
  }
}

/** Aprieta y arrastra cosas al azar. @returns lo último que se hizo, para saber qué lo rompe */
function fumble(random: Random, moves: number): void {
  const trail: string[] = [], [plan, strip] = bout.root.querySelectorAll<HTMLCanvasElement>('.plan, .strip');
  const ACTIONS = ['menuDown', 'menuDown', 'menuUp', 'menuRight', 'menuRight', 'menuLeft', 'menuLeft', 'accept', 'next', 'previous', 'undo', 'redo', 'remove', 'view'] as const;
  try {
    for (let i = 0; i < moves; i++) {
      const luck = random();
      if (luck < 0.06) {
        const all = [...shown().querySelectorAll<HTMLElement>('.tiles button')], one = pick(random, all);
        trail.push(`${focused()}: clic en ${one.textContent}`);
        one.click();
        bout.press();
      } else if (luck < 0.1) {
        const all = [...shown().querySelectorAll<HTMLElement>('.tiled:nth-child(2) button')], at = (): PointerEventInit => ({ clientX: random() * 900, clientY: random() * 500, button: 0, bubbles: true });
        if (all.length === 0) continue;
        const one = pick(random, all);
        trail.push(`${focused()}: arrastrar ${one.textContent}`);
        one.dispatchEvent(new PointerEvent('pointerdown', at()));
        for (let k = 0; k < 3; k++) {
          window.dispatchEvent(new PointerEvent('pointermove', at()));
          bout.press();
        }
        window.dispatchEvent(new PointerEvent(random() < 0.9 ? 'pointerup' : 'pointercancel', at()));
      } else if (luck < 0.8) {
        const action = pick(random, ACTIONS);
        // Escribir un nombre se queda esperando al teclado.
        if (action === 'accept' && ['Done', 'Name'].includes(focused())) continue;
        trail.push(`${focused()}: ${action}`);
        bout.press(action);
      } else if (luck < 0.9) {
        const angle = random() * Math.PI * 2;
        trail.push(`${focused()}: palanca`);
        hand.look = { x: Math.cos(angle), y: Math.sin(angle) };
        for (let k = 0; k < 12; k++) bout.press();
        hand.look = { x: 0, y: 0 };
      } else {
        const canvas = random() < 0.6 ? plan : strip, at = (): PointerEventInit => ({ clientX: random() * 900, clientY: random() * 500, button: 0, pointerId: 1 });
        trail.push(`${focused()}: ratón`);
        canvas.dispatchEvent(new PointerEvent('pointerdown', at()));
        for (let k = 0; k < 4; k++) {
          canvas.dispatchEvent(new PointerEvent('pointermove', at()));
          bout.press(...(random() < 0.2 ? [pick(random, ['next', 'remove', 'undo', 'menuRight'])] : []));
        }
        canvas.dispatchEvent(new PointerEvent('pointerup', at()));
        if (random() < 0.3) canvas.dispatchEvent(new MouseEvent('dblclick', at()));
      }
    }
  } catch (error) { throw new Error(`Tras ${trail.slice(-8).join(' · ')}`, { cause: error }); }
}

describe('la pantalla del editor', () => {
  it('se abre por un óvalo llano, sin nada más antes, y deja pasar por todo', () => {
    // Justo lo que se quedaba congelado: el óvalo no tiene alturas ni piezas, y los menús preguntaban por ellas.
    const id = addOwn(plainOval('Óvalo'), null)!;
    expect(bout.screen.open(id)).toBe(true);
    visitEverything();
    expect(focused()).toBe('Editing');
  });

  it('se cambia de herramienta aunque haya más de unas cosas que de otras', () => {
    // El otro bloqueo: con cogido el punto de altura 15, el menú de las curvas preguntaba por la curva 15.
    const id = addOwn(sketchFrom(generatedCourse(findCode({ hills: 'steep' }, seededRandom(4)))), null)!, { corners, heights } = findOwn(id)!.sketch;
    expect(heights.length).toBeGreaterThan(corners.length);
    bout.screen.open(id);
    for (let i = 0; i < heights.length; i++) {
      bout.press('menuRight');
      bout.press('menuLeft');
      bout.press('next');
    }
    visitEverything();
  });

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))('aguanta mucho rato de cambios al azar, tanda %i', (seed) => {
    const random = seededRandom(seed * 31), sketch = seed % 3 === 0 ? plainOval('Óvalo') : sketchFrom(generatedCourse(findCode({}, random)));
    bout.screen.open(addOwn(sketch, null)!);
    fumble(random, 300);
    bout.screen.close();
    // Y lo que queda guardado se puede volver a abrir.
    for (const { id } of ownCourses()) expect(bout.screen.open(id)).toBe(true);
  }, 60000);
});

describe('el peralte de una curva, en el editor', () => {
  const row = (name: string): HTMLElement | undefined => [...shown().children as HTMLCollectionOf<HTMLElement>].find((one) => !one.hidden && one.querySelector('.label')?.firstChild?.textContent === name);
  const said = (name: string): string => row(name)?.querySelector('.value')?.textContent ?? '';
  /** Las flechas de una fila, como con el ratón. */
  const turn = (name: string, direction: 0 | 1): void => { row(name)!.querySelectorAll<HTMLElement>('.arrow')[direction].click(); bout.press(); };
  const corner = (): ReturnType<typeof plainOval>['corners'][number] => { bout.screen.close(); bout.screen.reopen(); return findOwn(bout.screen.course)!.sketch.corners[0]; };

  it('sus filas lo alargan, lo acortan y lo devuelven a como iba', () => {
    bout.screen.open(addOwn(plainOval('Prueba'), null)!);
    expect([said('Banking starts'), said('Banking ends')]).toEqual(['As usual', 'As usual']);
    expect([row('Tilts over'), row('Levels over')]).toEqual([undefined, undefined]);
    turn('Banking starts', 0);
    expect(corner().before).toBeUndefined();
    turn('Banking starts', 1);
    turn('Banking starts', 1);
    expect(said('Banking starts')).toBe('110 m before');
    expect(corner().before).toEqual({ hold: 1100, ease: null });
    turn('Tilts over', 1);
    turn('Tilts over', 1);
    expect(corner().before!.ease).toBeGreaterThan(1500);
    expect(row('Tilts over')!.textContent).toContain('Good at any speed');
    for (let i = 0; i < 20; i++) turn('Tilts over', 0);
    expect(row('Tilts over')!.textContent).toContain('may fly off');
    for (let i = 0; i < 12; i++) turn('Banking starts', 0);
    expect(said('Banking starts')).toBe('As usual');
    expect(corner().before).toBeUndefined();
  });

  it('el peralte es el que se pone, aunque la curva sea muy abierta, y por debajo de cero vuelve a ser el de la pista', async () => {
    bout.screen.open(addOwn(plainOval('Prueba'), null)!);
    expect(row('Banking')!.textContent).toContain('It leans 13° here');
    for (let i = 0; i < 4; i++) turn('Banking', 1);
    expect(said('Banking')).toBe('24°');
    await new Promise((done) => { setTimeout(done, 200); });
    bout.press();
    expect(row('Banking')!.textContent).not.toContain('leans');
    expect(corner()).toMatchObject({ firm: true });
    for (let i = 0; i < 9; i++) turn('Banking', 0);
    expect(said('Banking')).toBe('As the course');
    expect(corner().firm).toBeUndefined();
  });
});

describe('añadir piezas', () => {
  beforeEach(() => { bout.screen.open(addOwn(plainOval('Óvalo'), null)!); });

  it('con un clic en la que se quiera, y otra vez después de borrarla', () => {
    // Lo que no se podía hacer con el ratón: pulsar la fila solo cambiaba de pieza.
    tile('Pieces').click();
    for (const name of ['Jump', 'Loop', 'Tunnel']) tile(name).click();
    expect(kinds()).toEqual(['jump', 'loop', 'tunnel']);
    for (let i = 0; i < 3; i++) bout.press('remove');
    expect(kinds()).toEqual([]);
    tile('Jump').click();
    expect(kinds()).toEqual(['jump']);
    tile('Boosts & leaps').click();
    tile('Leap band').click();
    kinds();
    expect(findOwn(bout.screen.course)!.sketch.items.map(({ kind }) => kind)).toContain('leap');
  });

  it('con el mando: a los lados se elige y con A se añade', () => {
    while (tile('Pieces').className !== 'lit') bout.press('menuRight');
    bout.press('menuDown');
    expect(focused()).toBe('Add a piece');
    bout.press('menuRight');
    bout.press('menuRight');
    bout.press('accept');
    bout.press('accept');
    expect(kinds()).toEqual(['loop', 'loop']);
  });

  it('una rampa con vacío detrás: desde qué velocidad se pasa, y se puede volver a poner la pista', async () => {
    const row = (name: string): HTMLElement | undefined => [...shown().children as HTMLCollectionOf<HTMLElement>].find((one) => !one.hidden && one.querySelector('.label')?.firstChild?.textContent === name);
    tile('Pieces').click();
    tile('Jump').click();
    bout.press();
    expect(row('Gap length')).toBeUndefined();
    while (focused() !== 'Behind the ramp') bout.press('menuDown');
    bout.press('menuRight');
    for (let i = 0; i < 100 && row('Gap length')?.textContent?.includes('Checking'); i++) {
      await new Promise((done) => { setTimeout(done, 5); });
      bout.press();
    }
    expect(row('Behind the ramp')?.textContent).toContain('Nothing, fly over');
    expect(row('Gap length')?.textContent).toMatch(/Clears from \d+ km\/h|Any speed clears it/);
    bout.press('menuLeft');
    expect(kinds()).toEqual(['jump']);
    tile('Gap jump').click();
    expect(kinds()).toEqual(['jump', 'gap']);
  });

  it('la carretera retorcida: sus filas dicen cómo queda, y quedarse así solo sale si no da la vuelta entera', () => {
    const twist = (): unknown => { expect(kinds()).toEqual(['twist']); return findOwn(bout.screen.course)!.sketch.pieces[0]; }, reach = (name: string): void => { for (let i = 0; i < 20 && focused() !== name; i++) bout.press('menuDown'); expect(focused()).toBe(name); };
    const row = (name: string): HTMLElement | undefined => [...shown().children as HTMLCollectionOf<HTMLElement>].find((one) => !one.hidden && one.querySelector('.label')?.firstChild?.textContent === name);
    tile('Pieces').click();
    tile('Twist').click();
    expect(twist()).toMatchObject({ kind: 'twist', turn: 360, on: true, length: 9000 });
    expect([row('Twist')?.textContent, row('Twist length')?.textContent]).toEqual([expect.stringContaining('All the way round'), expect.stringContaining('Good at any speed')]);
    expect(row('Stays twisted')).toBeUndefined();
    reach('Twist');
    for (let i = 0; i < 12; i++) bout.press('menuLeft');
    expect(row('Twist')?.textContent).toContain('Upside down');
    expect(row('Stays twisted')).toBeDefined();
    expect(row('Twist length')?.textContent).toContain('Good at any speed');
    reach('Direction');
    bout.press('menuRight');
    reach('Comes out');
    bout.press('menuRight');
    reach('Stays twisted');
    bout.press('menuRight');
    expect(twist()).toMatchObject({ turn: -180, on: false, hold: 100 });
    expect([row('Direction')?.textContent, row('Comes out')?.textContent]).toEqual([expect.stringContaining('To the right'), expect.stringContaining('Rolling back')]);
    reach('Twist length');
    for (let i = 0; i < 90; i++) bout.press('menuLeft');
    expect(row('Twist length')?.textContent).toContain('So sharp that fast ships may fly off');
  });

  it('arrastrándola a la pista; fuera de ella no se pone', async () => {
    tile('Pieces').click();
    const at = (x: number, y: number): PointerEventInit => ({ clientX: x, clientY: y, button: 0, bubbles: true }), carry = (x: number, y: number): void => {
      tile('Jump').dispatchEvent(new PointerEvent('pointerdown', at(5, 5)));
      window.dispatchEvent(new PointerEvent('pointermove', at(40, 40)));
      window.dispatchEvent(new PointerEvent('pointermove', at(x, y)));
      window.dispatchEvent(new PointerEvent('pointerup', at(x, y)));
      // El clic que sigue a soltarla no añade otra.
      tile('Jump').click();
    };
    carry(450, 250);
    expect(bout.root.querySelector('.said')?.textContent).toBe('Drop it on the road');
    expect(kinds()).toEqual([]);
    await new Promise((done) => { setTimeout(done, 5); });
    // La recta de abajo del óvalo, que está centrado en el plano.
    const { sketch: { corners } } = findOwn(bout.screen.course)!, tall = Math.min((900 - 112) / (corners[0].x * 2 + 760), (500 - 112) / (corners[1].z * 2 + 760)) * corners[1].z;
    carry(450, 250 + tall);
    expect(kinds()).toEqual(['jump']);
    expect(findOwn(bout.screen.course)!.sketch.pieces[0].corner).toBe(1);
  });

  it('lo último que se cambia se guarda aunque se salga, o se pruebe, en ese mismo instante', () => {
    tile('Pieces').click();
    tile('Jump').click();
    bout.press('tryOut');
    expect([bout.tried, findOwn(bout.screen.course)!.sketch.pieces.length]).toEqual([1, 1]);
    tile('Jump').click();
    bout.press('cancel');
    expect([bout.left, findOwn(bout.screen.course)!.sketch.pieces.length]).toEqual([1, 2]);
  });

  it('la tecla de borrar borra, y no se sale del editor', () => {
    tile('Pieces').click();
    tile('Loop').click();
    bout.press('remove', 'cancel');
    expect([kinds(), bout.left]).toEqual([[], 0]);
    bout.press('cancel');
    expect(bout.left).toBe(1);
  });

  it('pulsar el nombre deja escribirlo, y pulsar la nave la elige: las flechas solo cambian', () => {
    tile('Whole course').click();
    const row = (label: string): HTMLElement => [...shown().children].find((one) => one.querySelector('.label')?.firstChild?.textContent === label) as HTMLElement;
    row('Name').querySelector<HTMLElement>('.label')!.click();
    expect(row('Name').querySelector('.value')?.textContent).toBe('Óvalo▏');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    row('Ship').querySelector<HTMLElement>('.value')!.click();
    expect([bout.picked, bout.ship]).toEqual([1, 1]);
    row('Ship').querySelectorAll<HTMLElement>('.arrow')[1].click();
    expect([bout.picked, bout.ship]).toEqual([1, 2]);
  });
});

describe('la nave con la que se prueba', () => {
  it('se cambia sin salir del editor, o se va a elegirla y se vuelve a lo mismo', () => {
    bout.screen.open(addOwn(plainOval('Óvalo'), null)!);
    bout.press('next');
    const held = shown().children[1].textContent;
    while (focused() !== 'Ship') bout.press('menuDown');
    bout.press('menuRight');
    expect([bout.ship, shown().querySelector('.focused .value')?.textContent]).toEqual([2, 'Ship 2']);
    bout.press('accept');
    expect(bout.picked).toBe(1);
    bout.screen.close();
    bout.screen.reopen();
    expect([bout.root.hidden, focused(), shown().children[1].textContent]).toEqual([false, 'Ship', held]);
  });
});

describe('un menú', () => {
  it('no deja elegida una fila que se esconde', () => {
    let hidden = false;
    const done: string[] = [], row = (label: string, more: Partial<MenuRow> = {}): MenuRow => ({ label, accept: () => done.push(label), ...more });
    const menu = new Menu([row('uno'), row('dos', { hidden: () => hidden }), row('tres')], () => undefined), press = (...actions: string[]): void => { hand.pressed = new Set(actions); menu.handle(pad); };
    press('menuDown');
    expect(menu.focus).toBe(1);
    hidden = true;
    menu.refresh();
    expect(menu.focus).toBe(0);
    press('menuDown');
    press('accept');
    expect(done).toEqual(['tres']);
  });

  it('con todas las filas escondidas, no se queda buscando', () => {
    const menu = new Menu([{ label: 'uno', hidden: () => true }, { label: 'dos', hidden: () => true }], () => undefined);
    hand.pressed = new Set(['menuDown']);
    menu.handle(pad);
    expect(menu.focus).toBe(0);
  });
});
