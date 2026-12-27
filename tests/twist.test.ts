import { describe, expect, it } from 'vitest';
import { compile } from '../src/editor/compile';
import { sketchOf } from '../src/editor/convert';
import { turnTwist } from '../src/editor/edit';
import type { Sketch, Twist } from '../src/editor/sketch';
import { LIMITS, isSharp, leastTwist, smoothTwist } from '../src/editor/sketch';
import { readSketch, writeSketch } from '../src/editor/sketchFile';
import { Workbench, asideOf } from '../src/editor/workbench';
import { plainOval } from '../src/game/ownCourses';
import { generate } from '../src/generator/courseGenerator';
import { PLACES, findCode } from '../src/generator/traits';
import { seededRandom } from '../src/math/random';
import { neutralInput } from '../src/input/driveInput';
import { KMH_PER_UNIT } from '../src/physics/constants';
import { BALANCED, computeStats } from '../src/physics/machine';
import { ORIGINAL_RULES, OWN_RULES } from '../src/physics/rules';
import { Vehicle } from '../src/physics/vehicle';
import { placeLandmarks } from '../src/track/landmarks';
import type { Track } from '../src/track/track';
import { createFrame } from '../src/track/track';

const generated = (seed: number): Sketch => { const { circuit, traits } = generate(findCode({ place: PLACES[seed % PLACES.length] }, seededRandom(seed * 7))); return sketchOf(circuit, { name: 'Prueba', place: traits.place, music: 'muteCity', neon: 0x37e8ff }); };
/** Un óvalo de rectas de seis kilómetros, con una carretera retorcida en medio de la segunda. */
function twisted(shape: Partial<Twist> = {}): Workbench {
  const sketch = plainOval('Óvalo'), twist: Twist = { kind: 'twist', corner: 1, along: 0.2, turn: 360, on: true, hold: 0, length: 0, ...shape };
  sketch.corners = ([[30000, 5000], [30000, -5000], [-30000, -5000], [-30000, 5000]] as const).map(([x, z]) => ({ x, z, radius: 4000, bank: null }));
  sketch.items = [];
  sketch.pieces = [{ ...twist, length: twist.length || Math.ceil(smoothTwist(twist, 400) / 100) * 100 }];
  const bench = new Workbench(sketch);
  bench.turnTo('pieces');
  bench.update(Infinity);
  return bench;
}
const twistOf = (bench: Workbench): Twist => bench.sketch.pieces[0] as Twist;
/** Hacia dónde mira la calzada en un punto de la carretera retorcida, de 0 a 1: lo que sube, y lo que se inclina a la izquierda. */
function posture(track: Track, t: number): readonly [up: number, left: number] {
  const [{ start, length }] = track.zones.twists!, { up, left } = track.sample(start + length * t, createFrame()).basis;
  return [up.y, left.y];
}

