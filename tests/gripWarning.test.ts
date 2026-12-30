import { beforeEach, describe, expect, it } from 'vitest';
import type { GripFeel } from '../src/game/gripFeel';
import { EXTRAS, GRIP_OFF, GRIP_STARTS_AT, byEar, defaultFeel, inHand, readFeel } from '../src/game/gripFeel';
import { GripSense } from '../src/game/gripSense';
import { GripTrial } from '../src/game/gripTrial';
import { loadSettings, saveSettings } from '../src/game/settings';
import type { DriveInput } from '../src/input/driveInput';
import { neutralInput } from '../src/input/driveInput';
import type { Rumble } from '../src/input/rumble';
import { Vec3 } from '../src/math/vec3';
import { KMH_PER_UNIT } from '../src/physics/constants';
import { computeStats } from '../src/physics/machine';
import { ORIGINAL_RULES, OWN_RULES } from '../src/physics/rules';
import { Vehicle } from '../src/physics/vehicle';
import { FLEET, SHIPS } from '../src/race/roster';
import type { TrackZones } from '../src/track/track';
import { Track } from '../src/track/track';

const NONE: TrackZones = { boostPads: [], pits: [], open: [], tunnels: [], loops: [], jumps: [], leaps: [], grounds: [], gaps: [], mines: [], rails: [] };
/** Una llanura: un anillo tan grande que parece recto. */
const plane = new Track(Array.from({ length: 80 }, (_, i) => {
  const a = (i / 80) * Math.PI * 2;
  return { pos: new Vec3(Math.cos(a) * 100_000, 0, Math.sin(a) * 100_000), halfWidth: 20_000, bank: 0, bend: 0 };
}), NONE);
const drive: DriveInput = { ...neutralInput(), accelerate: true };

/** Una nave lanzada, a velocidad fija, a la que se le va girando la palanca. @returns lo que avisa en cada paso, y en cuál derrapa */
function turn(kmh: number, steer: (step: number) => number, steps = 120, input: Partial<DriveInput> = {}, ship = 0, rules = OWN_RULES): { felt: number[]; slipped: number } {
  const v = new Vehicle(plane, computeStats(SHIPS[ship], 0.5), rules), sense = new GripSense(), felt: number[] = [];
  let slipped = -1;
  v.reset(2000, 0);
  for (let i = 0; i < steps; i++) {
    v.vel.scale(v.vel.length() > 0 ? kmh / KMH_PER_UNIT / v.vel.length() : 1);
    if (v.vel.length() === 0) v.vel.copy(v.basis.forward).scale(kmh / KMH_PER_UNIT);
    v.step({ ...drive, ...input, steer: steer(i) });
    felt.push(sense.step(v, GRIP_STARTS_AT[1]));
    if (slipped < 0 && !v.gripping) slipped = i;
  }
  return { felt, slipped };
}

describe('aviso de adherencia', () => {
  it('crece antes de derrapar y calla en cuanto se derrapa, con todas las naves y las dos físicas', () => {
    for (const rules of [OWN_RULES, ORIGINAL_RULES]) for (const ship of FLEET) {
      const { felt, slipped } = turn(1200, (i) => Math.min(1, i / 40), 60, {}, ship, rules);
      expect(slipped, SHIPS[ship].name).toBeGreaterThan(10);
      const rise = felt.slice(0, slipped), first = rise.findIndex((t) => t > 0);
      expect(slipped - first, SHIPS[ship].name).toBeGreaterThanOrEqual(8);
      expect(rise).toEqual([...rise].sort((a, b) => a - b));
      expect(rise.at(-1)).toBeGreaterThan(0.75);
      expect(felt.slice(slipped).every((t) => t === 0)).toBe(true);
    }
  });

  it('se sostiene si se gira justo por debajo del límite', () => {
    const { felt, slipped } = turn(1200, (i) => Math.min(0.75, i / 60), 200);
    expect(slipped).toBe(-1);
    expect(Math.min(...felt.slice(80))).toBeGreaterThan(0.5);
    expect(Math.max(...felt.slice(80))).toBeLessThan(1);
  });

  it('calla donde no hay derrape que valga: despacio, en recta, sin gas y con L o R', () => {
    const quiet = (kmh: number, input: Partial<DriveInput> = {}, steer = 1): number => Math.max(...turn(kmh, () => steer, 60, input).felt);
    expect(quiet(750)).toBe(0);
    expect(quiet(1400, {}, 0)).toBe(0);
    expect(quiet(1200, { accelerate: false }, 0.7)).toBe(0);
    expect(quiet(1200, { strafeLeft: true }, 0.7)).toBe(0);
  });

  it('empieza antes cuanto antes se pida', () => {
    const v = new Vehicle(plane, computeStats(SHIPS[0], 0.5));
    v.speed = 1200 / KMH_PER_UNIT;
    const at = (load: number): number[] => GRIP_STARTS_AT.map((from) => {
      const sense = new GripSense();
      v.gripLoad = load;
      for (let i = 0; i < 5; i++) sense.step(v, from);
      return sense.step(v, from);
    });
    expect(at(0.6)).toEqual([expect.any(Number), 0, 0]);
    expect(at(0.6)[0]).toBeGreaterThan(0);
    const [early, medium, late] = at(0.9);
    expect(early).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(late);
    expect(late).toBeGreaterThan(0);
  });
});

