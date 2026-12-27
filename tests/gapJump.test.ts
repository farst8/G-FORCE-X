import { describe, expect, it } from 'vitest';
import { ChaseCamera } from '../src/camera/chaseCamera';
import { compile } from '../src/editor/compile';
import { sketchOf } from '../src/editor/convert';
import type { Piece, Sketch } from '../src/editor/sketch';
import { LIMITS } from '../src/editor/sketch';
import { readSketch, writeSketch } from '../src/editor/sketchFile';
import { Workbench } from '../src/editor/workbench';
import { plainOval } from '../src/game/ownCourses';
import { generate } from '../src/generator/courseGenerator';
import { PLACES, findCode } from '../src/generator/traits';
import { seededRandom } from '../src/math/random';
import { KMH_PER_UNIT } from '../src/physics/constants';
import { computeStats } from '../src/physics/machine';
import { Vehicle } from '../src/physics/vehicle';
import { SHIPS } from '../src/race/roster';
import { Autopilot } from '../src/track/autopilot';
import { buildCircuit } from '../src/track/circuitBuilder';
import { createSurfacePoint } from '../src/track/track';

type Gap = Extract<Piece, { kind: 'gap' }>;
const generated = (seed: number): Sketch => { const { circuit, traits } = generate(findCode({ place: PLACES[seed % PLACES.length] }, seededRandom(seed))); return sketchOf(circuit, { name: 'Prueba', place: traits.place, music: 'muteCity', neon: 0x37e8ff }); };
/** Una pista sin piezas, con la herramienta de ponerlas en la mano. */
function bare(sketch: Sketch): Workbench {
  const bench = new Workbench(sketch);
  bench.edit('', (one) => { one.pieces = []; });
  bench.turnTo('pieces');
  bench.update(Infinity);
  return bench;
}
const oval = (): Workbench => bare(plainOval('Óvalo'));