describe('carretera retorcida', () => {
  it('gira lo que se pide y hacia donde se pide, y acaba derecha', () => {
    for (const [turn, up, left] of [[90, 0, -1], [-90, 0, 1], [180, -1, 0], [-270, 0, -1]] as const) for (const on of [true, false]) {
      const bench = twisted({ turn, on, hold: 3000 }), { track } = bench, piece = twistOf(bench);
      // Se queda en su postura mientras dura.
      const share = Math.sqrt(Math.abs(turn) / 360), back = on ? Math.sqrt(1 - Math.abs(turn) / 360) : share, held = ((piece.length - 3000) * share) / (share + back) + 1500;
      const [y, tilt] = posture(track, held / piece.length);
      expect(y, `${turn} ${on}`).toBeCloseTo(up, 1);
      expect(tilt, `${turn} ${on}`).toBeCloseTo(left, 1);
      for (const t of [0, 1]) expect(posture(track, t)[0], `${turn} ${on} ${t}`).toBeGreaterThan(0.995);
    }
  });

  it('una vuelta entera pasa por todas las posturas, y dos vueltas, dos veces', () => {
    for (const [turn, rounds] of [[360, 1], [-360, 1], [720, 2]] as const) {
      const { track } = twisted({ turn }), ups = Array.from({ length: 101 }, (_, i) => posture(track, i / 100)[0]);
      const flips = ups.filter((up, i) => i > 0 && up < 0 !== ups[i - 1] < 0).length;
      expect(flips, `${turn}`).toBe(rounds * 2);
      expect(Math.min(...ups), `${turn}`).toBeLessThan(-0.99);
    }
  });

  it('va aparte del peralte: no cambia el resto de la pista, ni lo que mide', () => {
    const bench = twisted(), plain = new Workbench({ ...bench.sketch, pieces: [] }), a = createFrame(), b = createFrame(), [{ start, length }] = bench.track.zones.twists!;
    expect(bench.track.length).toBeCloseTo(plain.track.length, 0);
    for (let s = start + length + 100; s < start + bench.track.length - 100; s += 700) expect(bench.track.sample(s, a).basis.up.dot(plain.track.sample(s, b).basis.up)).toBeGreaterThan(0.9999);
  });

  it('se corre sin tocar el volante: el morro sigue a la calzada', () => {
    for (const rules of [OWN_RULES, ORIGINAL_RULES]) for (const shape of [{ turn: 360 }, { turn: 180, on: false, hold: 1500 }]) for (const kmh of [600, 1200]) for (const lane of [-200, 0, 200]) {
      const { track } = twisted(shape), [{ start, length }] = track.zones.twists!, v = new Vehicle(track, computeStats(BALANCED, 0.5), rules), said = `${rules.id} ${shape.turn} ${kmh} ${lane}`;
      v.reset(track.wrap(start - 500), lane);
      v.vel.copy(v.basis.forward).scale(kmh / KMH_PER_UNIT);
      for (let i = 0; i < 900 && track.wrap(v.s - start + 600) < length + 600; i++) v.step({ ...neutralInput(), accelerate: true });
      expect(track.wrap(v.s - start), said).toBeGreaterThan(length - 200);
      expect(v.status, said).toBe('racing');
      expect(Math.abs(v.surface.lateral - lane), said).toBeLessThan(200);
      expect(Math.abs(v.basis.forward.dot(v.surface.basis.left)), said).toBeLessThan(0.1);
    }
  });

  it('la pista no toca el suelo por ancha que sea la calzada', () => {
    const bench = twisted({ turn: 90, on: false, hold: 4000 }), f = createFrame(), [{ start, length }] = bench.track.zones.twists!;
    bench.edit('', (sketch) => { sketch.widths = [{ corner: 0, along: 0, half: LIMITS.half[1] }]; });
    bench.update(Infinity);
    for (let s = start; s < start + length; s += 200) {
      const { pos, basis: { left }, halfWidth } = bench.track.sample(s, f);
      expect(pos.y - Math.abs(left.y) * halfWidth).toBeGreaterThan(bench.track.ground + 100);
    }
  });

  it('los loopings de la misma pista se siguen reconociendo', () => {
    const bench = twisted();
    expect(bench.add('loop')).toBe(true);
    bench.update(Infinity);
    expect(bench.track.zones.loops).toHaveLength(1);
    expect(bench.track.zones.twists).toHaveLength(1);
    expect(bench.warnings).toEqual([]);
  });

  it('se adorna con aros solo donde se retuerce', () => {
    const { track } = twisted(), rings = placeLandmarks(track).filter(({ kind }) => kind === 'ring');
    expect(rings.length).toBeGreaterThan(1);
    expect(rings.every(({ s }) => track.isTwisted(s))).toBe(true);
    expect(placeLandmarks(track).some(({ kind, s }) => kind === 'arch' && track.isTwisted(s))).toBe(false);
  });
});

