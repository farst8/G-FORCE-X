import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { COURSES, SHELVED, trackOf } from '../src/game/courses';
import { CUPS } from '../src/game/cups';
import { Vec3 } from '../src/math/vec3';
import { computeStats } from '../src/physics/machine';
import { ORIGINAL_RULES, OWN_RULES } from '../src/physics/rules';
import { Vehicle } from '../src/physics/vehicle';
import { DIFFICULTIES } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { SHIPS } from '../src/race/roster';
import { MONUMENTS } from '../src/rendering/monuments';
import { CAGE_REACH } from '../src/rendering/monuments/suns';
import { Autopilot } from '../src/track/autopilot';
import { CornerLimits } from '../src/track/cornerLimits';
import { HYPERION_HEARTS, HYPERION_HOLES, HYPERION_MARKS, TWIN, hyperionPart } from '../src/track/hyperionCircuit';
import { glide } from '../src/track/leapPilot';
import { SKYFALL_MARKS, SKYFALL_PIPE, skyfallPart } from '../src/track/skyfallCircuit';
import type { Track, TrackFrame, TrackZone } from '../src/track/track';
import { Track as Road, createFrame } from '../src/track/track';
import { VORTEX_BARREL, VORTEX_MARKS, VORTEX_TUBE, vortexPart } from '../src/track/vortexCircuit';
import { intruders, roadSpace } from './roadSpace';

// Aquí no hay lienzos: los dibujos de las superficies dan igual, lo que se mira es dónde queda cada cosa.
vi.mock('../src/rendering/canvas', async (original) => ({ ...(await original<object>()), draw: () => new THREE.Texture() }));

const IDS = ['vortice', 'caida', 'gemela'] as const;
type Id = (typeof IDS)[number];
type Input = ReturnType<Autopilot['drive']>;
const PART = { vortice: vortexPart, caida: skyfallPart, gemela: hyperionPart } as const;
const RADIANS = Math.PI / 180;
/** Hyperion Twin está retirada, pero se sigue probando: es la única pista que se parte en dos. */
const courseOf = (id: Id): (typeof COURSES)[number] => [...COURSES, ...SHELVED].find((course) => course.id === id)!;
const track = (id: Id): Track => trackOf(courseOf(id)), stats = computeStats(SHIPS[0], 0.5);
const place = (id: Id, mark: number): number => track(id).fromPlan(PART[id](mark)), at = (id: Id, mark: number): TrackFrame => track(id).sample(place(id, mark), createFrame());
/** Las zonas que caen entre dos marcas. */
const between = (id: Id, zones: readonly TrackZone[], from: number, to: number): TrackZone[] => zones.filter(({ start }) => start >= place(id, from) && start < place(id, to));

/** Lanza una nave por la pista, un poco antes de un hueco y a una velocidad. */
function launch(road: Track, gap: { readonly start: number }, kmh: number, before: number, steer: (input: Input, v: Vehicle, step: number) => Input, enough: number, aside = false): Vehicle {
  const v = new Vehicle(road, stats), pilot = new Autopilot(road);
  pilot.aside = aside;
  v.reset(road.wrap(gap.start - before), aside ? road.side!.lanes[1] : 0);
  const { basis: { forward } } = road.sample(v.s, createFrame()), speed = kmh / 21.6;
  v.vel.set(forward.x * speed, forward.y * speed, forward.z * speed);
  for (let k = 0; k < 60 * 14 && v.status === 'racing' && !(road.wrap(v.s - gap.start) > enough && road.wrap(v.s - gap.start) < road.length / 2 && !v.airborne); k++) v.step(steer(pilot.drive(v), v, k));
  return v;
}

