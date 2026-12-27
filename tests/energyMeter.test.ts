import { beforeEach, describe, expect, it } from 'vitest';
import { EnergyMeter } from '../src/hud/energyMeter';
import type { Vehicle } from '../src/physics/vehicle';

const ship = (over: Partial<Record<'energy' | 'boosting' | 'boostUnlocked' | 'recharging', number | boolean>> & { boostKind?: string } = {}): Vehicle =>
  ({ energy: 100, stats: { maxEnergy: 100 }, boosting: false, boostUnlocked: false, recharging: false, boostKind: null, ...over }) as unknown as Vehicle;

describe('barra de energía', () => {
  let meter: EnergyMeter;
  const run = (v: Vehicle, frames: number): void => { for (let i = 0; i < frames; i++) meter.update(v); };
  beforeEach(() => { meter = new EnergyMeter({ getBoundingClientRect: () => ({ left: 4, top: 8, width: 300, height: 27 }) } as unknown as HTMLElement); });

  it('un golpe deja ardiendo un momento lo perdido, y luego se consume', () => {
    run(ship(), 30);
    run(ship({ energy: 60 }), 10);
    expect(meter.level).toBeLessThan(0.65);
    expect(meter.ember).toBeGreaterThan(0.95);
    expect(meter.flash).toBeGreaterThan(0.3);
    run(ship({ energy: 60 }), 90);
    expect(meter.level).toBeCloseTo(0.6, 3);
    expect(meter.ember).toBeCloseTo(0.6, 3);
  });

  it('se enciende al poder usar el turbo, con él y al recargar, y avisa con poca energía', () => {
    run(ship(), 60);
    for (const value of [meter.surge, meter.charge, meter.low, meter.armed]) expect(value).toBeLessThan(0.01);
    run(ship({ boostUnlocked: true, boosting: true, boostKind: 'pad' }), 60);
    expect(meter.armed).toBeGreaterThan(0.9);
    expect(meter.surge).toBeGreaterThan(0.9);
    expect(meter.kind).toBe('pad');
    run(ship({ energy: 20, recharging: true }), 60);
    expect(meter.low).toBeGreaterThan(0.9);
    expect(meter.charge).toBeGreaterThan(0.9);
  });

  it('copia el sitio que le deja la página y vuelve a empezar llena', () => {
    meter.measure();
    expect(meter.rect).toEqual({ left: 4, top: 8, width: 300, height: 27 });
    run(ship({ energy: 10, boostUnlocked: true }), 60);
    meter.reset();
    expect([meter.level, meter.ember, meter.low, meter.armed, meter.flash]).toEqual([1, 1, 0, 0, 0]);
  });
});
