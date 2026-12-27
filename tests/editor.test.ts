import { beforeEach, describe, expect, it } from 'vitest';
import { lookOver } from '../src/editor/checker';
import { compile } from '../src/editor/compile';
import { sketchOf } from '../src/editor/convert';
import type { ItemKind, PieceKind, Sketch } from '../src/editor/sketch';
import { ITEM_KINDS, LIMITS, PIECE_KINDS } from '../src/editor/sketch';
import { readSketch, writeSketch } from '../src/editor/sketchFile';
import type { Layer } from '../src/editor/workbench';
import { Workbench } from '../src/editor/workbench';
import { findCourse } from '../src/game/courses';
import { drawOwnCup, findCup, newCup } from '../src/game/cups';
import { marksOf } from '../src/game/marks';
import { MOST_OWN, addOwn, dropOwn, duplicateOwn, findOwn, keepOwn, nameOwn, openOwn, ownCourses, ownSpec, plainOval, sweepMarks } from '../src/game/ownCourses';
import { generate } from '../src/generator/courseGenerator';
import type { Generated } from '../src/generator/courseGenerator';
import { PLACES, findCode } from '../src/generator/traits';
import { seededRandom } from '../src/math/random';
import { KMH_PER_UNIT } from '../src/physics/constants';
import { computeStats } from '../src/physics/machine';
import { OWN_RULES } from '../src/physics/rules';
import { DIFFICULTIES } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { SHIPS } from '../src/race/roster';
import { buildCircuit } from '../src/track/circuitBuilder';
import { createFrame } from '../src/track/track';

/** El almacén del navegador: lo guardado se ve también como propiedades, que es como se recorre. */
function fakeStorage(): Record<string, unknown> {
  const store: Record<string, unknown> = {}, hidden = (value: unknown): PropertyDescriptor => ({ value, enumerable: false });
  return Object.defineProperties(store, {
    getItem: hidden((key: string) => store[key] ?? null), setItem: hidden((key: string, value: string) => { store[key] = value; }), removeItem: hidden((key: string) => { delete store[key]; }),
  });
}
beforeEach(() => { Object.assign(globalThis, { localStorage: fakeStorage() }); });

const LAYERS: readonly Layer[] = ['corners', 'heights', 'widths', 'pieces', 'items'];
const generated = (seed: number): Generated => generate(findCode({ place: PLACES[seed % PLACES.length] }, seededRandom(seed)));
const sketchFor = ({ circuit, traits }: Generated): Sketch => sketchOf(circuit, { name: 'Prueba', place: traits.place, music: 'muteCity', neon: 0x37e8ff });
/** Lo más que se separan dos trazados, mirados a la misma parte de la vuelta. */
function apart(a: Workbench['track'], b: Workbench['track']): number {
  const f = createFrame(), g = createFrame();
  return Math.max(...Array.from({ length: 200 }, (_, i) => { const p = a.sample((i / 200) * a.length, f).pos, q = b.sample((i / 200) * b.length, g).pos; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); }));
}

describe('de una pista generada a una editable', () => {
  it('vuelve a salir la misma pista', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const built = generated(seed), sketch = sketchFor(built), again = buildCircuit(compile(sketch).circuit);
      expect(apart(built.track, again)).toBeLessThan(1);
      expect(again.zones.boostPads.length).toBe(built.track.zones.boostPads.length);
      expect(again.zones.pits.length).toBe(built.track.zones.pits.length);
    }
  }, 20000);

  it('aguanta cualquier cambio sin romperse', () => {
    const random = seededRandom(5), pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    for (let seed = 1; seed <= 4; seed++) {
      const bench = new Workbench(sketchFor(generated(seed)));
      for (let i = 0; i < 40; i++) {
        const layer = pick(LAYERS), dice = random(), { total } = bench.compiled.route;
        bench.turnTo(layer, random() * total);
        if (dice < 0.4) bench.add(layer === 'pieces' ? pick<PieceKind>(PIECE_KINDS) : layer === 'items' ? pick<ItemKind>(ITEM_KINDS) : null, random() < 0.5 ? undefined : random() * total);
        else if (dice < 0.55) bench.remove();
        else if (layer === 'corners') {
          if (dice < 0.65) bench.addChicane();
          else bench.moveCorner((random() - 0.5) * 40000, (random() - 0.5) * 40000);
        } else bench.moveTo(random() * total);
        bench.update(Infinity);
        expect(bench.marks.every(({ pos: { x, y, z }, halfWidth }) => [x, y, z, halfWidth].every(Number.isFinite))).toBe(true);
      }
    }
  }, 20000);
});

