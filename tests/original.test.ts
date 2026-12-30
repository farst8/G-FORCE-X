// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { COURSES, findCourse, trackOf } from '../src/game/courses';
import { Championship } from '../src/game/championship';
import type { CupKind } from '../src/game/cups';
import { cupKinds, describeCup, findCup, newCup, previewCup } from '../src/game/cups';
import { marksOf } from '../src/game/marks';
import { Vec3 } from '../src/math/vec3';
import { RULES } from '../src/physics/rules';
import { shipAt } from '../src/shipyard/fleet';
import { chaseIn, chaseOf, staffFact } from '../src/game/chase';
import { Ghost, createGhostPose } from '../src/game/ghost';
import { hasStaff, staffGhost, staffRun } from '../src/game/staffGhosts';
import { readRun } from '../src/original/ghosts';
import { CUP_NAMES, PER_CUP, findOriginals, forgetOriginals, importCartridge, importFrom, originalCourses, originalIndexOf, originalsMark } from '../src/game/originalCourses';
import { inForce } from '../src/game/originalOptions';
import { SCENERIES, loadSettings, saveSettings } from '../src/game/settings';
import { neutralInput } from '../src/input/driveInput';
import type { Action, Controller } from '../src/input/inputManager';
import { GripTrial } from '../src/game/gripTrial';
import { GeneratorLog } from '../src/game/generatorLog';
import { CourseSelect } from '../src/hud/courseSelect';
import { OnlineScreen } from '../src/hud/onlineScreen';
import { OriginalScreen } from '../src/hud/originalScreen';
import type { ScreenActions } from '../src/hud/screens';
import { Screens } from '../src/hud/screens';
import type { Online } from '../src/game/online';
import { COURSE_BYTES, COURSE_COUNT, GHOST_BYTES, readCartridge } from '../src/original/cartridge';
import { SKIES, VENUES, checksum, readLayout, readLayouts } from '../src/original/courseData';
import { buildOriginal, dressingOf } from '../src/original/layout';
import { CLASSIC_SKIES, CLASSIC_VENUES, classicTheme, pavementOf } from '../src/rendering/classic/look';
import { Pack, homeOf, packFile } from '../src/pack/pack';
import * as C from '../src/physics/constants';
import { seededRandom } from '../src/math/random';
import { BALANCED, computeStats } from '../src/physics/machine';
import { Vehicle } from '../src/physics/vehicle';
import { DIFFICULTIES } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { Autopilot } from '../src/track/autopilot';
import { createFrame, isClosedSection, isDive, isSteep } from '../src/track/track';

/** Todo lo de aquí es inventado: ni un dato sale de un cartucho de verdad. */
const SHAPE = { road: 0, walled: 1, pipe: 2, cylinder: 3, halfPipe: 4, tunnel: 5, air: 6, open: 7 } as const;
interface Post { shape?: keyof typeof SHAPE; half?: number; y?: number; bank?: number; pit?: number; dash?: number; dirt?: number; ice?: number; jump?: number; mines?: number; finish?: number; gate?: number; building?: number; sign?: number }

const POSTS = 20, RADII = [15000, 11000] as const;
/** Un óvalo de veinte puntos con lo que se pida en cada uno. Los dos últimos son la parrilla: la meta queda en el primero. */
function block(posts: Readonly<Record<number, Post>> = {}, sky = 0): Uint8Array {
  const bytes = new Uint8Array(COURSE_BYTES), view = new DataView(bytes.buffer);
  view.setInt8(1, POSTS);
  view.setInt8(2, 7);
  view.setInt8(3, sky);
  for (let i = 0; i < POSTS; i++) {
    const post = posts[i] ?? {}, p = 0x20 + i * 20, turn = (i / POSTS) * Math.PI * 2, half = post.half ?? 250;
    [Math.cos(turn) * RADII[0], post.y ?? 0, Math.sin(turn) * RADII[1]].forEach((v, k) => view.setFloat32(p + k * 4, v));
    view.setInt16(p + 12, half);
    view.setInt16(p + 14, half);
    view.setInt32(p + 16, (SHAPE[post.shape ?? 'road'] << 6) | (post.finish ?? (i >= POSTS - 2 ? 0 : 1)));
    view.setInt16(0x520 + i * 2, post.bank ?? 0);
    ([[0x5a0, post.pit], [0x5e0, post.dash], [0x620, post.dirt], [0x660, post.ice], [0x6a0, post.jump], [0x6e0, post.mines], [0x720, post.gate], [0x760, post.building], [0x7a0, post.sign]] as const).forEach(([at, value]) => view.setInt8(at + i, value ?? -1));
  }
  view.setUint32(4, checksum(view, POSTS));
  return bytes;
}

const layoutOf = (posts?: Readonly<Record<number, Post>>): NonNullable<ReturnType<typeof readLayout>> => readLayout(block(posts))!;
const trackWith = (posts?: Readonly<Record<number, Post>>): ReturnType<typeof buildOriginal> => buildOriginal(layoutOf(posts));

