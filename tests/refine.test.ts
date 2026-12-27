import { describe, expect, it } from 'vitest';
import { ShipBuilder, v, withDetail } from '../src/rendering/ships/shipBuilder';
import type { Panel } from '../src/rendering/ships/refine';
import { refine } from '../src/rendering/ships/refine';

type Triangle = { points: number[]; normals: number[]; quad: number };

function run(make: (b: ShipBuilder) => void): { triangles: Triangle[]; panels: Panel[] } {
  const b = new ShipBuilder(), triangles: Triangle[] = [];
  make(b);
  const panels = refine(b.mesh.soup, (points, normals, quad) => triangles.push({ points: [...points], normals: [...normals], quad }));
  return { triangles, panels };
}

/** Superficie de los triángulos que miran hacia ese lado. */
const facing = (triangles: Triangle[], axis: number, sign: number): number => triangles.reduce((sum, { points: p }) => {
  const u = [0, 1, 2].map((k) => p[3 + k] - p[k]), w = [0, 1, 2].map((k) => p[6 + k] - p[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...n);
  return size > 0 && (n[axis] / size) * sign > 0.999 ? sum + size / 2 : sum;
}, 0);

describe('acabado fino de las naves', () => {
  it('redondea los cantos de una caja sin sacar nada de su sitio', () => {
    const { triangles } = run((b) => b.box(0, 0, 0, 10, 6, 14, 0xff0000));
    // Seis caras, doce cantos y ocho esquinas.
    expect(triangles.length).toBeGreaterThan(12 + 24);
    for (const { points } of triangles) points.forEach((value, i) => expect(Math.abs(value)).toBeLessThanOrEqual([5, 3, 7][i % 3] + 1e-9));
    for (const [axis, area] of [[0, 84], [1, 140], [2, 60]]) for (const sign of [1, -1]) {
      const left = facing(triangles, axis, sign);
      expect(left).toBeLessThan(area);
      expect(left).toBeGreaterThan(area * 0.75);
    }
  });

  it('no deja rendijas: cada arista de una caja la comparten dos triángulos', () => {
    const { triangles } = run((b) => b.box(0, 0, 0, 10, 6, 14, 0xff0000)), edges = new Map<string, number>();
    const key = (p: number[], i: number): string => [0, 1, 2].map((k) => p[i * 3 + k].toFixed(4).replace('-0.0000', '0.0000')).join();
    for (const { points } of triangles) for (let i = 0; i < 3; i++) {
      const name = [key(points, i), key(points, (i + 1) % 3)].sort().join('|');
      edges.set(name, (edges.get(name) ?? 0) + 1);
    }
    expect([...new Set(edges.values())]).toEqual([2]);
  });

  it('una vuelta suave comparte la luz entre sus planchas', () => {
    const { triangles } = run((b) => b.turned(0, 0, [[0, 5], [10, 5]], 24, () => 0xffffff, false));
    // Cada vértice lleva la normal del cilindro, no la de su cara.
    for (const { points: p, normals: n } of triangles) for (let i = 0; i < 9; i += 3) {
      const size = Math.hypot(p[i], p[i + 1]);
      expect(Math.abs((p[i] * n[i] + p[i + 1] * n[i + 1]) / size)).toBeGreaterThan(0.999);
    }
  });

  it('las piezas en relieve no pisan lo pintado', () => {
    const paint = 0x00ff00, build = (painted: boolean) => withDetail(true, () => {
      const b = new ShipBuilder();
      b.box(0, 0, 0, 20, 2, 30, 0xff0000);
      if (painted) b.quad(v(-9, 1.14, -14), v(-9, 1.14, 14), v(9, 1.14, 14), v(9, 1.14, -14), paint);
      return b.finish();
    });
    const top = (painted: boolean): number => {
      const g = build(painted), p = g.getAttribute('position'), c = g.getAttribute('color');
      let count = 0;
      // Rojo por encima de la tapa: piezas puestas sobre la plancha.
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.1 && Math.abs(p.getX(i)) < 8 && Math.abs(p.getZ(i)) < 13 && c.getX(i) > c.getY(i)) count++;
      return count;
    };
    expect(top(false)).toBeGreaterThan(0);
    expect(top(true)).toBe(0);
  });
});
