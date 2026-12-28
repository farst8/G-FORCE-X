// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CourseSpec } from '../src/game/courses';
import { COURSES } from '../src/game/courses';
import { generatedCourse } from '../src/game/generatedCourses';
import { GeneratorLog } from '../src/game/generatorLog';
import type { SelectActions } from '../src/hud/courseSelect';
import type { Action, Controller } from '../src/input/inputManager';

/** Un lienzo que se deja dibujar sin que haya nada detrás. */
const brush = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 60 }) : () => undefined), set: () => true });
Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush });

const KEY = 'pistas-favoritas', CODE = 'IXEEC4WF', quiet = (): void => undefined;
/** El juego recién abierto: lo guardado en el navegador se lee otra vez. */
async function boot() {
  vi.resetModules();
  const [store, own, select, screens, settings] = await Promise.all([import('../src/game/favourites'), import('../src/game/ownCourses'), import('../src/hud/courseSelect'), import('../src/hud/ownScreen'), import('../src/game/settings')]);
  return { ...store, ...own, ...select, ...screens, settings: settings.loadSettings(8) };
}
type Booted = Awaited<ReturnType<typeof boot>>;

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe('lo que se recuerda', () => {
  it('marcar y quitar, y sigue ahí al volver a abrir el juego', async () => {
    const first = await boot();
    expect(first.toggleFavourite(COURSES[3])).toBe(true);
    expect(first.toggleFavourite(COURSES[1])).toBe(true);
    const later = await boot();
    expect(later.favourites().map(({ id }) => id)).toEqual([COURSES[3].id, COURSES[1].id]);
    expect(later.toggleFavourite(COURSES[3])).toBe(false);
    expect((await boot()).favourites().map(({ id }) => id)).toEqual([COURSES[1].id]);
  });

  it('una generada se enseña con su nombre sin construirla', async () => {
    const course = generatedCourse(CODE), { toggleFavourite } = await boot();
    toggleFavourite(course);
    const [kept] = (await boot()).favourites();
    expect(kept).toEqual({ id: course.id, name: course.name, neon: course.neon });
  });

  it('una propia sigue siendo favorita al editarla, con el nombre nuevo, y deja de estar al borrarla', async () => {
    const { addOwn, plainOval, findOwn, ownSpec, keepOwn, dropOwn, toggleFavourite, isFavourite, favourites } = await boot(), id = addOwn(plainOval('Before'), null)!;
    const before = ownSpec(findOwn(id)!);
    toggleFavourite(before);
    keepOwn(id, { ...findOwn(id)!.sketch, name: 'After' }, null);
    const after = ownSpec(findOwn(id)!);
    expect(after.id).not.toBe(before.id);
    expect([isFavourite(after.id), favourites().map(({ name }) => name)]).toEqual([true, ['After']]);
    dropOwn(id);
    expect(favourites()).toEqual([]);
  });

  it('las del cartucho no se enseñan mientras no esté puesto, pero no se olvidan', async () => {
    const { toggleFavourite, favourites, isFavourite } = await boot();
    toggleFavourite({ id: 'o-3', name: 'Tres', neon: 1 });
    expect([favourites(), isFavourite('o-3')]).toEqual([[], true]);
  });

  it('aguanta lo guardado aunque esté estropeado', async () => {
    for (const bad of ['{', 'null', '{"a":1}', '[null,3,{"id":7},{"id":"metro"}]', '[{"id":"no-existe","name":"x","neon":1}]']) {
      localStorage.setItem(KEY, bad);
      expect((await boot()).favourites()).toEqual([]);
    }
  });
});