const AT = 0x2ad1e0;
/** Un cartucho de mentira con veinticuatro pistas inventadas. */
function cartridge({ code = 'CFZE', courses = () => block() }: { code?: string; courses?: (i: number) => Uint8Array } = {}): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(AT + COURSE_BYTES * COURSE_COUNT);
  bytes.set([0x80, 0x37, 0x12, 0x40]);
  bytes.set([...code].map((letter) => letter.charCodeAt(0)), 0x3b);
  for (let i = 0; i < COURSE_COUNT; i++) bytes.set(courses(i), AT + i * COURSE_BYTES);
  return bytes;
}
const shuffled = (bytes: Uint8Array, order: readonly number[]): Uint8Array<ArrayBuffer> => new Uint8Array(bytes.map((_, i) => bytes[(i & ~3) + order[i & 3]]));

describe('lectura del cartucho', () => {
  it('da lo mismo con los bytes en cualquiera de los tres órdenes', async () => {
    const straight = cartridge(), expected = straight.slice(AT);
    for (const bytes of [straight, shuffled(straight, [1, 0, 3, 2]), shuffled(straight, [3, 2, 1, 0])]) {
      const reading = await readCartridge(new Blob([bytes]));
      expect('bytes' in reading && reading.bytes).toEqual(expected);
    }
  });

  it('no lee más que la cabecera, los fantasmas y las pistas', async () => {
    const file = new Blob([cartridge()]), read: number[] = [];
    await readCartridge({ size: file.size, slice: (from, to) => { read.push((to ?? 0) - (from ?? 0)); return file.slice(from, to); } });
    expect(read).toEqual([0x40, GHOST_BYTES + COURSE_BYTES * COURSE_COUNT]);
  });

  it('dice qué pasa con un archivo que no vale', async () => {
    const problem = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => { const reading = await readCartridge(new Blob([bytes])); return 'problem' in reading ? reading.problem : ''; };
    expect(await problem(new Uint8Array(500))).toMatch(/not a Nintendo 64/);
    expect(await problem(new Uint8Array(3))).toMatch(/not a Nintendo 64/);
    expect(await problem(cartridge({ code: 'NSME' }))).toMatch(/not F-Zero X/);
    expect(await problem(cartridge({ code: 'CFZX' }))).toMatch(/edition/);
    expect(await problem(cartridge().slice(0, AT + 4000))).toMatch(/incomplete/);
  });
});

describe('aspecto fiel al original', () => {
  it('lee el cielo de la pista y, de cada punto, el asfalto y lo que lleva a los lados', () => {
    const layout = readLayout(block({ 3: { finish: 4, gate: 0 }, 4: { finish: 4, building: 0 }, 6: { shape: 'tunnel', finish: 2, sign: 0 } }, 5))!;
    expect(layout.sky).toBe('orange');
    expect(layout.knots[3]).toMatchObject({ finish: 4, gate: 'square', building: null, sign: null });
    expect(layout.knots[4].building?.kind).toBe('tall');
    expect(layout.knots[6]).toMatchObject({ shape: 'tunnel', finish: 2, sign: 'screen' });
  });

  it('junta los tramos iguales sin dejar ninguno sin asfalto, y pone los carteles a los dos lados', () => {
    const layout = layoutOf({ 3: { finish: 4 }, 4: { finish: 4 }, 6: { sign: 0 }, 9: { gate: 2 } }), track = buildOriginal(layout), { stretches, ornaments } = dressingOf(layout);
    expect(stretches[0].start).toBe(0);
    expect(stretches.reduce((sum, { length }) => sum + length, 0)).toBeCloseTo(track.length, -2);
    expect(stretches.filter(({ finish }) => finish === 4)).toHaveLength(1);
    expect(ornaments.filter(({ kind }) => kind === 'screen').map(({ side }) => side).sort()).toEqual([-1, 1]);
    expect(ornaments.filter(({ kind }) => kind === 'hexagon').map(({ side }) => side)).toEqual([0]);
  });

  it('cada sitio tiene su asfalto para cualquier número que traiga el cartucho, y cada cielo sus colores', () => {
    for (const venue of VENUES) {
      for (const shape of ['road', 'walled', 'open', 'air'] as const) for (let finish = 0; finish < 64; finish++) expect(pavementOf(venue, shape, finish).tones).toHaveLength(4);
      expect(CLASSIC_VENUES[venue].roads).toHaveLength(5);
    }
    for (const sky of SKIES) {
      expect(CLASSIC_SKIES[sky].ramp).toHaveLength(8);
      expect(classicTheme({ layout: { ...layoutOf(), sky }, number: 0 }).smog).toBeNull();
    }
  });

  it('viene elegido de fábrica, se recuerda el cambio y solo lo llevan las pistas del cartucho', async () => {
    const settings = loadSettings(3);
    expect(SCENERIES[settings.scenery]).toBe('Faithful');
    settings.scenery = 1;
    saveSettings(settings);
    expect(loadSettings(3).scenery).toBe(1);
    await importCartridge(new Blob([cartridge()]));
    expect(originalCourses().every(({ look }, i) => look?.number === i)).toBe(true);
    expect(findCourse('metro').look).toBeUndefined();
  });
});