describe('las tres pistas del cuaderno', () => {
  it('son circuitos propios, cada uno con su decorado y sus récords, y en la cuarta copa las que siguen en el juego', () => {
    for (const id of IDS) {
      const course = courseOf(id);
      expect(COURSES.includes(course)).toBe(id !== 'gemela');
      expect(MONUMENTS[course.monument!]).toBeDefined();
      expect([...COURSES, ...SHELVED].filter((c) => c.lapKey === course.lapKey || c.raceKey === course.raceKey)).toHaveLength(1);
      expect(CUPS.filter(({ courses }) => courses.includes(id)).map((cup) => cup.id)).toEqual(id === 'gemela' ? [] : ['fourth']);
    }
  });

  it('Vortex Spire: picado, looping con energía arriba, tubo con el suelo helado y cilindro con espiral', () => {
    const road = track('vortice'), { zones } = road;
    expect(Math.min(...Array.from({ length: 40 }, (_, i) => at('vortice', VORTEX_MARKS.dive + i * 90).basis.forward.y))).toBeCloseTo(-Math.sin(35 * RADIANS), 1);
    expect(between('vortice', zones.boostPads, VORTEX_MARKS.dive, VORTEX_MARKS.loop)).toHaveLength(2);
    const [top] = zones.pits;
    expect(road.sample(top.start + top.length / 2, createFrame()).basis.up.y).toBeLessThan(-0.95);
    // Dentro del tubo, el hielo abajo y los turbos en el techo.
    const [from, to] = VORTEX_TUBE, icy = between('vortice', zones.grounds, from, to), pads = between('vortice', zones.boostPads, from, to);
    expect([icy.length, pads.length]).toEqual([4, 3]);
    for (const { lateral } of icy) expect(Math.abs(lateral)).toBeLessThan(150);
    for (const { start, lateral } of pads) { const { halfWidth, bend } = road.sample(start, createFrame()); expect(Math.abs(lateral)).toBeGreaterThan(halfWidth * 0.85); expect(bend).toBeCloseTo(Math.PI * 2, 2); }
    // De dentro de uno a la espalda del otro, por el aire.
    expect(zones.gaps).toHaveLength(1);
    expect(Math.abs(zones.gaps[0].start - place('vortice', VORTEX_MARKS.lip))).toBeLessThan(500);
    expect(at('vortice', (VORTEX_BARREL[0] + VORTEX_BARREL[1]) / 2).bend).toBeCloseTo(-Math.PI * 2, 2);
    // Los turbos dan dos vueltas al cilindro, y ninguna mina está en su línea.
    const spiral = between('vortice', zones.boostPads, ...VORTEX_BARREL), around = spiral.map(({ lateral }) => lateral / 2600);
    expect(spiral).toHaveLength(7);
    expect(around.slice(1).reduce((sum, turn, i) => sum + ((turn - around[i] + 1.5) % 1) - 0.5, 0)).toBeCloseTo(2, 1);
    for (const mine of zones.mines ?? []) for (const { start, lateral, halfWidth } of spiral) if (Math.abs(mine.s - start) < 500) expect(Math.abs(mine.lateral - lateral)).toBeGreaterThan(halfWidth + 150);
  });

  it('Vortex Spire: boca abajo por encima de la salida, y una curva a 75 grados hasta la meta', () => {
    const road = track('vortice'), over = at('vortice', VORTEX_MARKS.crossing), { pos: { x, y } } = over;
    expect(over.basis.up.y).toBeLessThan(-0.95);
    expect(road.isOpen(place('vortice', VORTEX_MARKS.crossing))).toBe(true);
    const start = Array.from({ length: 200 }, (_, i) => road.sample(i * 20, createFrame())).find(({ pos }) => Math.abs(pos.x - x) < 15);
    expect(y - start!.pos.y).toBeGreaterThan(800);
    expect(Math.acos(at('vortice', (VORTEX_MARKS.last + VORTEX_MARKS.home) / 2).basis.up.y) / RADIANS).toBeCloseTo(75, 0);
    expect(at('vortice', 0).basis.up.y).toBeCloseTo(1, 2);
  });

  it('Skyfall Abyss: 65 grados de caída que se recogen en llano, una curva por la pared y medio tubo sin bordes', () => {
    const road = track('caida'), { zones } = road, { dive, foot, swap, other, pipe, wall } = SKYFALL_MARKS;
    expect(Math.min(...Array.from({ length: 80 }, (_, i) => at('caida', dive + (i * (foot - dive)) / 80).basis.forward.y))).toBeCloseTo(-Math.sin(65 * RADIANS), 1);
    expect(between('caida', zones.boostPads, dive, foot)).toHaveLength(3);
    // Al pie de la caída no se tuerce nada hasta tener la curva delante.
    for (let mark = dive; mark < wall - 300; mark += 100) expect(Math.abs(at('caida', mark).basis.left.y)).toBeLessThan(0.01);
    // Inclinada a un lado, y tumbada del todo al otro; en las dos, sin muro por abajo.
    const first = place('caida', swap - 200), second = place('caida', (other + pipe) / 2 - 500), low = (s: number): number => Math.sign(-road.sample(s, createFrame()).basis.left.y);
    expect(Math.acos(at('caida', swap - 900).basis.up.y) / RADIANS).toBeCloseTo(34, 0);
    expect(Math.abs(road.sample(second, createFrame()).basis.up.y)).toBeLessThan(0.05);
    expect(low(first)).toBe(-low(second));
    for (const s of [first, second]) expect([road.isOpen(s, low(s)), road.isOpen(s, -low(s))]).toEqual([true, false]);
    expect(wall).toBeLessThan(swap);
    const [from, to] = SKYFALL_PIPE, high = between('caida', zones.boostPads, from, to);
    expect(at('caida', (from + to) / 2).bend).toBeCloseTo(Math.PI, 2);
    expect(road.isOpen(place('caida', (from + to) / 2))).toBe(true);
    expect(high).toHaveLength(3);
    for (const { lateral } of high) expect(Math.abs(lateral)).toBeGreaterThan(1100);
  });

  it('Skyfall Abyss: el sacacorchos da dos vueltas y media hacia arriba, con el lado de dentro al aire', () => {
    const { screw, top } = SKYFALL_MARKS, road = track('caida'), steps = 200, frames = Array.from({ length: steps + 1 }, (_, i) => at('caida', screw + ((top - screw) * i) / steps));
    let turned = 0;
    frames.slice(1).forEach(({ basis: { forward: b } }, i) => { const { x, z } = frames[i].basis.forward; turned += Math.atan2(x * b.z - z * b.x, x * b.x + z * b.z); });
    expect(Math.abs(turned) / (Math.PI * 2)).toBeCloseTo(2.5, 1);
    expect(frames[steps].pos.y - frames[0].pos.y).toBeGreaterThan(4000);
    for (const t of [0.2, 0.5, 0.8]) { const s = place('caida', screw + (top - screw) * t); expect([road.isOpen(s, 1), road.isOpen(s, -1), road.sample(s, createFrame()).halfWidth < 300]).toEqual([true, false, true]); }
  });

  it('Hyperion Twin: dos caminos en el mismo cilindro, uno por dentro y otro por la espalda, más corto', () => {
    const road = track('gemela'), side = road.side!, { mouth, open, fork, merge } = HYPERION_MARKS, inner = createFrame(), outer = createFrame();
    expect(side.span.start).toBeCloseTo(place('gemela', fork), -2);
    expect(road.zones.pits).toHaveLength(1);
    let inside = 0, outside = 0;
    const a = createFrame(), b = createFrame();
    for (let mark = mouth + 1600; mark < open - 900; mark += 400) {
      const s = place('gemela', mark);
      road.sample(s, inner); side.track.sample(s, outer);
      const { pos, basis: { up }, halfWidth, bend } = inner, radius = (2 * halfWidth) / bend, reach = Math.hypot(outer.pos.x - pos.x - up.x * radius, outer.pos.y - pos.y - up.y * radius, outer.pos.z - pos.z - up.z * radius);
      expect(radius).toBeCloseTo(TWIN.radius, -1);
      expect(reach).toBeGreaterThan(TWIN.radius + 30);
      expect(reach).toBeLessThan(TWIN.radius + TWIN.wall + 30);
      road.sample(s + 200, a); side.track.sample(s + 200, b);
      inside += Math.hypot(a.pos.x - pos.x, a.pos.y - pos.y, a.pos.z - pos.z); outside += Math.hypot(b.pos.x - outer.pos.x, b.pos.y - outer.pos.y, b.pos.z - outer.pos.z);
    }
    expect(outside / inside).toBeLessThan(0.97);
    expect(side.track.isOpen(place('gemela', (mouth + open) / 2))).toBe(true);
    // Los dos acaban en rampas, y caen en la explanada con hielo y grava.
    expect(road.isGap(place('gemela', merge) + 600)).toBe(true);
    const patches = between('gemela', road.zones.grounds, merge, HYPERION_MARKS.glass);
    expect(new Set(patches.map((z) => (z as { kind?: string }).kind))).toEqual(new Set(['ice', 'mud']));
  });

  it('Hyperion Twin: el tubo transparente da dos vueltas bajando, y le falta el suelo a trozos', () => {
    const road = track('gemela'), { helix, glassEnd, takeoff } = HYPERION_MARKS;
    expect(road.isGlass(place('gemela', (helix + glassEnd) / 2))).toBe(true);
    expect(at('gemela', helix).pos.y - at('gemela', glassEnd).pos.y).toBeGreaterThan(1200);
    for (const [from, length] of HYPERION_HOLES) {
      const s = place('gemela', from) + length / 2, { halfWidth } = road.sample(s, createFrame());
      expect([0, 0.45, 0.55, 0.95, -0.45, -0.55].map((part) => road.isHole(s, part * halfWidth))).toEqual([true, true, false, false, true, false]);
    }
    // El último salto pasa por encima del primer tramo.
    const [, , last] = road.zones.gaps, f = createFrame(), under = createFrame();
    let clear = Infinity;
    for (let s = last.start; s < last.start + last.length; s += 50) for (let q = 0; q < place('gemela', HYPERION_MARKS.fork); q += 50) {
      road.sample(s, f); road.sample(q, under);
      if (Math.hypot(f.pos.x - under.pos.x, f.pos.z - under.pos.z) < 60) clear = Math.min(clear, f.pos.y - under.pos.y);
    }
    expect(last.start).toBeGreaterThan(place('gemela', takeoff) - 200);
    expect(clear).toBeGreaterThan(280);
    expect(clear).toBeLessThan(1200);
  });
});