describe('la mesa del editor', () => {
  it('deshace y rehace hasta el principio', () => {
    const bench = new Workbench(sketchFor(generated(3))), start = JSON.stringify(bench.sketch);
    bench.addChicane();
    bench.hold('corners', 0);
    bench.moveCorner(1000, 2000);
    bench.settle();
    bench.turnTo('pieces');
    bench.add('jump');
    const end = JSON.stringify(bench.sketch);
    while (bench.undo());
    expect(JSON.stringify(bench.sketch)).toBe(start);
    while (bench.redo());
    expect(JSON.stringify(bench.sketch)).toBe(end);
  });

  it('cuenta como un solo cambio lo que se arrastra de una vez', () => {
    const bench = new Workbench(plainOval('Óvalo'));
    for (let i = 1; i <= 20; i++) bench.moveCorner(9000 + i * 50, -4500);
    expect(bench.undoable).toBe(1);
    bench.settle();
    bench.moveCorner(9000, -5000);
    expect(bench.undoable).toBe(2);
  });

  it('una esquina nueva no mueve la pista, y al quitarla todo queda donde estaba', () => {
    const bench = new Workbench(sketchFor(generated(4))), before = bench.track, places = bench.sketch.items.map((_, i) => bench.placeOf('items', i));
    bench.turnTo('corners', 0);
    bench.add();
    bench.update(Infinity);
    expect(apart(before, bench.track)).toBeLessThan(5);
    bench.sketch.items.forEach((_, i) => expect(Math.abs(bench.placeOf('items', i) - places[i])).toBeLessThan(5));
    bench.remove();
    bench.update(Infinity);
    expect(apart(before, bench.track)).toBeLessThan(5);
    bench.sketch.items.forEach((_, i) => expect(Math.abs(bench.placeOf('items', i) - places[i])).toBeLessThan(5));
  });

  it('mover la línea de salida solo cambia por dónde se empieza a contar', () => {
    const bench = new Workbench(sketchFor(generated(7))), where = (): Array<{ x: number; z: number }> => bench.sketch.items.map((_, i) => { const { x, z } = bench.track.sample(bench.track.fromPlan(bench.placeOf('items', i) / bench.compiled.route.total), createFrame()).pos; return { x, z }; }), before = where(), old = bench.track;
    for (const part of [0.13, 0.5, 0.3]) {
      bench.moveStart(bench.compiled.route.total * part);
      bench.update(Infinity);
      where().forEach(({ x, z }, i) => expect(Math.hypot(x - before[i].x, z - before[i].z)).toBeLessThan(30));
      expect(Math.abs(bench.track.length - old.length)).toBeLessThan(60);
    }
  });

  it('al mover una esquina, lo que hay en la otra punta no se mueve', () => {
    const bench = new Workbench(plainOval('Óvalo')), pit = (): { x: number; z: number } => { const { pos: { x, z } } = bench.nearest(bench.placeOf('items', 0)); return { x, z }; }, before = pit();
    bench.hold('corners', 1);
    bench.moveCorner(12000, 7000);
    bench.update(Infinity);
    expect(Math.hypot(pit().x - before.x, pit().z - before.z)).toBeLessThan(300);
  });

  it('cada pieza cabe en un óvalo, y los pilotos de pruebas la pasan', () => {
    for (const kind of PIECE_KINDS) {
      const bench = new Workbench(plainOval('Óvalo'));
      bench.turnTo('pieces', 0);
      bench.add(kind);
      bench.test();
      expect(bench.compiled.omitted, kind).toHaveLength(0);
      expect(bench.warnings, kind).toHaveLength(0);
      expect(bench.kmh, kind).toBeGreaterThan(500);
    }
  });

  it('un looping nuevo no cae encima de lo que ya hay', () => {
    const bench = new Workbench(plainOval('Óvalo'));
    bench.edit('', ({ pieces }) => { pieces.push({ kind: 'jump', corner: 1, along: 0.5, rise: 150, drop: 0 }); });
    bench.update(Infinity);
    bench.turnTo('corners', bench.placeOf('corners', 1));
    bench.turnTo('pieces', bench.placeOf('corners', 1));
    bench.add('loop');
    bench.test();
    expect(bench.sketch.pieces[1].corner).not.toBe(1);
    expect(bench.warnings).toHaveLength(0);
  });

  it('una pieza puesta en un sitio se queda ahí, y si no puede ser, en el más cercano', () => {
    for (let seed = 1; seed <= 4; seed++) for (const part of [0.15, 0.5, 0.8]) for (const kind of ['tunnel', 'open', 'jump', 'half pipe'] as const) {
      const bench = new Workbench(sketchFor(generated(seed))), d = bench.compiled.route.total * part;
      bench.edit('', (sketch) => { sketch.pieces = []; });
      bench.update(Infinity);
      bench.turnTo('pieces', d);
      expect(bench.add(kind, d)).toBe(true);
      expect(Math.abs(bench.place - d), `${kind} en ${part} de ${seed}`).toBeLessThan(1);
    }
    const bench = new Workbench(plainOval('Óvalo'));
    bench.turnTo('pieces', 0);
    bench.add('tube', 12000);
    bench.add('tube', 14000);
    expect(bench.compiled.omitted).toHaveLength(0);
    expect(Math.abs(bench.place - 14000)).toBeLessThan(9000);
  });

  it('en una recta larga caben varios loopings, y no se pisan', () => {
    const sketch = plainOval('Óvalo');
    for (const corner of sketch.corners) corner.x *= 2;
    const bench = new Workbench(sketch), { total } = bench.compiled.route;
    bench.turnTo('pieces', 0);
    for (const part of [0.42, 0.5, 0.58]) expect(bench.add('loop', total * part)).toBe(true);
    bench.test();
    expect(new Set(bench.sketch.pieces.map(({ corner }) => corner))).toEqual(new Set([1]));
    expect(bench.warnings).toHaveLength(0);
    expect(bench.kmh).toBeGreaterThan(500);
    expect(bench.track.zones.loops).toHaveLength(3);
    const places = bench.order('pieces').map((i) => bench.placeOf('pieces', i));
    bench.track.zones.loops.forEach(({ start }, i) => expect(Math.abs(bench.markAt(start).d - places[i])).toBeLessThan(700));
    // También con la salida entre dos de ellos.
    bench.moveStart((places[0] + 14000 + places[1]) / 2);
    bench.update(Infinity);
    expect(bench.compiled.omitted).toHaveLength(0);
    expect(bench.track.zones.loops).toHaveLength(3);
  });

  it('lo que se pone solo no trae avisos: ni un looping se mete en otro tramo, ni un salto parece una curva cerrada', () => {
    // En las primeras, antes de mirarlo, alguno se echaba encima de otra recta; en la última, un salto en una curva con peralte parecía una curva cerrada.
    for (const seed of [9, 12, 32, 30]) {
      const bench = new Workbench(sketchFor(generated(seed)));
      bench.edit('', (sketch) => { sketch.pieces = []; });
      bench.turnTo('pieces');
      const seen = (): string[] => new Workbench(bench.sketch).warnings.map(({ text }) => text), before = seen();
      for (const kind of ['jump', 'jump', 'loop', 'loop'] as const) {
        expect(bench.add(kind), `${seed} ${kind}`).toBe(true);
        expect(seen(), `${seed} ${kind}`).toEqual(before);
      }
    }
  });
  it('un salto junto a la salida va entero: en la línea no hay ningún escalón', () => {
    for (const away of [200, 900, -200, -800]) {
      const bench = new Workbench(plainOval('Óvalo')), frame = createFrame(), height = (s: number): number => bench.track.sample(bench.track.wrap(s), frame).pos.y;
      bench.turnTo('pieces', 0);
      bench.edit('', ({ pieces }) => { pieces.push({ kind: 'jump', ...bench.compiled.route.spotAt(away), rise: 300, drop: 0 }); });
      bench.update(Infinity);
      for (let s = -300; s < 300; s += 20) expect(Math.abs(height(s + 20) - height(s)), `a ${away}, en ${s}`).toBeLessThan(12);
      expect(bench.track.zones.jumps).toHaveLength(1);
    }
  });

  it('si ya no cabe, lo dice y no cambia nada', () => {
    const bench = new Workbench(plainOval('Óvalo'));
    bench.turnTo('pieces', 0);
    let tubes = 0;
    while (tubes < 20 && (bench.add('tube') || bench.add('tube', 9000))) tubes++;
    const before = JSON.stringify(bench.sketch), { index, undoable } = bench;
    expect(tubes).toBeGreaterThan(2);
    expect(tubes).toBeLessThan(10);
    expect(bench.add('tube')).toBe(false);
    expect(bench.add('tube', 9000)).toBe(false);
    expect([JSON.stringify(bench.sketch), bench.index, bench.undoable]).toEqual([before, index, undoable]);
    bench.update(Infinity);
    expect(bench.compiled.omitted).toHaveLength(0);
  });

  it('lo que se borra se puede volver a poner, y al deshacer queda cogido', () => {
    const bench = new Workbench(plainOval('Óvalo'));
    bench.turnTo('pieces', 0);
    for (const kind of PIECE_KINDS) {
      bench.add(kind);
      bench.remove();
      expect([bench.sketch.pieces.length, bench.index]).toEqual([0, -1]);
      bench.undo();
      expect([bench.sketch.pieces[bench.index]?.kind, bench.sketch.pieces.length]).toEqual([kind, 1]);
      bench.remove();
      expect(bench.add(kind)).toBe(true);
      bench.remove();
    }
  });

  it('paso a paso, un looping cruza las curvas y un salto la línea de salida', () => {
    for (const kind of ['loop', 'jump'] as const) for (const way of [1, -1]) {
      const bench = new Workbench(plainOval('Óvalo'));
      bench.turnTo('pieces', 0);
      bench.add(kind, bench.compiled.route.total / 2);
      let ridden = 0;
      for (let i = 0; i < 400 && ridden < bench.compiled.route.total; i++) {
        const before = bench.place;
        bench.walk(way, 200);
        const gone = bench.compiled.route.wrap((bench.place - before) * way);
        expect(gone, `${kind}, paso ${i}`).toBeGreaterThan(40);
        expect(bench.compiled.omitted).toHaveLength(0);
        ridden += gone;
      }
      expect(ridden).toBeGreaterThan(bench.compiled.route.total * 0.95);
    }
  }, 20000);

  it('la energía se puede quitar del todo', () => {
    const bench = new Workbench(sketchFor(generated(3)));
    bench.layPits(0, 'normal');
    expect([bench.zones, bench.sketch.items.some(({ kind }) => kind === 'energy')]).toEqual([0, false]);
    bench.layPits(2, 'normal');
    expect(bench.zones).toBeGreaterThan(0);
  });

  it('avisa donde está el fallo: curva imposible, cuesta y looping sin sitio', () => {
    const bench = new Workbench(plainOval('Óvalo'));
    expect(lookOver(bench.track)).toHaveLength(0);
    bench.edit('', ({ corners }) => { corners[0].radius = 100; });
    expect(bench.sketch.corners[0].radius).toBe(LIMITS.radius[0]);
    bench.edit('', ({ corners }) => { corners[0].z = 3000; corners[3].z = 3000; });
    bench.update(Infinity);
    expect(bench.warnings.some(({ text }) => /too tight/.test(text))).toBe(true);
    while (bench.undo());
    bench.edit('', (sketch) => { sketch.heights = [{ corner: 1, along: 0.1, y: 0 }, { corner: 1, along: 0.2, y: 4000 }]; });
    bench.update(Infinity);
    const steep = bench.warnings.filter(({ text }) => /steep/.test(text));
    expect(steep).toHaveLength(1);
    expect(Math.abs(bench.markAt(steep[0].s).d - bench.compiled.route.distanceOf({ corner: 1, along: 0.15 }))).toBeLessThan(600);
    while (bench.undo());
    bench.edit('', (sketch) => { sketch.pieces.push({ kind: 'loop', corner: 0, along: 0.5, radius: 2400, shift: 1000 }, { kind: 'loop', corner: 0, along: 0.5, radius: 1000, shift: 1000 }); });
    bench.update(Infinity);
    expect(bench.warnings.some(({ text }) => /no room for this loop/.test(text))).toBe(true);
  });
});