describe('datos de una pista', () => {
  it('empieza por la meta: donde acaba la parrilla', () => {
    const { knots, venue } = layoutOf({ 0: { half: 333 } });
    expect(venue).toBe('canyon');
    expect(knots).toHaveLength(POSTS);
    expect(knots[0].left).toBe(333);
    expect(knots.map(({ start }) => start).lastIndexOf(true)).toBe(POSTS - 1);
  });

  it('no acepta datos tocados ni estropeados', () => {
    expect(readLayout(block())).not.toBeNull();
    const touched = block();
    touched[0x20 + 13]++;
    expect(readLayout(touched)).toBeNull();
    expect(readLayout(new Uint8Array(COURSE_BYTES))).toBeNull();
    // Con la suma bien hecha, pero con algo que no existe.
    expect(readLayout(block({ 3: { pit: 9 } }))).toBeNull();
    expect(readLayout(block({ 3: { half: 0 } }))).toBeNull();
    const all = new Uint8Array(COURSE_BYTES * COURSE_COUNT);
    for (let i = 0; i < COURSE_COUNT; i++) all.set(i === 9 ? touched : block(), i * COURSE_BYTES);
    expect(readLayouts(all)).toBeNull();
    expect(readLayouts(all.slice(1))).toBeNull();
  });
});

describe('trazado', () => {
  const lengthOfAll = trackWith().length;

  it('pasa por todos los puntos, cierra y va a lo ancho que dicen', () => {
    const track = trackWith({ 6: { half: 420 } }), f = createFrame();
    for (let i = 0; i < POSTS; i++) {
      const turn = (i / POSTS) * Math.PI * 2;
      let nearest = Infinity, half = 0;
      for (let s = 0; s < track.length; s += 20) {
        const { pos, halfWidth } = track.sample(s, f), away = Math.hypot(pos.x - Math.cos(turn) * RADII[0], pos.y, pos.z - Math.sin(turn) * RADII[1]);
        if (away < nearest) { nearest = away; half = halfWidth; }
      }
      expect(nearest).toBeLessThan(25);
      expect(half).toBeCloseTo(i === 6 ? 420 : 250, -1);
    }
    let step = 0;
    const before = createFrame();
    for (let s = 0; s <= track.length; s += 50) {
      track.sample(s, f);
      track.sample(s - 50, before);
      step = Math.max(step, Math.hypot(f.pos.x - before.pos.x, f.pos.y - before.pos.y, f.pos.z - before.pos.z));
    }
    expect(step).toBeLessThan(52);
  });

  it('el peralte positivo tumba hacia la derecha', () => {
    const track = trackWith({ 4: { bank: 30 }, 5: { bank: 30 } }), { basis } = track.sample((4.5 / POSTS) * lengthOfAll, createFrame());
    expect(Math.asin(basis.left.y) * (180 / Math.PI)).toBeCloseTo(30, -1);
  });

  it('pone cada cosa donde va', () => {
    const track = trackWith({ 2: { pit: 1 }, 3: { pit: 0 }, 5: { dash: 1 }, 6: { ice: 3 }, 7: { dirt: 2 }, 8: { jump: 0 }, 9: { mines: 0 }, 11: { shape: 'tunnel' }, 12: { shape: 'open' }, 13: { shape: 'walled' } }), { zones } = track;
    expect(zones.pits.map(({ lateral }) => Math.sign(lateral))).toEqual([1, 1, -1]);
    // De cien unidades del centro al borde.
    expect(zones.pits[0].lateral - zones.pits[0].halfWidth).toBeCloseTo(100);
    expect(zones.pits[0].lateral + zones.pits[0].halfWidth).toBeCloseTo(250);
    expect(zones.boostPads).toHaveLength(1);
    expect(zones.boostPads[0]).toMatchObject({ lateral: 150, halfWidth: 50, length: 150 });
    expect(zones.grounds.map(({ kind, lateral }) => [kind, Math.sign(lateral)])).toEqual([['ice', 0], ['mud', -1]]);
    expect(zones.leaps).toHaveLength(1);
    expect(zones.leaps[0]).toMatchObject({ halfWidth: 250, landing: null });
    expect(zones.mines).toHaveLength(6);
    expect(zones.tunnels).toHaveLength(1);
    expect(track.isOpen(zones.open[0].start + 10)).toBe(true);
    expect(track.wallTop(zones.rails.find(({ top }) => top > 100)!.start + 10)).toBe(145);
    expect(track.wallTop(zones.open[0].start + 10)).toBe(Infinity);
  });

  it('los turbos crecen con la calzada, menos en las secciones curvas', () => {
    const sizes = (post: Post): Array<[number, number]> => trackWith({ 5: { dash: 0, ...post } }).zones.boostPads.map(({ halfWidth, length }) => [Math.round(halfWidth), Math.round(length)]);
    expect(sizes({ half: 130 })).toEqual([[50, 150]]);
    expect(sizes({ half: 520 })).toEqual([[100, 300]]);
    expect(sizes({ half: 900 })).toEqual([[173, 519]]);
    expect(sizes({ half: 900, shape: 'halfPipe' })).toEqual([[50, 150]]);
  });

  it('las franjas siguen el borde cuando la calzada se ensancha', () => {
    const { zones } = trackWith({ 3: { pit: 1, half: 200 }, 4: { half: 500 } }), [{ start, length }] = zones.pits, track = trackWith({ 3: { pit: 1, half: 200 }, 4: { half: 500 } });
    expect(track.isInside(zones.pits, start + 20, 150)).toBe(true);
    expect(track.isInside(zones.pits, start + 20, 450)).toBe(false);
    expect(track.isInside(zones.pits, start + length - 20, 450)).toBe(true);
  });

  it('el tubo y el cilindro se cierran del todo y a cada extremo vuelven a ser carretera', () => {
    for (const [shape, sign] of [['pipe', 1], ['cylinder', -1]] as const) {
      const track = trackWith({ 4: { shape }, 5: { shape } }), f = createFrame(), [{ start: from, length }] = trackWith({ 4: { shape: 'air' } }).zones.gaps, middle = track.sample(from + length, f).bend;
      expect(isClosedSection(middle)).toBe(true);
      expect(Math.sign(middle)).toBe(sign);
      expect(Math.abs(track.sample(from - 200, f).bend)).toBeLessThan(0.01);
    }
  });
});

