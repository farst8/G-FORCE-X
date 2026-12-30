import { describe, expect, it } from 'vitest';
import { findCourse, trackOf } from '../src/game/courses';
import { seededRandom } from '../src/math/random';
import { computeStats } from '../src/physics/machine';
import type { Difficulty } from '../src/race/difficulty';
import { DIFFICULTIES, HUNTED } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { RIVALS, SHIPS } from '../src/race/roster';
import { shortcutsOf } from '../src/race/shortcuts';
import { Autopilot } from '../src/track/autopilot';
import type { Track } from '../src/track/track';

const stats = computeStats(SHIPS[0], 0.5), [NOVICE, , , MASTER] = DIFFICULTIES;

/** Una carrera entera. @returns atajos que han volado los rivales, los que han acabado en el vacío y las vueltas de cada uno */
function run(id: string, level: Difficulty, seed = 5): { taken: number; lost: number; laps: number[][] } {
  const course = findCourse(id), track = trackOf(course), pilot = new Autopilot(track), cuts = track.zones.leaps.filter(({ landing }) => landing);
  const race = new Race(track, [stats], level, { pace: course.pace, random: seededRandom(seed) }), up = new Set<number>();
  let taken = 0, lost = 0;
  for (let i = 0; i < 60 * 220 && !race.racers.slice(1).every((r) => r.finishSteps > 0 || !r.vehicle.present); i++) {
    race.step([pilot.drive(race.ships[0], 0, 900)]);
    race.ships.forEach((ship, k) => {
      if (k === 0) return;
      if (ship.leaping && !up.has(k) && cuts.some(({ start, length }) => track.wrap(ship.s - start) < length + 300)) { up.add(k); taken++; }
      if (up.has(k) && ship.status === 'falling') { up.delete(k); lost++; }
      if (!ship.leaping && ship.status === 'racing') up.delete(k);
    });
  }
  return { taken, lost, laps: race.racers.slice(1).filter((r) => r.finishSteps > 0).map((r) => r.lapSteps) };
}

describe('atajos por el aire', () => {
  it.each([['abismo', 100], ['dragon', 250]] as const)('%s: en Master se usan mucho y casi nadie se cae', (id, least) => {
    const { taken, lost, laps } = run(id, MASTER);
    expect(taken).toBeGreaterThan(least);
    expect(lost).toBeLessThan(taken * 0.04);
    expect(laps.length).toBeGreaterThan(24);
  }, 30_000);

  it('cuanto más nivel, más se atreven', () => {
    expect(run('dragon', NOVICE).taken * 2).toBeLessThan(run('dragon', MASTER).taken);
  }, 30_000);

  it('en las del cartucho, que no dicen a dónde lleva cada banda, se busca y se prueba en vuelo', () => {
    const track = trackOf(findCourse('abismo')), leaps = track.zones.leaps.map((band) => ({ ...band, landing: null }));
    const bare = Object.create(track, { zones: { value: { ...track.zones, leaps, rails: [{ start: 0, length: 1, top: 40 }] } } }) as Track;
    const found = shortcutsOf(bare);
    expect(found.filter(({ landing }) => landing).length).toBeGreaterThanOrEqual(2);
    expect(shortcutsOf(bare)).toBe(found);
    // En las nuestras, lo que se sabe es lo que dice la pista.
    expect(shortcutsOf(track)).toBe(track.zones.leaps);
  });
});

describe('vueltas', () => {
  it('nadie clava todas las suyas', () => {
    const { laps } = run('metro', { ...MASTER, hunters: 0 }), apart = laps.map(([, second, third]) => Math.abs(second - third) / 60);
    expect(apart.filter((seconds) => seconds > 0.15).length).toBeGreaterThan(laps.length / 2);
  }, 30_000);
});

describe('motor de los rivales', () => {
  const track = trackOf(findCourse('metro'));
  const thrusts = (engines?: readonly number[], hunt = false): number[] => new Race(track, (engines ?? [0]).map(() => stats), hunt ? HUNTED : MASTER, { engines, hunt, random: seededRandom(3) }).ships.slice(engines?.length ?? 1).map((ship) => ship.stats.thrustHigh);
  const mean = (list: readonly number[]): number => list.reduce((sum, n) => sum + n, 0) / list.length;

  it('se acerca al del jugador sin igualarlo', () => {
    const own = mean(thrusts()), quick = thrusts([1]), brisk = thrusts([0]);
    expect(mean(brisk)).toBeLessThan(own);
    expect(mean(quick)).toBeGreaterThan(own);
    quick.forEach((thrust, i) => { const { ship } = RIVALS[i]; expect(thrust).toBeLessThan(computeStats(SHIPS[ship], 1).thrustHigh); });
  });

  it('en Death Race cada uno lleva el suyo', () => expect(thrusts([1], true)).toEqual(thrusts(undefined, true)));
});