describe('saltos al vacío en el editor', () => {
  it('detrás de la rampa no hay pista, y lo que mide el hueco es lo que se pide', () => {
    const bench = oval();
    expect(bench.add('gap', 12000)).toBe(true);
    for (const length of [LIMITS.gap[0], 1400, LIMITS.gap[1]]) {
      bench.edit('', ({ pieces }) => { (pieces[0] as Gap).length = length; });
      bench.update(Infinity);
      const { gaps, jumps } = bench.track.zones;
      expect(gaps).toHaveLength(1);
      expect(jumps).toHaveLength(1);
      expect(Math.abs(gaps[0].length - length)).toBeLessThan(length * 0.05);
      expect(bench.track.isGap(gaps[0].start + gaps[0].length / 2)).toBe(true);
      expect(bench.track.isGap(gaps[0].start - 100) || bench.track.isGap(gaps[0].start + gaps[0].length + 100)).toBe(false);
    }
  });

  it('el que se pone solo se pasa: lo dicen los vuelos y los pilotos de pruebas, sin más avisos que antes', () => {
    for (const seed of [1, 4, 7]) {
      const bench = bare(generated(seed));
      bench.test();
      const before = bench.warnings.map(({ text }) => text);
      expect(bench.kmh, `${seed}`).toBeGreaterThan(400);
      expect(bench.add('gap'), `${seed}`).toBe(true);
      bench.test();
      expect(bench.speedOf(0), `${seed}`).toBeLessThanOrEqual(800);
      expect(bench.warnings.map(({ text }) => text), `${seed}`).toEqual(before);
      expect(bench.kmh, `${seed}`).toBeGreaterThan(400);
    }
  }, 20000);

  it('dice desde qué velocidad se pasa: más largo, más deprisa; y si no se puede, avisa', () => {
    const bench = oval(), measure = (length: number, rise: number): number | null | undefined => {
      bench.edit('', ({ pieces }) => { Object.assign(pieces[0], { length, rise }); });
      bench.test();
      return bench.speedOf(0);
    };
    bench.add('gap', 12000);
    expect(bench.speedOf(0)).toBeUndefined();
    const short = measure(1000, 260), long = measure(2600, 260);
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short as number);
    expect(measure(LIMITS.gap[1], 20)).toBeNull();
    expect(bench.warnings.map(({ text }) => text)).toContain('Nobody can fly over this gap: make it shorter');
  });

  it('una rampa corriente se vuelve salto al vacío y al revés, y se deshace', () => {
    const bench = oval(), kind = (): string => bench.sketch.pieces[0].kind;
    bench.add('jump', 12000);
    const { corner, along } = bench.sketch.pieces[0];
    bench.hollow();
    bench.update(Infinity);
    expect(bench.sketch.pieces[0]).toMatchObject({ kind: 'gap', corner, along });
    expect(bench.track.zones.gaps).toHaveLength(1);
    bench.test();
    expect(bench.speedOf(0)).toBeLessThanOrEqual(700);
    bench.hollow();
    bench.update(Infinity);
    expect(kind()).toBe('jump');
    expect(bench.track.zones.gaps).toHaveLength(0);
    bench.undo();
    expect(kind()).toBe('gap');
    bench.undo();
    expect(kind()).toBe('jump');
  });

  it('lo que había pintado donde queda el vacío pasa a antes de la rampa; si se arrastra ahí, se avisa', () => {
    const bench = oval(), { route } = bench.compiled;
    bench.edit('', (sketch) => { sketch.items = [{ kind: 'boost', ...route.spotAt(12600), lateral: 0, length: 200, half: 100 }]; });
    bench.update(Infinity);
    expect(bench.track.zones.boostPads).toHaveLength(1);
    bench.add('gap', 12000);
    bench.update(Infinity);
    expect(bench.compiled.dangling).toHaveLength(0);
    expect(bench.track.zones.boostPads).toHaveLength(1);
    expect(bench.compiled.route.distanceOf(bench.sketch.items[0])).toBeLessThan(12000);
    bench.edit('', ({ items }) => { Object.assign(items[0], bench.compiled.route.spotAt(12600)); });
    bench.update(Infinity);
    expect(bench.track.zones.boostPads).toHaveLength(0);
    expect(bench.warnings.map(({ text }) => text)).toContain('This is over the gap, with no road under it: move it');
  });

  it('se guarda en el archivo y vuelve igual, también desde la pista hecha', () => {
    const bench = oval();
    bench.add('gap', 12000);
    bench.edit('', ({ pieces }) => { Object.assign(pieces[0], { rise: 300, drop: 200, length: 1800 }); });
    const text = writeSketch(bench.sketch), again = readSketch(text) as Sketch;
    expect(again.pieces).toMatchObject([{ kind: 'gap', rise: 300, drop: 200, length: 1800 }]);
    expect(writeSketch(again)).toBe(text);
    const back = sketchOf(compile(again).circuit, again).pieces;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ kind: 'gap', rise: 300, drop: 200, length: 1800 });
    // De fuera, dentro de sus límites.
    const odd = readSketch(text.replace('1800', '99999')) as Sketch;
    expect((odd.pieces[0] as Gap).length).toBe(LIMITS.gap[1]);
  });
});

describe('la cámara, al quedarse corto en un vacío', () => {
  it('se para sobre el hueco, sin meterse en la pista del otro lado', () => {
    const bench = oval();
    bench.add('gap', 12000);
    bench.edit('', ({ pieces }) => { (pieces[0] as Gap).length = 2600; });
    const track = buildCircuit(bench.compiled.circuit), [gap] = track.zones.gaps, under = createSurfacePoint();
    let falls = 0;
    for (const kmh of [450, 550, 650]) for (const pitch of [-1, 0]) {
      const ship = new Vehicle(track, computeStats(SHIPS[0], 0.5)), pilot = new Autopilot(track), camera = new ChaseCamera();
      ship.reset(track.wrap(gap.start - 1500));
      ship.vel.copy(ship.basis.forward).scale(kmh / KMH_PER_UNIT);
      camera.reset(ship);
      for (let i = 0; i < 260 && ship.status !== 'lost'; i++) {
        const input = pilot.drive(ship, 0, Infinity);
        if (ship.airborne) input.pitch = pitch;
        ship.step(input);
        camera.step(ship);
        if (ship.status !== 'falling') continue;
        falls++;
        track.locate(camera.pose.eye, gap.start, under);
        expect(track.isGap(under.s), `a ${kmh} con el morro a ${pitch}, paso ${i}`).toBe(true);
      }
    }
    expect(falls).toBeGreaterThan(50);
  });
});