describe('prueba del aviso en el menú', () => {
  const stats = computeStats(SHIPS[0], 0.5);
  /** En el mando, con el motor fino para él solo. */
  const IN_HAND: GripFeel = { ...defaultFeel(), output: 0, extras: { ...defaultFeel().extras, both: false } };
  const run = (feel: GripFeel, stick: (i: number) => number, steps: number, play = false) => {
    const trial = new GripTrial(), felt: { strong: number; weak: number; sliding: boolean; load: number }[] = [];
    if (play) trial.play();
    for (let i = 0; i < steps; i++) {
      const now = { strong: 0, weak: 0 };
      trial.step(stick(i), stats, feel, { hum: (s: number, w: number) => { now.strong = Math.max(now.strong, s); now.weak = Math.max(now.weak, w); } } as unknown as Rumble);
      felt.push({ ...now, sliding: trial.sliding, load: trial.load });
    }
    return felt;
  };

  it('se enseña sola: motor fino hasta el límite, pesado al derrapar, y acaba en silencio', () => {
    const felt = run(IN_HAND, () => 0, 300, true), slip = felt.findIndex(({ sliding }) => sliding);
    expect(slip).toBeGreaterThan(60);
    expect(felt.slice(0, slip).every(({ strong }) => strong === 0)).toBe(true);
    expect(felt[slip - 1].weak).toBeGreaterThan(0.5);
    expect(felt.slice(slip).every(({ weak }) => weak === 0)).toBe(true);
    expect(felt[slip + 10].strong).toBeGreaterThan(0.3);
    expect(felt.at(-1)).toEqual({ strong: 0, weak: 0, sliding: false, load: 0 });
  });

  it('obedece a la palanca, y a por dónde y con cuánta fuerza se pide', () => {
    const weak = (feel: GripFeel): number => Math.max(...run(feel, () => 0.75, 30).map((f) => f.weak));
    const [light, medium, strong] = [0, 1, 2].map((strength) => weak({ ...IN_HAND, strength }));
    expect(light).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(light);
    expect(strong).toBeGreaterThan(medium);
    for (const output of [1, GRIP_OFF]) expect(weak({ ...IN_HAND, output })).toBe(0);
    expect(run(IN_HAND, () => 1, 30).at(-1)?.sliding).toBe(true);
  });
});

describe('lo que se elige', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } } });
  });

  it('de fábrica solo suena y vibra todo lo demás; se recuerda, y aguanta datos rotos', () => {
    const settings = loadSettings(3);
    expect(settings.grip).toEqual(defaultFeel());
    expect(byEar(settings.grip) && !inHand(settings.grip)).toBe(true);
    expect(EXTRAS.every((extra) => settings.grip.extras[extra])).toBe(true);
    settings.grip.output = 2;
    settings.grip.extras.boost = false;
    saveSettings(settings);
    expect(loadSettings(3).grip).toEqual({ ...defaultFeel(), output: 2, extras: { ...defaultFeel().extras, boost: false } });
    expect(readFeel({ output: 9, start: 'pronto', strength: 0.5, extras: { boost: 'no', rush: false } })).toEqual({ ...defaultFeel(), output: GRIP_OFF, extras: { ...defaultFeel().extras, rush: false } });
    localStorage.setItem('eleccion', JSON.stringify({ rumble: 1 }));
    expect(loadSettings(3)).toMatchObject({ rumble: 1, grip: defaultFeel() });
  });
});
