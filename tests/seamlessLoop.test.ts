import { describe, expect, it } from 'vitest';
import { placeAfter, sewn } from '../src/audio/seamlessLoop';

describe('bucle sin costura', () => {
  it('la última muestra lleva a la primera, aunque las dos vueltas no sean idénticas', () => {
    const period = 1000, end = 2500, blend = 100, wave = (i: number): number => Math.sin((i * 2 * Math.PI * 7) / period);
    // La segunda vuelta suena un poco más baja: cortada a pelo daría un escalón.
    const samples = Float32Array.from({ length: 4000 }, (_, i) => wave(i) * (i < 1600 ? 1 : 0.8)), loop = sewn(samples, end, period, blend);
    expect(loop.length).toBe(end);
    expect(loop[end - 1]).toBeCloseTo(samples[end - 1 - period], 6);
    const steps = Array.from({ length: blend + 1 }, (_, k) => end - blend + k), at = (i: number): number => loop[i < end ? i : i - period];
    for (const i of steps) expect(Math.abs(at(i) - at(i - 1))).toBeLessThan(0.06);
    expect([...loop.subarray(0, end - blend)]).toEqual([...samples.subarray(0, end - blend)]);
  });

  it('sabe por dónde va después de varias vueltas', () => {
    expect(placeAfter(0.3, 5, 34, 32)).toBeCloseTo(5.3);
    expect(placeAfter(0.3, 34, 34, 32)).toBeCloseTo(2.3);
    expect(placeAfter(0.3, 34 + 64, 34, 32)).toBeCloseTo(2.3);
  });
});