describe('archivos de pista', () => {
  it('se leen como se escribieron, y el texto no cambia', () => {
    const text = writeSketch(sketchFor(generated(2))), again = readSketch(text);
    expect(again).not.toBeNull();
    expect(writeSketch(again as Sketch)).toBe(text);
  });

  it('de un archivo de fuera solo entra lo que se conoce, y dentro de sus límites', () => {
    const good = JSON.parse(writeSketch(plainOval('Óvalo'))) as Record<string, unknown>, read = (change: Record<string, unknown>): Sketch | null => readSketch(JSON.stringify({ ...good, ...change }));
    for (const bad of ['', 'hola', '[]', 'null', '{}', '{"format":"race-course","version":1}']) expect(readSketch(bad)).toBeNull();
    expect(read({ version: 2 })).toBeNull();
    expect(read({ corners: [] })).toBeNull();
    expect(read({ place: '__proto__' })).toBeNull();
    expect(read({ bank: null })).toBeNull();
    expect(read({ pieces: [{ kind: 'volcano', corner: 0, along: 0 }] })).toBeNull();
    expect(read({ items: Array.from({ length: 5000 }, () => ({})) })).toBeNull();
    const odd = read({ name: '<img src=x onerror=1>', bank: 50, heights: [{ corner: 900, along: -4, y: 1e12 }], extra: 'fuera' }) as Sketch;
    expect(odd.name).not.toMatch(/[<>=]/);
    expect(odd.bank).toBe(LIMITS.bank[1]);
    expect(odd.heights[0]).toEqual({ corner: 3, along: 0, y: LIMITS.y[1] });
    expect('extra' in odd).toBe(false);
  });
});

