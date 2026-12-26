import { describe, expect, it } from 'vitest';
import { COURSES, trackOf } from '../src/game/courses';
import { Vec3 } from '../src/math/vec3';
import { WALL_WIDTH } from '../src/rendering/roadShape';
import { Track, createFrame } from '../src/track/track';

const STEP = 60;
/** Celdas en las que se busca, y a partir de qué distancia por la pista dos trozos son distintos. */
const CELL = 900;
const APART = 1300;
/** Lo que ocupan los muros con su talud, y hasta dónde llegan por encima y por debajo del asfalto. */
const WALL = WALL_WIDTH + 12;
const HIGH = 45;
const DEEP = 60;

/** Dónde se mete la calzada, muros incluidos, en otro trozo llano de la misma pista: en fracción de la vuelta, los dos sitios. */
function overlaps(track: Track): string[] {
  const n = Math.floor(track.length / STEP), frames = Array.from({ length: n }, (_, i) => track.sample(i * STEP, createFrame())), grid = new Map<string, number[]>(), found = new Set<string>();
  const cell = ({ x, y, z }: Vec3, dx = 0, dy = 0, dz = 0): string => `${Math.floor(x / CELL) + dx},${Math.floor(y / CELL) + dy},${Math.floor(z / CELL) + dz}`;
  frames.forEach(({ pos }, i) => { const list = grid.get(cell(pos)); if (list) list.push(i); else grid.set(cell(pos), [i]); });
  const p = new Vec3(), d = new Vec3(), around = [-1, 0, 1];
  frames.forEach((a, i) => {
    if (track.isGap(i * STEP)) return;
    for (let q = -4; q <= 4; q++) {
      Track.sectionPoint(a, (q / 4) * (a.halfWidth + (Math.abs(a.bend) < 5 ? WALL : 0)), 0, p);
      for (const dx of around) for (const dy of around) for (const dz of around) for (const j of grid.get(cell(p, dx, dy, dz)) ?? []) {
        const b = frames[j], away = Math.abs(i - j);
        if (Math.min(away, n - away) * STEP < APART || track.isGap(j * STEP) || Math.abs(b.bend) > 0.3) continue;
        d.subVectors(p, b.pos);
        const height = d.dot(b.basis.up);
        if (Math.abs(d.dot(b.basis.forward)) < STEP * 0.6 && Math.abs(d.dot(b.basis.left)) < b.halfWidth + WALL && height > -DEEP && height < HIGH) found.add(`${((i * STEP) / track.length).toFixed(3)} en ${((j * STEP) / track.length).toFixed(3)}`);
      }
    }
  });
  return [...found];
}

describe('una pista no se pisa a sí misma', () => {
  it.each(COURSES.map((course) => [course.name, course] as const))('%s', (_, course) => { expect(overlaps(trackOf(course))).toEqual([]); });
});