describe('elegir entre las favoritas', () => {
  const hand = { pressed: '', wasPressed(action: Action) { return this.pressed === action; } };
  function open({ CourseSelect, settings }: Booted, race: (course: CourseSpec) => void = quiet) {
    const actions: SelectActions = { race, back: quiet, help: quiet, changed: quiet, sound: quiet, originals: quiet, generate: quiet, own: quiet };
    const screen = new CourseSelect(document.body, COURSES[0], new GeneratorLog(), settings, actions);
    screen.open({ mode: 'race', players: 1 });
    return { screen, press: (...keys: Action[]) => { for (const key of keys) { hand.pressed = key; screen.step(hand as unknown as Controller); hand.pressed = ''; } } };
  }
  const rows = (): string[] => [...document.querySelectorAll('.entry > span:not(.star)')].map((one) => one.textContent!);
  const title = (): string => document.querySelector('.sheet h1')!.textContent!;
  const tab = (at: number): HTMLElement => document.querySelectorAll<HTMLElement>('.shelves button')[at];

  it('se marca la señalada, se pasa a la otra lista y se corre desde ella', async () => {
    const raced: string[] = [], { press } = open(await boot(), ({ id }) => raced.push(id));
    press('menuDown', 'menuDown', 'favourite');
    expect(title()).toBe(`${COURSES[2].name}★`);
    press('menuDown', 'favourite', 'next');
    expect(rows()).toEqual([COURSES[2].name, COURSES[3].name]);
    expect(document.querySelector<HTMLElement>('.doors')!.hidden).toBe(true);
    press('menuDown', 'accept');
    expect(raced).toEqual([COURSES[3].id]);
    press('menuDown');
    expect(title()).toBe(`${COURSES[2].name}★`);
    press('previous');
    expect([rows().length, title()]).toEqual([COURSES.length + 3, `${COURSES[3].name}★`]);
  });

  it('una que se quita no salta de la lista hasta que se sale de ella', async () => {
    const booted = await boot();
    booted.toggleFavourite(COURSES[4]);
    booted.toggleFavourite(COURSES[5]);
    const { press } = open(booted);
    press('next', 'favourite');
    expect([rows().length, tab(1).textContent, title()]).toEqual([2, '★ Favourites 1', `${COURSES[4].name}☆`]);
    press('previous', 'next');
    expect(rows()).toEqual([COURSES[5].name]);
  });

  it('sin ninguna, lo dice y no hay nada que elegir', async () => {
    const race = vi.fn(), { screen, press } = open(await boot(), race);
    press('next', 'menuDown', 'menuUp', 'menuRight', 'favourite', 'accept');
    screen.draw(1);
    expect([rows(), title(), screen.verbNow]).toEqual([[], 'Favourites', '']);
    expect(document.querySelector('.sheet > p')!.textContent).toContain('None yet');
    expect(race).not.toHaveBeenCalled();
  });

  it('la estrella de una fila la marca sin elegirla ni señalarla', async () => {
    const race = vi.fn();
    open(await boot(), race);
    document.querySelectorAll<HTMLElement>('.entry .star')[6].click();
    expect([tab(1).textContent, title(), race.mock.calls.length]).toEqual(['★ Favourites 1', `${COURSES[0].name}☆`, 0]);
    tab(1).click();
    expect(rows()).toEqual([COURSES[6].name]);
  });

  it('las entradas a otras pantallas no se marcan', async () => {
    const booted = await boot(), { press } = open(booted);
    press('menuUp', 'favourite', 'menuUp', 'favourite', 'menuUp', 'favourite');
    expect(booted.favourites()).toEqual([]);
  });

  it('al volver sigue en la que se corrió, aunque se haya marcado o borrado otra por el camino', async () => {
    const booted = await boot(), { addOwn, plainOval, findOwn, ownSpec, dropOwn, toggleFavourite } = booted, id = addOwn(plainOval('Mine'), null)!;
    toggleFavourite(ownSpec(findOwn(id)!));
    toggleFavourite(COURSES[7]);
    const { screen, press } = open(booted);
    press('next', 'menuDown');
    screen.close();
    dropOwn(id);
    screen.open({ mode: 'race', players: 1 }, COURSES[7].id);
    expect([rows(), title()]).toEqual([[COURSES[7].name], `${COURSES[7].name}★`]);
  });

  it('una propia se marca también en su pantalla, y borrarla la quita', async () => {
    const booted = await boot(), { OwnScreen, addOwn, plainOval, favourites, settings } = booted, id = addOwn(plainOval('Mine'), null)!;
    const screen = new OwnScreen(document.body, settings, { race: quiet, planned: quiet, edit: quiet, generate: quiet, back: quiet, help: quiet, changed: quiet, sound: quiet });
    screen.open({ mode: 'race', players: 1 }, id);
    document.querySelector<HTMLElement>('.sheet h1 .star')!.click();
    expect(favourites().map(({ name }) => name)).toEqual(['Mine']);
    for (const label of ['Delete', 'Delete it']) [...document.querySelectorAll<HTMLElement>('.row')].find((row) => row.querySelector('.label')!.firstChild!.textContent === label)!.click();
    expect([favourites(), JSON.parse(localStorage.getItem(KEY)!)]).toEqual([[], []]);
  });
});