describe('correr por ellas', () => {
  const stats = computeStats(BALANCED, 0.5), { start: GAP, length: GAP_LENGTH } = trackWith({ 5: { shape: 'air' } }).zones.gaps[0];
  const drive = (track: ReturnType<typeof trackWith>, s: number, kmh: number, steps: number, input = neutralInput()): { v: Vehicle; seen: Set<string> } => {
    const v = new Vehicle(track, stats), seen = new Set<string>();
    v.reset(s);
    v.vel.copy(v.basis.forward).scale(kmh / C.KMH_PER_UNIT);
    for (let i = 0; i < steps; i++) {
      v.step(input);
      seen.add(v.status);
      if (v.mineHit) seen.add('mine');
      if (v.aloft) seen.add('aloft');
    }
    return { v, seen };
  };

  it('en un hueco no hay suelo: despacio, al vacío', () => {
    const { seen } = drive(trackWith({ 5: { shape: 'air' } }), GAP - 200, 200, 400);
    expect(seen.has('falling')).toBe(true);
  });

  it('el piloto automático lo cruza volando y cae al otro lado', () => {
    const track = trackWith({ 5: { shape: 'air' }, 6: { y: -500 }, 7: { y: -500 }, 8: { y: -500 } }), v = new Vehicle(track, stats), pilot = new Autopilot(track), [{ start, length }] = track.zones.gaps;
    v.reset(start - 5000);
    v.vel.copy(v.basis.forward).scale(1000 / C.KMH_PER_UNIT);
    let flew = false;
    for (let i = 0; i < 600 && track.wrap(v.s - start) > 100 + length || i < 60; i++) {
      v.step(pilot.drive(v));
      flew ||= v.aloft;
      if (track.wrap(v.s - start) < length + 3000 && track.wrap(v.s - start) > length + 2500) break;
    }
    expect(flew).toBe(true);
    expect(v.status).toBe('racing');
    expect(GAP_LENGTH).toBeGreaterThan(1000);
  });

  it('una mina lanza la nave hacia arriba y le quita energía', () => {
    const track = trackWith({ 5: { mines: 0 } }), mine = track.zones.mines.find(({ lateral }) => lateral === 0)!, { v, seen } = drive(track, mine.s - 900, 700, 90);
    expect(seen.has('mine')).toBe(true);
    expect(v.energy).toBeLessThan(stats.maxEnergy);
  });

  it('una carrera entera de treinta naves se acaba, con huecos, minas y tramos sin muros', () => {
    const track = trackWith({ 3: { mines: 1 }, 5: { shape: 'open' }, 9: { shape: 'air' }, 10: { y: -1500 }, 11: { y: -1500 }, 12: { y: -1000 }, 13: { y: -500 }, 14: { shape: 'pipe' }, 15: { shape: 'pipe' }, 7: { pit: 0 } });
    const race = new Race(track, [stats], DIFFICULTIES[1], { rivals: 29, laps: 1, random: seededRandom(5) }), pilot = new Autopilot(track);
    for (let i = 0; i < 60 * 150 && race.racers.some(({ finishSteps, vehicle }) => finishSteps === 0 && vehicle.present); i++) race.step([pilot.drive(race.ships[0])]);
    expect(race.racers.filter(({ finishSteps }) => finishSteps > 0).length).toBeGreaterThan(24);
  }, 60000);
});

describe('bajadas a plomo', () => {
  it('quien despega en lo alto sigue en carrera mientras tenga la pista debajo, y cae en ella', () => {
    const posts = Object.fromEntries([5, 6, 7, 8, 9, 10, 11, 12, 13].map((i) => [i, { y: i < 10 ? 6500 : 0, half: 900 }])), track = trackWith(posts), frame = createFrame();
    let edge = 0, dive = false;
    for (let s = 0; s < track.length; s += 50) {
      track.sample(s, frame);
      if (!edge && s > track.length * 0.35 && frame.basis.forward.y < -0.5) edge = s;
      dive ||= isSteep(frame.basis.up) && isDive(frame.basis);
    }
    expect(dive).toBe(true);
    const v = new Vehicle(track, computeStats(BALANCED, 0.5)), pilot = new Autopilot(track);
    v.reset(edge - 1200);
    v.vel.copy(v.basis.forward).scale(48);
    let top = 0;
    for (let i = 0; i < 60 * 12 && (top < 400 || v.airborne); i++) {
      v.step(pilot.drive(v));
      top = Math.max(top, v.surface.height);
      expect(v.status).toBe('racing');
    }
    expect(top).toBeGreaterThan(400);
    expect(v.airborne).toBe(false);
  });
});

