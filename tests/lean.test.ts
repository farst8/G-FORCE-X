import { describe, expect, it } from 'vitest';
import { compile } from '../src/editor/compile';
import { sketchOf } from '../src/editor/convert';
import type { Bend, Sketch } from '../src/editor/sketch';
import { LIMITS } from '../src/editor/sketch';
import { readSketch, writeSketch } from '../src/editor/sketchFile';
import { Workbench } from '../src/editor/workbench';
import { plainOval } from '../src/game/ownCourses';
import { generate } from '../src/generator/courseGenerator';
import { PLACES, findCode } from '../src/generator/traits';
import { neutralInput } from '../src/input/driveInput';
import { seededRandom } from '../src/math/random';
import { KMH_PER_UNIT } from '../src/physics/constants';
import { BALANCED, computeStats } from '../src/physics/machine';
import { OWN_RULES } from '../src/physics/rules';
import { Vehicle } from '../src/physics/vehicle';
import { createFrame } from '../src/track/track';

const DEGREE = Math.PI / 180;
/** Un óvalo a derechas de rectas de seis kilómetros. @param second lo que lleva su segunda curva, de la que sale una de ellas */
function oval(second: Partial<Bend> = {}, change: (sketch: Sketch) => void = () => undefined): Workbench {
  const sketch = plainOval('Óvalo');
  sketch.corners = ([[30000, -5000], [30000, 5000], [-30000, 5000], [-30000, -5000]] as const).map(([x, z], i) => ({ x, z, radius: 1500, bank: 0.4, ...(i === 1 ? second : {}) }));
  sketch.items = [];
  sketch.pieces = [];
  change(sketch);
  const bench = new Workbench(sketch);
  bench.turnTo('corners');
  bench.hold('corners', 1);
  return bench;
}
/** Lo que se inclina la calzada, en grados y positivo hacia la izquierda, a tantas unidades del final del arco de una curva; si son negativas, antes de donde empieza. */
function tiltBy({ compiled: { route }, track }: Workbench, corner: number, away: number): number {
  const half = route.arcs[corner] / 2, d = route.apexOf(corner) + (away < 0 ? away - half : away + half);
  return -Math.asin(track.sample(track.fromPlan(route.wrap(d) / route.total), createFrame()).basis.left.y) / DEGREE;
}