describe('carretera retorcida en el editor', () => {
  it('la que se pone sola cae en buen sitio: los pilotos de pruebas acaban, sin más avisos que antes', () => {
    for (const seed of [2, 7, 10, 18]) {
      const bench = new Workbench(generated(seed));
      bench.turnTo('pieces');
      bench.test();
      const before = bench.warnings.map(({ text }) => text);
      expect(bench.add('twist'), `${seed}`).toBe(true);
      expect(bench.add('twist'), `${seed}`).toBe(true);
      bench.test();
      expect(bench.track.zones.twists, `${seed}`).toHaveLength(2);
      expect(bench.track.zones.leaps.some(({ start }) => bench.track.isTwisted(start)), `${seed}`).toBe(false);
      expect(bench.warnings.map(({ text }) => text), `${seed}`).toEqual(before);
      expect(bench.kmh, `${seed}`).toBeGreaterThan(400);
    }
  });

  it('al cambiar cuánto gira, se alarga o se acorta para seguir igual de suave, sin pisar a la pieza siguiente', () => {
    const bench = twisted({ length: 9000 }), turn = (change: (twist: Twist) => void): Twist => { bench.edit('', (sketch) => turnTwist(sketch, bench.compiled, 0, change)); bench.update(Infinity); return twistOf(bench); };
    expect(isSharp(twistOf(bench), 380)).toBe(false);
    expect(turn((twist) => { twist.turn = 720; }).length).toBeGreaterThan(12000);
    expect(isSharp(twistOf(bench), 380)).toBe(false);
    expect(turn((twist) => { twist.turn = 360; }).length).toBeCloseTo(9000, -2);
    expect(turn((twist) => { Object.assign(twist, { turn: 90, on: false, hold: 2000 }); }).length).toBeCloseTo(11000, -2);
    // Otra pieza detrás no deja que crezca más allá.
    turn((twist) => { Object.assign(twist, { turn: 360, on: true, hold: 0 }); });
    bench.edit('', ({ pieces }) => { pieces.push({ kind: 'twist', corner: 1, along: 0.4, turn: 360, on: true, hold: 0, length: 9000 }); });
    bench.update(Infinity);
    turn((twist) => { twist.turn = 720; });
    expect(twistOf(bench).length).toBeLessThan(12000);
    expect(bench.compiled.omitted).toEqual([]);
  });

  it('nunca queda más cerrada de lo que se puede correr, ni sin girar', () => {
    const bench = twisted();
    bench.edit('', ({ pieces }) => { Object.assign(pieces[0], { length: 10, turn: 0 }); });
    expect(twistOf(bench).turn).not.toBe(0);
    bench.edit('', ({ pieces }) => { Object.assign(pieces[0], { length: 10, turn: 360 }); });
    expect(twistOf(bench).length).toBe(leastTwist(twistOf(bench)));
    expect(isSharp(twistOf(bench), 350)).toBe(true);
  });

  it('dos que se pisan: se queda una y se avisa; y una banda de salto dentro, también', () => {
    const bench = twisted({ length: 9000 });
    bench.edit('', ({ pieces }) => { pieces.push({ ...twistOf(bench), along: 0.25 }); });
    bench.update(Infinity);
    expect(bench.track.zones.twists).toHaveLength(1);
    expect(bench.warnings.map(({ text }) => text)).toEqual(['The twist does not fit here: leave a gap to the start line and to other sections']);
    bench.edit('', ({ pieces, items }) => { pieces.pop(); items.push({ kind: 'leap', corner: 1, along: 0.25, length: LIMITS.leap[0], lateral: 0, half: 130 }); });
    bench.update(Infinity);
    expect(bench.warnings.map(({ text }) => text)).toContain('This leap band throws the ships off the twisted road: move it');
  });

  it('nunca queda partida por la línea de salida', () => {
    const bench = twisted({ length: 9000 });
    bench.edit('', ({ pieces }) => { Object.assign(pieces[0], bench.compiled.route.spotAt(bench.compiled.route.total - 3000)); });
    bench.update(Infinity);
    const [{ start, length }] = bench.track.zones.twists!;
    expect(start + length).toBeLessThanOrEqual(bench.track.length + 1);
    expect(bench.track.sample(0, createFrame()).basis.up.y).toBeGreaterThan(0.999);
  });

  it('se guarda en el archivo y vuelve igual, también desde la pista hecha', () => {
    const { sketch } = twisted({ turn: -180, on: false, hold: 1500 }), again = readSketch(writeSketch(sketch));
    expect(again).toEqual(sketch);
    const { circuit } = compile(sketch), [back] = sketchOf(circuit, sketch).pieces;
    expect(back).toMatchObject({ kind: 'twist', turn: -180, on: false, corner: 1 });
    expect((back as Twist).length).toBeCloseTo((sketch.pieces[0] as Twist).length, 3);
    expect((back as Twist).hold).toBeCloseTo(1500, 3);
    expect(() => readSketch(writeSketch({ ...sketch, pieces: [{ ...sketch.pieces[0], turn: 'mucho' } as unknown as Twist] }))).toThrow();
  });

  it('en el plano, boca abajo la izquierda es la otra; de canto no se distinguen los carriles', () => {
    const { marks, track } = twisted({ turn: 180, on: false, hold: 6000 }), [{ start, length }] = track.zones.twists!, near = (t: number) => marks.reduce((a, b) => (Math.abs(b.s - start - length * t) < Math.abs(a.s - start - length * t) ? b : a));
    const flat = near(-0.1), over = near(0.5);
    for (const { ahead } of [flat, over]) expect(ahead.x).toBeCloseTo(-1, 2);
    expect(Math.sign(asideOf(flat, 0, 100)!)).toBe(-Math.sign(asideOf(over, 0, 100)!));
    expect(marks.some((mark) => track.isTwisted(mark.s) && asideOf(mark, 0, 100) === null)).toBe(true);
  });
});