describe('se pueden correr', () => {
  const cases = IDS.flatMap((id) => (id === 'gemela' ? [false, true] : [false]).flatMap((aside) => [[id, aside ? 'por fuera' : 'por dentro', 'nuestras', OWN_RULES, aside], [id, aside ? 'por fuera' : 'por dentro', 'del original', ORIGINAL_RULES, aside]] as const));
  it.each(cases)('%s, dos vueltas %s con las físicas %s', (id, _, __, rules, aside) => {
    const road = track(id), v = new Vehicle(road, stats, rules), pilot = new Autopilot(road), limits = new CornerLimits(road);
    pilot.aside = aside;
    v.reset(0);
    let done = 0, last = v.s, leap = 0, beside = 0;
    for (let k = 0; done < road.length * 2 && k < 9000 && v.status === 'racing'; k++) {
      v.step(pilot.drive(v, 0, limits.at(v.s) * 21.6 * 1.05));
      const ran = ((v.s - last + road.length * 1.5) % road.length) - road.length / 2;
      leap = Math.max(leap, Math.abs(ran));
      if (v.aside) beside += ran;
      done += ran;
      last = v.s;
    }
    expect([v.status, done >= road.length * 2]).toEqual(['racing', true]);
    // Al pasar por encima o por debajo de otro tramo no se cambia de sitio en la vuelta.
    expect(leap).toBeLessThan(1200);
    if (aside) expect(beside).toBeGreaterThan(road.side!.span.length); else expect(beside).toBe(0);
  });

  // Los saltos se tienen que pasar sin saberse el truco: palanca recta y sin turbos.
  it.each([['vortice', 0], ['caida', 0], ['caida', 1], ['gemela', 0], ['gemela', 1], ['gemela', 2]] as const)('%s: el salto %i se pasa con el morro recto, deprisa o despacio', (id, which) => {
    const road = track(id), gap = road.zones.gaps[which];
    for (const kmh of [760, 900, 1050, 1200]) {
      const v = launch(road, gap, kmh, which === 1 && id === 'caida' ? 500 : 900, (input) => ({ ...input, pitch: 0 }), gap.length);
      expect(v.status, `${kmh} km/h`).toBe('racing');
      expect(road.wrap(v.s - gap.start), `${kmh} km/h`).toBeGreaterThan(gap.length);
    }
  });

  it('Hyperion Twin: por la rampa alta se cae en la espalda del cilindro', () => {
    const road = track('gemela'), gap = { start: place('gemela', HYPERION_MARKS.lip) };
    for (const kmh of [760, 900, 1050, 1200]) {
      const v = launch(road, gap, kmh, 2700, (input) => ({ ...input, pitch: 0 }), 5000, true);
      expect([v.status, v.aside], `${kmh} km/h`).toEqual(['racing', true]);
    }
  });

  it('Skyfall Abyss: a velocidad normal se entra en el anillo, y con turbo y morro arriba se pasa por encima', () => {
    const road = track('caida'), [first, second] = road.zones.gaps, enough = second.start + second.length - first.start;
    const fly = (boost: boolean): { readonly v: Vehicle; readonly charged: number } => {
      let charged = 0, flying = 0;
      const over = road.sample(road.wrap(second.start + 13000), createFrame()).pos;
      const v = launch(road, first, boost ? 1200 : 850, 1600, (input, ship, k) => {
        ship.boostUnlocked = true;
        if (road.zones.pits.some((pit) => road.wrap(ship.s - pit.start) < pit.length) && ship.surface.height < 60) charged++;
        // Morro arriba al salir, y luego planeando hacia la recta de después de la vuelta.
        const up = !boost ? 0 : flying++ < 45 ? 0.8 : glide(ship, Math.hypot(over.x - ship.pos.x, over.z - ship.pos.z), over.y - ship.pos.y);
        return { ...input, pitch: ship.airborne ? up : input.pitch, boostPressed: boost && k === 2 };
      }, enough);
      return { v, charged };
    };
    const slow = fly(false), quick = fly(true);
    expect([slow.v.status, quick.v.status]).toEqual(['racing', 'racing']);
    expect(slow.charged).toBeGreaterThan(20);
    expect(quick.charged).toBe(0);
  });

  it.each(IDS)('%s: en Expert acaban casi todos los rivales', (id) => {
    const road = track(id), race = new Race(road, [stats], DIFFICULTIES[2], { pace: courseOf(id).pace }), pilot = new Autopilot(road), beside = new Set<number>();
    for (let k = 0; k < 60 * 200 && !race.racers.slice(1).every((r) => r.finishSteps > 0 || !r.vehicle.present); k++) {
      race.step([pilot.drive(race.ships[0])]);
      race.ships.forEach((ship, i) => { if (ship.aside) beside.add(i); });
    }
    expect(race.racers.slice(1).filter((r) => r.finishSteps > 0).length).toBeGreaterThan(22);
    if (id === 'gemela') { expect(beside.size).toBeGreaterThan(2); expect(beside.size).toBeLessThan(29); }
  }, 60000);
});

