import { beforeEach, describe, expect, it } from 'vitest';
import { writeSketch } from '../src/editor/sketchFile';
import { COURSES, findCourse, isShared, trackOf } from '../src/game/courses';
import { canKeep, isLent, keepLent, lendOwn, lentCourse, receiveCourse, textOfLent } from '../src/game/lentCourses';
import type { OwnCourse } from '../src/game/ownCourses';
import { MOST_OWN, addOwn, dropOwn, findOwn, ownCourses, ownSpec, plainOval, sketchFrom } from '../src/game/ownCourses';
import { generatedCourse } from '../src/game/generatedCourses';
import { print } from '../src/game/print';
import type { Track } from '../src/track/track';
import { createFrame } from '../src/track/track';

function fakeStorage() {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; }, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); },
    key: (i: number) => [...items.keys()][i] ?? null, clear: () => items.clear(),
  };
}

beforeEach(() => {
  for (const { id } of ownCourses()) dropOwn(id);
  Object.assign(globalThis, { localStorage: fakeStorage() });
});

const own = (id: string | null): OwnCourse => findOwn(id ?? '')!;
/** El trazado, con todas sus cifras. */
const pathOf = (track: Track): number[] => { const f = createFrame(); return Array.from({ length: 60 }, (_, i) => track.sample((track.length * i) / 60, f)).flatMap(({ pos, basis: { up }, halfWidth }) => [pos.x, pos.y, pos.z, up.x, up.y, up.z, halfWidth]); };

describe('pistas hechas por otro jugador', () => {
  it('la que se manda sale igual de su texto, y no se queda con las propias si no se pide', () => {
    const id = addOwn(sketchFrom(generatedCourse('LQCWIFUT')), 912.345678), course = lendOwn(own(id))!, text = textOfLent(course)!, mine = lentCourse(course)!, record = ownSpec(own(id));
    expect([isLent(course), isShared(course), findCourse(course)]).toEqual([true, false, mine]);
    // Las marcas son las mismas que corriéndola en el equipo de quien la ha hecho.
    expect([mine.lapKey, mine.raceKey, mine.seed, mine.pace, mine.name]).toEqual([record.lapKey, record.raceKey, record.seed, record.pace, record.name]);
    // En el otro equipo no hay más que el texto: se olvida la de aquí mandando otras.
    dropOwn(id!);
    for (let i = 0; i < 8; i++) lendOwn(own(addOwn(plainOval(`Otra ${i}`), null)));
    expect(lentCourse(course)).toBeNull();
    expect(findCourse(course).id).not.toBe(course);
    expect(receiveCourse(course, text)).toBe(true);
    const theirs = lentCourse(course)!;
    expect(theirs).not.toBe(mine);
    expect(JSON.stringify(theirs.circuit)).toBe(JSON.stringify(mine.circuit));
    expect(pathOf(trackOf(theirs))).toEqual(pathOf(trackOf(mine)));
    expect(findOwn(id!)).toBeNull();
  });

  it('se puede guardar, una sola vez, y conserva su número para que valgan las marcas', () => {
    const id = addOwn(plainOval('La de Ana'), 700)!, course = lendOwn(own(id))!, { lapKey } = lentCourse(course)!;
    expect(canKeep(course)).toBe(false);
    dropOwn(id);
    expect(canKeep(course)).toBe(true);
    expect(keepLent(course)).toBe('La de Ana is now in My Courses');
    expect([canKeep(course), ownSpec(own(id)).lapKey, own(id).kmh]).toEqual([false, lapKey, 700]);
    expect(localStorage.getItem(`pista-propia.${id}`)).toContain('La de Ana');
  });

  it('si ese número ya es de otra pista, se guarda aparte sin tocar la que había', () => {
    const id = addOwn(plainOval('Antes'), null)!, course = lendOwn(own(id))!, changed = { ...plainOval('Ahora'), bank: 0.3 };
    dropOwn(id);
    Object.assign(globalThis, { localStorage: fakeStorage() });
    addOwn(changed, null, () => 0);
    const [{ id: other }] = ownCourses();
    // La misma pista con otro nombre ya se tiene; con otra forma, no.
    expect(canKeep(course)).toBe(true);
    const twin = lendOwn({ ...own(other), sketch: { ...changed, bank: 0.5, name: 'Otra versión' } })!;
    expect(canKeep(twin)).toBe(true);
    keepLent(twin);
    expect(ownCourses().map(({ sketch }) => sketch.name).sort()).toEqual(['Ahora', 'Otra versión 2']);
    expect(own(other).sketch.bank).toBe(0.3);
  });

  it('con todo lleno, o si el navegador no guarda, se dice', () => {
    const course = lendOwn({ id: 'abc234', sketch: plainOval('De fuera'), kmh: null, edited: 0 })!;
    while (ownCourses().length < MOST_OWN) addOwn(plainOval('Más'), null);
    expect(keepLent(course)).toMatch(/no room/);
    dropOwn(ownCourses()[0].id);
    Object.assign(globalThis, { localStorage: { ...fakeStorage(), setItem: () => { throw new Error('lleno'); } } });
    expect(keepLent(course)).toMatch(/until you close the game/);
  });

  it('no se cree nada que no cuadre con su nombre o que no sea una pista', () => {
    const course = lendOwn({ id: 'abc234', sketch: plainOval('Buena'), kmh: 800, edited: 0 })!, text = textOfLent(course)!, from = JSON.parse(text) as Record<string, unknown>;
    expect(receiveCourse('v-abc234-1', text)).toBe(false);
    const wrong: readonly unknown[] = [null, 7, [], {}, { ...from, id: '../x' }, { ...from, id: 7 }, { ...from, kmh: 'x' }, { ...from, kmh: -1 }, { ...from, kmh: 1e9 }, { ...from, course: null }, { ...from, course: { ...(from.course as object), corners: [] } }];
    // Aunque la huella sea la del texto que se manda.
    for (const one of wrong) { const sent = JSON.stringify(one); for (const id of ['abc234', '../x', '7']) expect(receiveCourse(`v-${id}-${print(sent)}`, sent), sent.slice(0, 60)).toBe(false); }
    const good = JSON.stringify({ ...from, kmh: null });
    expect(receiveCourse(`v-abc234-${print(good)}`, good)).toBe(true);
    expect(receiveCourse('v-x-1', 'esto no es')).toBe(false);
    // Tampoco pasa por una de las de siempre.
    expect(receiveCourse(COURSES[0].id, text)).toBe(false);
    expect(writeSketch(plainOval('Buena'))).toContain('Buena');
  });
});