describe('apartado de pistas originales', () => {
  beforeEach(() => {
    forgetOriginals();
    localStorage.clear();
  });

  it('está vacío hasta que se elige un cartucho, y entonces lo guarda', async () => {
    expect(originalCourses()).toHaveLength(0);
    expect(findCourse('o-3').id).not.toBe('o-3');
    expect(await importCartridge(new Blob([cartridge()]))).toEqual({ kept: true });
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
    expect(CUP_NAMES.length * PER_CUP).toBe(COURSE_COUNT);
    const course = findCourse('o-3');
    expect(course.id).toBe('o-3');
    expect(trackOf(course)).toBe(trackOf(course));
    expect(Object.keys(localStorage).sort()).toEqual(['pistas-elegidas', 'pistas-originales']);
    forgetOriginals();
    expect(originalCourses()).toHaveLength(0);
    expect(localStorage.getItem('pistas-originales')).toBe('');
  });

  it('las coge solas de lo que se haya sacado del cartucho, salvo que se hayan quitado a propósito', async () => {
    const bytes = cartridge(), extract = btoa(String.fromCharCode(...bytes.slice(0, 0x40)) + Array.from(bytes.slice(AT), (b) => String.fromCharCode(b)).join(''));
    const asked: string[] = [], leave = (text: unknown) => (address: string): Promise<void> => { asked.push(address); Object.assign(globalThis, { pistasOriginales: text }); return Promise.resolve(); };
    await findOriginals(() => Promise.resolve());
    for (const wrong of [undefined, 7, '', 'no es base64 %', extract.slice(0, 4000), btoa('hola')]) await findOriginals(leave(wrong));
    expect(originalCourses()).toHaveLength(0);
    await findOriginals(leave(extract));
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
    expect(globalThis).not.toHaveProperty('pistasOriginales');
    expect(new Set(asked)).toEqual(new Set(['pack/pistas-originales.js']));
    // Si la carpeta se va, se van con ella.
    expect(localStorage.length).toBe(0);
    const times = asked.length;
    await findOriginals(leave(extract));
    forgetOriginals();
    await findOriginals(leave(extract));
    expect(asked).toHaveLength(times);
    expect(originalCourses()).toHaveLength(0);
  });

  it('un archivo que no vale no estropea lo que hubiera', async () => {
    await importCartridge(new Blob([cartridge()]));
    expect(await importCartridge(new Blob([new Uint8Array(900)]))).toHaveProperty('problem');
    expect(await importCartridge(new Blob([cartridge({ courses: (i) => (i === 4 ? new Uint8Array(COURSE_BYTES) : block()) })]))).toHaveProperty('problem');
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
  });

  it('hay una copa por cada seis, para uno o para dos, y se puede dejar a medias', async () => {
    const kinds: readonly CupKind[] = ['jack', 'queen', 'king', 'joker'], random = seededRandom(1), mount = { ship: 5, livery: 0 };
    const offered = (): CupKind[] => cupKinds().filter((kind) => kinds.includes(kind));
    expect(offered()).toEqual([]);
    expect(findCup('jack', newCup('jack', random).courses)).toBeNull();
    await importCartridge(new Blob([cartridge()]));
    expect(offered()).toEqual(kinds);
    const cups = kinds.map((kind) => newCup(kind, random));
    expect(cups.map(({ name }) => name)).toEqual([...CUP_NAMES]);
    expect(cups.flatMap(({ courses }) => courses)).toEqual(originalCourses().map(({ id }) => id));
    expect(describeCup('jack')).toContain('your cartridge');
    expect(previewCup('jack')).toEqual(cups[0].courses);
    for (const players of [1, 2] as const) {
      const cup = new Championship(cups[2], players, 30, 1, Array.from({ length: players }, () => mount));
      expect(cup.course).toBe('o-13');
      cup.score(Array.from({ length: 30 }, (_, id) => ({ id, out: false })));
      const back = Championship.resume(30, () => true);
      expect([back?.cup, back?.course, back?.players, back?.round]).toEqual([cups[2], 'o-14', players, 1]);
    }
    expect(newCup('king', random)).toBe(cups[2]);
    forgetOriginals();
    expect(offered()).toEqual([]);
    // La que queda a medias espera guardada a que vuelvan sus pistas.
    expect(Championship.resume(30, () => true)).toBeNull();
    await importCartridge(new Blob([cartridge()]));
    expect(Championship.resume(30, () => true)?.cup).toEqual(cups[2]);
  });

  it('su huella es la misma con el mismo cartucho y otra con uno distinto, y no deja ver nada de él', async () => {
    const marks: string[] = [originalsMark()];
    for (const courses of [undefined, () => block({ 3: { half: 300 } }), undefined]) {
      await importCartridge(new Blob([cartridge({ courses })]));
      marks.push(originalsMark());
    }
    await importCartridge(new Blob([shuffled(cartridge(), [1, 0, 3, 2])]));
    marks.push(originalsMark());
    forgetOriginals();
    marks.push(originalsMark());
    const [none, first, other, again, swapped, forgotten] = marks;
    expect([none, forgotten]).toEqual(['', '']);
    expect([again, swapped]).toEqual([first, first]);
    expect(other).not.toBe(first);
    expect(first).toMatch(/^[a-z0-9]{1,7}$/);
  });

  it('reconoce sus nombres y no los de otras', () => {
    expect(originalIndexOf('o-1')).toBe(0);
    expect(originalIndexOf('o-24')).toBe(23);
    for (const id of ['o-0', 'o-25', 'o-x', 'ocho', 'x-TURBOXX', '']) expect(originalIndexOf(id)).toBeNull();
  });

  it('a distancia, la lista solo tiene las pistas: lo demás se elige en la sala', async () => {
    const brush: object = new Proxy({}, { get: () => () => brush, set: () => true }), quiet = (): void => undefined;
    Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush });
    await importCartridge(new Blob([cartridge()]));
    const place = document.createElement('div'), screen = new OriginalScreen(place, loadSettings(8), { race: quiet, back: quiet, help: quiet, changed: quiet, sound: quiet });
    const rows = (): string[] => [...place.querySelectorAll<HTMLElement>('.row')].filter(({ hidden }) => !hidden).map((row) => row.querySelector('.label')?.firstChild?.textContent ?? '').slice(PER_CUP);
    screen.open({ mode: 'race', players: 1 });
    expect(rows()).toEqual(['Rivals', 'Look', 'Ship models', 'Forget these courses', 'Back']);
    screen.open({ mode: 'race', players: 1, online: true });
    expect(rows()).toEqual(['Back']);
  });

  it('al elegir pista, su entrada solo sale con ellas cargadas, y no mueve de sitio lo señalado', async () => {
    const brush: object = new Proxy({}, { get: () => () => brush, set: () => true }), quiet = (): void => undefined, place = document.createElement('div');
    Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush });
    const pressed = { now: '', wasPressed(action: string) { return this.now === action; } };
    const screen = new CourseSelect(place, COURSES[0], new GeneratorLog(), loadSettings(8), { race: quiet, back: quiet, help: quiet, changed: quiet, sound: quiet, originals: quiet, generate: quiet, own: quiet });
    const doors = (): string[] => [...place.querySelectorAll('.doors .entry > span')].map((one) => one.textContent!), title = (): string => place.querySelector('.sheet h1')!.textContent!;
    screen.open({ mode: 'race', players: 1 });
    expect(doors()).toEqual(['Course Generator', 'My Courses']);
    pressed.now = 'menuUp';
    screen.step(pressed as never);
    expect(title()).toContain('My Courses');
    await importCartridge(new Blob([cartridge()]));
    screen.open({ mode: 'race', players: 1 });
    expect(doors()).toEqual(['Original Courses', 'Course Generator', 'My Courses']);
    expect(title()).toContain('My Courses');
    forgetOriginals();
    screen.open({ mode: 'race', players: 1 });
    expect(doors()).toHaveLength(2);
  });

  it('el cartucho suelto se carga desde Load pack', async () => {
    const name = homeOf('mi copia.z64', []), files = [packFile(name, new File([cartridge()], 'mi copia.z64'))];
    expect(await new Pack(false).take(files, importFrom, () => undefined)).toBe(true);
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
  });

  it('en Options, lo del original solo sale con sus pistas cargadas, y se acuerda de lo elegido', async () => {
    const quiet = (): void => undefined, settings = loadSettings(8), actions = {
      grip: { trial: () => new GripTrial(), play: quiet }, fullscreen: { offered: () => false, installable: () => false }, pack: { contents: () => '', news: () => '', choose: quiet, forget: quiet, folderOff: () => false, useFolder: quiet }, data: { save: quiet, choose: quiet, start: quiet, news: () => '', saved: () => '' },
      changed: quiet, sound: quiet,
    } as unknown as ScreenActions, place = document.createElement('div'), screens = new Screens(place, settings, actions);
    const row = (name: string): HTMLElement => [...place.querySelectorAll<HTMLElement>('.options .row')].find((one) => one.textContent!.startsWith(name))!;
    const theirs = ['Physics', 'Original courses look', 'Ship models'], seen = (): string[] => theirs.filter((name) => !row(name).hidden);
    screens.show('options');
    expect(seen()).toEqual([]);
    await importCartridge(new Blob([cartridge()]));
    screens.show('options');
    expect(seen()).toEqual(theirs);
    for (const name of theirs) row(name).querySelectorAll<HTMLElement>('button')[1].click();
    expect([settings.physics, settings.scenery, settings.models]).toEqual([1, 1, 1]);
    saveSettings(settings);
    forgetOriginals();
    screens.show('options');
    expect(seen()).toEqual([]);
    expect(inForce(settings)).toMatchObject({ physics: 0, models: 0, effects: 0 });
    // Lo elegido no se pierde: vuelve con las pistas.
    await importCartridge(new Blob([cartridge()]));
    expect(inForce(loadSettings(8))).toMatchObject({ physics: 1, scenery: 1, models: 1 });
  });

  it('a distancia, las físicas originales las ofrece quien tiene las pistas, y a quien no las tiene se le dice que se corre con ellas', async () => {
    const quiet = (): void => undefined, brush: object = new Proxy({}, { get: () => () => brush, set: () => true });
    Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush });
    const room = { host: true, ready: false, crowded: true, members: [], hostName: 'Ana', notice: '', terms: { course: 'metro', difficulty: 1, physics: 0, rivals: true, scenery: 0 } };
    const online = { room, code: 'ABCDEF', step: 'room', notice: '', name: '', address: '', letter: '', crowds: true } as unknown as Online;
    const place = document.createElement('div'), screen = new OnlineScreen(place, online, { names: [], of: quiet } as never, { portrait: () => null } as never, quiet, new Proxy({}, { get: () => quiet }) as never);
    const row = (): boolean => [...place.querySelectorAll<HTMLElement>('.row')].some((one) => !one.hidden && one.textContent!.startsWith('Physics'));
    const told = (): string | undefined => [...place.querySelectorAll('.terms dt')].find((one) => one.textContent === 'Physics')?.nextElementSibling?.textContent ?? undefined;
    const now = (): unknown[] => { screen.refresh(); return [row(), told()]; };
    screen.open();
    expect(now()).toEqual([false, undefined]);
    Object.assign(room, { host: false, terms: { ...room.terms, physics: 1 } });
    expect(now()).toEqual([false, 'Original']);
    await importCartridge(new Blob([cartridge()]));
    room.host = true;
    expect(now()).toEqual([true, 'Original']);
  });

  it('se recorre con el mando: copas, pistas y a correr', async () => {
    const brush: object = new Proxy({}, { get: () => () => brush, set: () => true });
    Object.assign(HTMLCanvasElement.prototype, { getContext: () => brush });
    const raced: string[] = [], hand = { pressed: '', wasPressed(action: Action) { return this.pressed === action; }, isDown: () => false }, quiet = (): void => undefined;
    const screen = new OriginalScreen(document.body, loadSettings(8), { race: ({ id }) => raced.push(id), back: quiet, help: quiet, changed: quiet, sound: quiet });
    const press = (...actions: string[]): void => { for (const action of actions) { hand.pressed = action; screen.step(hand as unknown as Controller); screen.draw(1); } };
    screen.open({ mode: 'race', players: 1 });
    expect(document.body.textContent).toContain('Choose the file');
    await importCartridge(new Blob([cartridge()]));
    screen.open({ mode: 'race', players: 1 });
    press('accept', 'menuDown', 'accept', 'menuRight', 'accept', 'menuLeft', 'menuLeft', 'accept');
    expect(raced).toEqual(['o-1', 'o-2', 'o-8', 'o-20']);
    // De la última pista se baja a los rivales, a olvidarlas y a volver; con B se sale de la pregunta sin borrar nada.
    press('menuDown', 'menuDown', 'menuDown', 'menuDown', 'menuDown', 'menuRight', 'menuDown', 'menuDown', 'menuDown', 'accept');
    expect(document.querySelector('.original')?.classList.contains('listing')).toBe(false);
    press('cancel');
    expect(document.querySelector('.original')?.classList.contains('listing')).toBe(true);
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
    screen.open({ mode: 'race', players: 1 }, 'o-14');
    press('accept');
    expect(raced.at(-1)).toBe('o-14');
    // Quien solo venía a elegir el archivo, para una copa, vuelve a lo suyo en cuanto lo elige.
    forgetOriginals();
    const done = new Promise<void>((resolve) => screen.open({ mode: 'race', players: 1 }, null, resolve)), drop = new Event('drop');
    Object.assign(drop, { dataTransfer: { files: [new File([cartridge()], 'copia.z64')] } });
    document.querySelector('.original')?.dispatchEvent(drop);
    await done;
    expect(originalCourses()).toHaveLength(COURSE_COUNT);
  });
});