describe('lo construido', () => {
  it.each(IDS)('%s: nada se mete en el hueco por el que corren las naves, y todo está en su sitio', (id) => {
    const road = track(id), { side } = road, { group, animate } = MONUMENTS[courseOf(id).monument!].raise(road, road.ground, () => road.ground);
    const ways = [roadSpace(road), ...(side ? [roadSpace(side.track, (s) => !road.isSplit(s) || side.track.isGap(s))] : [])];
    if (id !== 'vortice') animate(3, new THREE.PerspectiveCamera());
    const { seen, inside } = intruders(group, (p) => ways.map((way) => way(p)).find((where) => where !== '') ?? '');
    expect(seen).toBeGreaterThan(20000);
    expect(inside.slice(0, Number(process.env.MANY ?? 5))).toEqual([]);
  }, 60000);

  it('Hyperion Twin: la jaula de los soles gira sin llegar nunca a la pista', () => {
    const road = track('gemela'), f = createFrame(), out = new Vec3(), { curve } = HYPERION_HEARTS;
    let nearest = Infinity;
    for (let s = 0; s < road.length; s += 100) for (const way of [road, ...(road.isSplit(s) ? [road.side!.track] : [])]) for (const across of [-1, -0.5, 0, 0.5, 1]) for (const height of [0, 200]) {
      const { halfWidth } = way.sample(s, f), { x, z } = Road.sectionPoint(f, across * halfWidth, height, out);
      nearest = Math.min(nearest, Math.hypot(x - curve.x, z - curve.z));
    }
    expect(nearest).toBeGreaterThan(CAGE_REACH);
  });
});