describe('peralte alargado', () => {
  it('sin pedirlo, la pista sale igual que siempre', () => {
    const { compiled: { circuit, leans }, sketch } = oval();
    expect('leans' in circuit).toBe(false);
    expect(leans.every(({ before, after }) => !before?.on && !after?.on)).toBe(true);
    expect(JSON.stringify(writeSketch(sketch))).not.toMatch(/firm|before|after/);
  });

  it('se mantiene lo que se pide, y luego se endereza en lo que se pide', () => {
    const bench = oval({ after: { hold: 8000, ease: 4000 }, before: { hold: 1000, ease: null } }), usual = oval(), full = -0.4 / DEGREE;
    for (const away of [0, 2000, 5000, 7900]) expect(tiltBy(bench, 1, away), `${away}`).toBeCloseTo(full, 0);
    expect(tiltBy(bench, 1, 10000)).toBeCloseTo(full / 2, 0);
    expect(tiltBy(bench, 1, 12100)).toBeCloseTo(0, 1);
    expect(tiltBy(usual, 1, 2000)).toBeCloseTo(0, 1);
    expect(tiltBy(bench, 1, -900)).toBeCloseTo(full, 0);
    // El resto de la vuelta no se entera.
    for (const away of [15000, 25000]) expect(tiltBy(bench, 1, away)).toBeCloseTo(tiltBy(usual, 1, away), 3);
    expect(tiltBy(bench, 3, 300)).toBeCloseTo(tiltBy(usual, 3, 300), 2);
  });

  it('entre dos curvas al mismo lado no llega a ponerse llana; entre dos a lados distintos, pasa de una a otra sin golpes', () => {
    const lean = { hold: LIMITS.lean[1], ease: null }, one = oval({ after: lean }, ({ corners }) => { corners[2].before = lean; }), { arcs } = one.compiled.route, long = one.compiled.route.sideLength(1) - (arcs[1] + arcs[2]) / 2;
    for (let away = 0; away < long; away += 1000) expect(tiltBy(one, 1, away)).toBeLessThan(-22);
    const bench = oval({}, (sketch) => {
      sketch.corners = ([[30000, -5000], [30000, 5000], [0, 5000], [0, 9000], [-30000, 9000], [-30000, -5000]] as const).map(([x, z]) => ({ x, z, radius: 1200, bank: 0.5, before: { hold: 9000, ease: null }, after: { hold: 9000, ease: null } }));
    });
    const tilts = Array.from({ length: Math.floor(bench.track.length / 100) }, (_, i) => -Math.asin(bench.track.sample(i * 100, createFrame()).basis.left.y) / DEGREE);
    expect(Math.min(...tilts)).toBeLessThan(-25);
    expect(Math.max(...tilts)).toBeGreaterThan(25);
    expect(Math.max(...tilts.map((tilt, i) => Math.abs(tilt - tilts[(i + 1) % tilts.length])))).toBeLessThan(7);
  });

  it('donde las curvas están pegadas no se alarga, y lo dice', () => {
    const bench = oval({}, (sketch) => { sketch.corners = ([[30000, -5000], [30000, 5000], [0, 5000], [0, 7500], [-30000, 7500], [-30000, -5000]] as const).map(([x, z]) => ({ x, z, radius: 1200, bank: 0.5 })); });
    bench.hold('corners', 2);
    expect(bench.compiled.leans[3].before?.room).not.toBeNull();
    bench.holdLean('after', 2000);
    bench.hold('corners', 3);
    bench.holdLean('before', 2000);
    const { leans } = bench.compiled;
    expect(leans[2].after!.on && leans[3].before!.on).toBe(false);
  });

  it('acaba antes de un looping, y da la vuelta por la salida', () => {
    const lean = { hold: 20000, ease: null };
    const loop = oval({ after: lean }, ({ pieces }) => { pieces.push({ kind: 'loop', corner: 1, along: 0.3, radius: 1200, shift: 900 }); }), { hold, ease } = loop.compiled.leans[1].after!, { route, placeOf } = loop.compiled;
    expect(loop.track.zones.loops).toHaveLength(1);
    expect(route.apexOf(1) + route.arcs[1] / 2 + hold + ease).toBeLessThan(placeOf(loop.sketch.pieces[0]) + 1);
    expect(hold).toBeGreaterThan(5000);
    const start = oval({}, (sketch) => { sketch.start = { corner: 3, along: 0.2 }; sketch.corners[3].after = lean; });
    for (const away of [500, 9000, 12500, 19000]) expect(tiltBy(start, 3, away)).toBeLessThan(-22);
  });

  it('un peralte firme inclina lo que dice por muy abierta que sea la curva; los de antes, lo que pida su radio', () => {
    const wide = (bend: Partial<Bend>): Workbench => oval({ radius: 4500, bank: 0.6, ...bend });
    expect(tiltBy(wide({}), 1, -0.001 - 0)).toBeGreaterThan(-13);
    const firm = wide({ firm: true }), { route } = firm.compiled, apex = -Math.asin(firm.track.sample(firm.track.fromPlan(route.apexOf(1) / route.total), createFrame()).basis.left.y);
    expect(apex).toBeCloseTo(-0.6, 1);
    expect(tiltBy(firm, 1, 4500)).toBeCloseTo(0, 1);
    // En la otra dirección cae hacia el otro lado.
    const other = oval({}, (sketch) => { sketch.corners = sketch.corners.map(({ x, z }) => ({ x, z: -z, radius: 4500, bank: 0.6, firm: true as const })); });
    expect(other.nearest(other.placeOf('corners', 1)).tilt).toBeCloseTo(0.6, 1);
  });

  it('se guarda y se lee, y lo que viene mal de fuera se deja en su sitio', () => {
    const { sketch } = oval({ firm: true, after: { hold: 8000, ease: null }, before: { hold: 0, ease: 900 } }), text = writeSketch(sketch);
    expect(readSketch(text)).toEqual(sketch);
    const odd = JSON.parse(text) as { corners: Array<Record<string, unknown>> };
    Object.assign((odd as unknown as { course?: typeof odd }).course?.corners[1] ?? odd.corners[1], { after: { hold: 1e9, ease: -5 } });
    const read = readSketch(JSON.stringify(odd));
    if (read) expect(read.corners[1].after).toEqual({ hold: LIMITS.lean[1], ease: LIMITS.ease[0] });
  });

  it('se tira de sus tiradores: hasta donde quepa, y metiéndolo en la curva vuelve a ir como siempre', () => {
    const bench = oval(), { route } = bench.compiled, end = route.apexOf(1) + route.arcs[1] / 2, grips = (): string[] => bench.leanGrips(1).map(({ side, part }) => `${side} ${part}`);
    expect(grips()).toEqual(['before hold', 'after hold']);
    bench.pullLean({ side: 'after', part: 'hold' }, end + 6000);
    expect(bench.sketch.corners[1].after).toEqual({ hold: 6000, ease: null });
    expect(grips()).toEqual(['before hold', 'after hold', 'after ease']);
    bench.pullLean({ side: 'after', part: 'ease' }, end + 11000);
    expect(bench.compiled.leans[1].after!.ease).toBeCloseTo(5000, 0);
    bench.pullLean({ side: 'after', part: 'hold' }, end + 5e5 % route.total);
    expect(bench.compiled.leans[1].after!.hold).toBeLessThanOrEqual(LIMITS.lean[1]);
    bench.pullLean({ side: 'after', part: 'hold' }, end - 400);
    expect(bench.sketch.corners[1].after).toBeUndefined();
    bench.undo();
    expect(bench.sketch.corners[1].after).toBeDefined();
  });

  it('una cuesta en una recta inclinada gira hacia donde se dice', () => {
    const bench = oval({ after: { hold: 20000, ease: null }, bank: 0.6 }, (sketch) => { sketch.heights = [{ corner: 1, along: 0.05, y: 400 }, { corner: 1, along: 0.15, y: 2800 }, { corner: 1, along: 0.25, y: 400 }]; });
    bench.turnTo('heights');
    const order = bench.order('heights'), crest = order.find((i) => bench.sketch.heights[i].y > 1000)!, d = bench.placeOf('heights', crest), slant = bench.slant(d)!, { track, compiled: { route } } = bench;
    expect(slant.tilt).toBeLessThan(-0.3);
    const { curvature } = track.sample(track.fromPlan(d / route.total), createFrame());
    // Cae a la derecha: en la cima se gira a la derecha, con el mismo radio que mide la pista.
    expect(slant.radius).toBeLessThan(0);
    expect(1 / slant.radius!).toBeCloseTo(curvature, 4);
    expect(bench.slant(route.wrap(d + 25000))).toBeNull();
  });

  it('se corre recto por una recta inclinada sin tocar el volante', () => {
    const { track, compiled: { route } } = oval({ bank: 0.7, after: { hold: 20000, ease: null } }), start = track.fromPlan(route.wrap(route.apexOf(1) + route.arcs[1] / 2 + 400) / route.total);
    for (const lane of [-200, 0, 200]) {
      const v = new Vehicle(track, computeStats(BALANCED, 0.5), OWN_RULES);
      v.reset(start, lane);
      v.vel.copy(v.basis.forward).scale(1000 / KMH_PER_UNIT);
      while (track.wrap(v.s - start) < 17000) v.step({ ...neutralInput(), accelerate: true });
      expect(Math.abs(v.surface.lateral - lane), `${lane}`).toBeLessThan(20);
    }
  });

  it('en pistas de verdad, con todos los peraltes alargados a la vez, siempre sale algo que se puede correr', () => {
    for (const seed of [2, 7, 12, 17]) {
      const random = seededRandom(seed), { circuit, traits } = generate(findCode({ place: PLACES[seed % PLACES.length] }, seededRandom(seed * 7))), sketch = sketchOf(circuit, { name: 'Prueba', place: traits.place, music: 'muteCity', neon: 0x37e8ff });
      for (const corner of sketch.corners) Object.assign(corner, { bank: 0.5, firm: random() < 0.5 ? true : undefined, before: { hold: random() * 9000, ease: null }, after: { hold: random() * 9000, ease: random() < 0.5 ? null : 5000 } });
      const bench = new Workbench(sketch), { leans } = compile(sketch);
      expect(leans.some(({ after }) => after?.on)).toBe(true);
      expect(bench.marks.every(({ tilt }) => Number.isFinite(tilt)), `${seed}`).toBe(true);
      bench.test();
      expect(bench.kmh, `${seed}: ${bench.warnings.map(({ text }) => text).join()}`).not.toBeNull();
    }
  });
});