describe('pistas propias', () => {
  beforeEach(() => {
    for (const { id } of ownCourses()) dropOwn(id);
  });

  it('se guardan, se copian con otro nombre y se piden por su número', () => {
    const id = addOwn(plainOval('Mi pista'), 800) as string, copy = duplicateOwn(findOwn(id)!) as string;
    expect(ownCourses().map(({ sketch }) => sketch.name).sort()).toEqual(['Mi pista', 'Mi pista 2']);
    expect(findCourse(nameOwn(id)).name).toBe('Mi pista');
    expect(findCourse(ownSpec(findOwn(id)!).id)).toBe(ownSpec(findOwn(id)!));
    expect(localStorage.getItem(`pista-propia.${copy}`)).toContain('Mi pista 2');
    dropOwn(copy);
    expect(findOwn(copy)).toBeNull();
    expect(localStorage.getItem(`pista-propia.${copy}`)).toBeNull();
  });

  it('las marcas son del trazado: cambiar el nombre las deja, cambiar la pista las borra', () => {
    const sketch = plainOval('Mi pista'), id = addOwn(sketch, 800) as string, first = ownSpec(findOwn(id)!);
    marksOf(first, OWN_RULES).lap.offer(3000);
    keepOwn(id, { ...sketch, name: 'Otro nombre' }, 800);
    const renamed = ownSpec(findOwn(id)!);
    sweepMarks(id, renamed);
    expect(renamed.id).not.toBe(first.id);
    expect(marksOf(renamed, OWN_RULES).lap.steps).toBe(3000);
    keepOwn(id, { ...sketch, bank: 0.1 }, 800);
    const changed = ownSpec(findOwn(id)!);
    sweepMarks(id, changed);
    expect(marksOf(changed, OWN_RULES).lap.steps).toBe(0);
    expect(localStorage.getItem(first.lapKey)).toBeNull();
  });

  it('un archivo entra con las demás, con lo que han dicho los pilotos', () => {
    const opened = openOwn(writeSketch(plainOval('De un amigo')));
    expect('id' in opened && findOwn(opened.id)?.kmh).toBeGreaterThan(500);
    expect(openOwn('{}')).toEqual({ problem: 'That file is not a course' });
    while (ownCourses().length < MOST_OWN) addOwn(plainOval('Más'), null);
    expect('problem' in openOwn(writeSketch(plainOval('Una de más')))).toBe(true);
  });

  it('forman una copa con las que se pueden terminar, y lo que falta hasta seis es generado', () => {
    const random = seededRandom(9), good = addOwn(plainOval('Buena'), 800) as string;
    addOwn(plainOval('Sin probar'), null);
    const cup = drawOwnCup(random);
    expect(cup.courses).toHaveLength(6);
    expect(cup.courses[0]).toBe(nameOwn(good));
    expect(cup.courses.slice(1).every((id) => id.startsWith('x-'))).toBe(true);
    expect(findCup(cup.id, cup.courses)).toEqual(cup);
    expect(newCup('own', random).courses[0]).toBe(nameOwn(good));
    dropOwn(good);
    expect(findCup(cup.id, cup.courses)).toBeNull();
  });
});

describe('vuelta de prueba', () => {
  it('sale en marcha desde donde se pide, sin cuenta atrás', () => {
    const track = buildCircuit(compile(plainOval('Óvalo')).circuit), race = new Race(track, [computeStats(SHIPS[0], 0.5)], DIFFICULTIES[0], { rivals: 0, endless: true }), idle = { steer: 0, pitch: 0, accelerate: true, acceleratePressed: false, brake: false, boostPressed: false, strafeLeft: false, strafeRight: false, strafeLeftPressed: false, strafeRightPressed: false, spinPressed: false };
    race.reset();
    race.launch(20000, 700);
    race.step([idle]);
    expect(race.started).toBe(true);
    for (let i = 0; i < 60; i++) race.step([idle]);
    expect(race.ships[0].s).toBeGreaterThan(20000 + (550 / KMH_PER_UNIT) * 60);
    expect(race.ships[0].boostUnlocked).toBe(true);
  });
});