/** Una grabación como las del cartucho: la ficha y lo que se movió cada dos pasos. */
function recording(time: number, laps: readonly number[], pilot: number, moves: readonly number[]): Uint8Array {
  const data = moves.flatMap((d) => (Math.abs(d) < 0x80 ? [d & 255] : [0x80, (d >> 8) & 255, d & 255])), bytes = new Uint8Array(Math.ceil((0x60 + data.length) / 16) * 16), view = new DataView(bytes.buffer);
  view.setUint16(0x2, 2);
  view.setInt32(0xc, time);
  view.setUint8(0x20, pilot);
  laps.forEach((lap, i) => view.setInt32(0x44 + i * 4, lap));
  view.setInt32(0x50, data.length);
  view.setUint32(0x54, data.length);
  bytes.set(data, 0x60);
  return bytes;
}
const LEAD = 216, toMs = (steps: number): number => (steps * 1000) / 60;
/** Alguien que no se mueve en `steps` pasos. */
const parked = (steps: number): Uint8Array => recording(toMs(steps), [toMs(steps), 0, 0], 5, Array.from({ length: ((steps + LEAD) / 2) * 3 }, () => 0));

/** Una carrera del piloto automático en la pista de prueba, y su grabación. */
function lapsOfPilot() {
  const track = trackWith(), race = new Race(track, [computeStats(BALANCED, 0.5)], DIFFICULTIES[1], { rivals: 0 }), [ship] = race.ships, [racer] = race.racers, pilot = new Autopilot(track);
  const start = track.sample(track.length - 146, createFrame()).pos, spots = [new Vec3(Math.round(start.x), Math.round(start.y), Math.round(start.z))], path: Array<{ pos: Vec3; distance: number }> = [];
  while (spots.length < LEAD / 2) spots.push(spots[0]);
  while (racer.finishSteps === 0) {
    if (race.started) {
      path[race.clock] = { pos: new Vec3().copy(ship.pos), distance: racer.distance };
      if (race.clock % 2 === 0) spots.push(new Vec3(Math.round(ship.pos.x), Math.round(ship.pos.y), Math.round(ship.pos.z)));
    }
    race.step([pilot.drive(ship)]);
  }
  const moves = spots.slice(1).flatMap((p, i) => [p.x - spots[i].x, p.y - spots[i].y, p.z - spots[i].z]);
  return { track, path, racer, bytes: recording(toMs(racer.finishSteps), racer.lapSteps.map(toMs), 9, moves) };
}

/** Un cartucho con fantasmas: el primero, el que se diga, y los demás, parados. */
function haunted(first: Uint8Array = parked(600)): Uint8Array<ArrayBuffer> {
  const bytes = cartridge();
  let at = AT - GHOST_BYTES;
  for (let i = 0; i < COURSE_COUNT; i++) {
    const run = i === 0 ? first : parked(600 + i * 2);
    bytes.set(run, at);
    at += run.length;
  }
  return bytes;
}

describe('fantasmas de los desarrolladores', () => {
  beforeEach(() => {
    forgetOriginals();
    localStorage.clear();
  });

  it('corren por nuestra pista como corrieron, con sus tiempos y su nave', () => {
    const { track, path, racer, bytes } = lapsOfPilot(), { run, next } = readRun(bytes, 0)!, ghost = staffGhost(run, track), pose = createGhostPose(), delta = new Vec3();
    expect(next).toBe(bytes.length);
    expect(Math.abs(run.steps - racer.finishSteps)).toBeLessThan(0.1);
    expect(shipAt(ghost.look.ship).name).toBe('Gemini');
    // La de prueba sale a un lado de la parrilla, y la grabación empieza en el centro.
    for (let clock = 14; clock < path.length - 2; clock += 7) {
      // En altura se le sube lo que las nuestras flotan de más, y aquí la grabada ya era nuestra.
      expect(delta.subVectors(ghost.at(clock, pose).pos, path[clock].pos).length()).toBeLessThan(14);
      expect(pose.basis.forward.dot(track.sample(path[clock].distance, createFrame()).basis.forward)).toBeGreaterThan(0.9);
      if (clock > 200) expect(Math.abs(ghost.timeAt(path[clock].distance) - clock)).toBeLessThan(1.5);
    }
    expect(Math.abs(ghost.gapAfter(racer.lapSteps))).toBeLessThan(0.1);
  });

  it('se guardan con las pistas, se van con ellas, y sin ellos las pistas valen igual', async () => {
    const saved = (): boolean => localStorage.getItem('fantasmas-originales') !== null;
    await importCartridge(new Blob([haunted()]));
    expect([hasStaff(), saved(), staffRun(3)?.steps]).toEqual([true, true, 606]);
    forgetOriginals();
    expect([hasStaff(), saved(), staffRun(3)]).toEqual([false, false, null]);
    await importCartridge(new Blob([haunted()]));
    const broken = haunted();
    broken[AT - GHOST_BYTES + 0x20] = 99;
    await importCartridge(new Blob([broken]));
    expect([originalCourses().length, hasStaff(), saved()]).toEqual([COURSE_COUNT, false, false]);
  });

  it('no se aceptan si la grabación no cuadra con su ficha', () => {
    const good = parked(600);
    expect(readRun(good, 0)).not.toBeNull();
    for (const [at, value] of [[0x3, 1], [0x20, 30], [0xe, 0], [0x54, 200], [0x46, 0]] as const) {
      const bad = good.slice();
      bad[at] = value;
      expect(readRun(bad, 0), `byte ${at}`).toBeNull();
    }
    expect(readRun(good.slice(0, 0x70), 0)).toBeNull();
  });

  it('se elige contra quién correr, y se ve el tiempo a batir', async () => {
    const settings = loadSettings(3), labels = (): string | undefined => { const chase = chaseOf(findCourse('o-1'), settings); return chase?.labels[chase.at]; };
    await importCartridge(new Blob([cartridge()]));
    const course = findCourse('o-1');
    expect([chaseOf(course, settings), staffFact(course, 0)]).toEqual([null, null]);
    await importCartridge(new Blob([haunted()]));
    expect(chaseIn(course, settings)).toEqual({ own: true, staff: true });
    expect(labels()).toBe('Staff 0:10.00');
    chaseOf(course, settings)!.turn(1);
    expect([labels(), chaseIn(course, settings).staff]).toEqual(['Off', false]);
    chaseOf(course, settings)!.turn(1);
    expect([staffFact(course, 0), staffFact(course, 600), staffFact(course, 599)]).toEqual([['Staff ghost', '0:10.00'], ['Staff ghost', '0:10.00'], ['Staff ghost', '0:10.00, beaten']]);
    marksOf(course, RULES[0]).ghosts.best = new Ghost(700, [700], { ship: 9, livery: 0 }, new Uint8Array(58));
    const seen = Array.from({ length: 4 }, () => { const { own, staff } = chaseIn(course, settings), label = labels(); chaseOf(course, settings)!.turn(1); return [label, own, staff]; });
    expect(seen).toEqual([['Yours and staff', true, true], ['Yours 0:11.67', true, false], ['Staff 0:10.00', false, true], ['Off', false, false]]);
    // En las nuestras, lo de siempre.
    expect(chaseIn(findCourse('metro'), { ghost: 0, chase: 3 })).toEqual({ own: true, staff: false });
  });

  it('quien corría sin fantasma sigue sin ninguno', () => {
    localStorage.setItem('eleccion', '{"ghost":1}');
    expect(loadSettings(3).chase).toBe(3);
    localStorage.setItem('eleccion', '{"ghost":1,"chase":2}');
    expect(loadSettings(3).chase).toBe(2);
  });
});
