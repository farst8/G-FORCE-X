import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { COURSES, findCourse, trackOf } from '../src/game/courses';
import { CUPS } from '../src/game/cups';
import { Vec3 } from '../src/math/vec3';
import { computeStats } from '../src/physics/machine';
import { ORIGINAL_RULES, OWN_RULES } from '../src/physics/rules';
import { Vehicle } from '../src/physics/vehicle';
import { DIFFICULTIES } from '../src/race/difficulty';
import { Race } from '../src/race/race';
import { SHIPS } from '../src/race/roster';
import { MONUMENTS } from '../src/rendering/monuments';
import { Autopilot } from '../src/track/autopilot';
import { CornerLimits } from '../src/track/cornerLimits';
import { BODY, alongPlan } from '../src/track/leviathanCircuit';
import { BULKHEADS, HANGAR, STARWHEEL_MARKS, WHEEL, rimPart, wheelPart } from '../src/track/starwheelCircuit';
import type { Track, TrackFrame } from '../src/track/track';
import { createFrame } from '../src/track/track';

// Aquí no hay lienzos: los dibujos de las superficies dan igual, lo que se mira es dónde queda cada cosa.
vi.mock('../src/rendering/canvas', async (original) => ({ ...(await original<object>()), draw: () => new THREE.Texture() }));

const IDS = ['leviatan', 'rueda'] as const;
type Id = (typeof IDS)[number];
const track = (id: Id): Track => trackOf(findCourse(id)), f = createFrame(), stats = computeStats(SHIPS[0], 0.5);
const along = <T>(road: Track, see: (at: TrackFrame, s: number) => T, step = 50): T[] => Array.from({ length: Math.floor(road.length / step) }, (_, i) => see(road.sample(i * step, f), i * step));

describe('el esqueleto y la estación', () => {
  it('son dos circuitos más, con su decorado y fuera de las copas', () => {
    for (const id of IDS) {
      const course = findCourse(id), own = COURSES.find((c) => c.id === id);
      expect(own).toBe(course);
      expect(MONUMENTS[course.monument!]).toBeDefined();
      expect(CUPS.some(({ courses }) => (courses as readonly string[]).includes(id))).toBe(false);
    }
  });

  it('Leviathan Bones: por encima del espinazo sin muros, y de vuelta por debajo, entre las costillas', () => {
    const road = track('leviatan'), at = (plan: number): TrackFrame => road.sample(road.fromPlan(alongPlan(plan)), createFrame());
    const over = at((BODY.hips + BODY.chest) / 2);
    expect(over.bend).toBeLessThan(-1.2);
    expect(road.isOpen(road.fromPlan(alongPlan(25000)))).toBe(true);
    // Lo que se corre por el lomo se vuelve a correr por debajo, a la altura del vientre.
    const under = along(road, ({ pos: { x, y, z } }) => ({ far: Math.hypot(x - over.pos.x, z - over.pos.z), y })).filter(({ far, y }) => far < 900 && y < over.pos.y - 1500);
    expect(under.length).toBeGreaterThan(10);
    // Por la boca se salta: el único hueco sin pista detrás empieza en el filo de la mandíbula.
    const [gap] = road.zones.gaps;
    expect(Math.abs(gap.start - road.fromPlan(alongPlan(BODY.lip)))).toBeLessThan(500);
    expect(road.zones.pits).toHaveLength(2);
  });

  it('Starwheel: por dentro del aro hasta ponerse boca abajo, y por fuera del eje', () => {
    const road = track('rueda'), at = (part: number): TrackFrame => road.sample(road.fromPlan(part), createFrame());
    // En el aro, arriba es siempre hacia el eje.
    for (const degrees of [30, 90, 150, 180, 220]) {
      const { pos, basis: { up } } = at(rimPart(degrees)), y = WHEEL.height - pos.y, r = Math.hypot(pos.x, y);
      expect(r, `radio a ${degrees}°`).toBeCloseTo(WHEEL.radius, -2);
      expect(up.x * (-pos.x / r) + up.y * (y / r), `arriba a ${degrees}°`).toBeGreaterThan(0.99);
    }
    expect(at(rimPart(180)).basis.up.y).toBeLessThan(-0.98);
    expect([190, 208, 232, 244].map((degrees) => road.isOpen(road.fromPlan(rimPart(degrees))))).toEqual([false, true, true, false]);
    for (const degrees of BULKHEADS) expect(at(rimPart(degrees)).halfWidth).toBeLessThan(300);
    expect(at(wheelPart(STARWHEEL_MARKS.axle + 4500)).bend).toBeCloseTo(-Math.PI * 2, 2);
    // El picado baja lo que mide el radio de la rueda, y luego se salta el hangar.
    expect(at(wheelPart(STARWHEEL_MARKS.dive)).pos.y - at(wheelPart(STARWHEEL_MARKS.foot)).pos.y).toBeGreaterThan(WHEEL.radius * 0.95);
    const [gap] = road.zones.gaps;
    expect(Math.abs(gap.start - road.fromPlan(wheelPart(HANGAR)))).toBeLessThan(500);
    expect(road.zones.pits).toHaveLength(4);
  });
});

describe('se pueden correr', () => {
  it.each(IDS.flatMap((id) => [[id, 'nuestras', OWN_RULES], [id, 'del original', ORIGINAL_RULES]] as const))('%s, dos vueltas con las físicas %s', (id, _, rules) => {
    const road = track(id), v = new Vehicle(road, stats, rules), pilot = new Autopilot(road), limits = new CornerLimits(road);
    v.reset(0);
    let done = 0, last = v.s, k = 0;
    while (done < road.length * 2 && k++ < 9000 && v.status === 'racing') {
      v.step(pilot.drive(v, 0, limits.at(v.s) * 21.6 * 1.05));
      done += ((v.s - last + road.length * 1.5) % road.length) - road.length / 2;
      last = v.s;
    }
    expect([v.status, done >= road.length * 2]).toEqual(['racing', true]);
  });

  // El salto se tiene que pasar sin saberse el truco: palanca recta y sin turbos.
  it.each(IDS)('%s: el salto se pasa con el morro recto, deprisa o despacio', (id) => {
    const road = track(id), [gap] = road.zones.gaps;
    for (const kmh of [760, 900, 1050, 1200]) {
      const v = new Vehicle(road, stats), pilot = new Autopilot(road);
      v.reset(gap.start - 700);
      const { basis: { forward } } = road.sample(v.s, f), speed = kmh / 21.6;
      v.vel.set(forward.x * speed, forward.y * speed, forward.z * speed);
      for (let k = 0; k < 60 * 9 && v.status === 'racing'; k++) v.step({ ...pilot.drive(v), pitch: 0 });
      expect(v.status, `${kmh} km/h`).toBe('racing');
      expect(road.wrap(v.s - gap.start), `${kmh} km/h`).toBeGreaterThan(gap.length);
    }
  });

  it.each(IDS)('%s: en Expert acaban casi todos los rivales', (id) => {
    const road = track(id), race = new Race(road, [stats], DIFFICULTIES[2], { pace: findCourse(id).pace }), pilot = new Autopilot(road);
    for (let k = 0; k < 60 * 200 && !race.racers.slice(1).every((r) => r.finishSteps > 0 || !r.vehicle.present); k++) race.step([pilot.drive(race.ships[0])]);
    expect(race.racers.slice(1).filter((r) => r.finishSteps > 0).length).toBeGreaterThan(24);
  }, 40000);
});

/** Dice si un punto está donde corren las naves: sobre el asfalto, siguiendo su forma, hasta bastante por encima de ellas. */
function roadSpace(road: Track): (p: Vec3) => string {
  const CELL = 500, STEP = 50, ROOM = 200, UNDER = 165, cells = new Map<string, number[]>(), frames: TrackFrame[] = [], spot = new Vehicle(road, stats).surface;
  for (let i = 0; i * STEP < road.length; i++) {
    const { pos, halfWidth } = frames[i] = road.sample(i * STEP, createFrame()), r = halfWidth + 100, to = (v: number): number => Math.floor(v / CELL);
    for (let x = to(pos.x - r); x <= to(pos.x + r); x++) for (let z = to(pos.z - r); z <= to(pos.z + r); z++) { const key = `${x},${z}`; cells.get(key)?.push(i) ?? cells.set(key, [i]); }
  }
  return (p) => {
    for (const i of cells.get(`${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`) ?? []) {
      const { pos, halfWidth, basis: { forward } } = frames[i], dx = p.x - pos.x, dy = p.y - pos.y, dz = p.z - pos.z;
      if (dx * dx + dy * dy + dz * dz > (halfWidth + 60) ** 2 + 300 * 300 || Math.abs(dx * forward.x + dy * forward.y + dz * forward.z) > 30) continue;
      const { s, lateral, halfWidth: half, height, bend } = road.locate(p, i * STEP, spot);
      // Dentro de un tubo, hasta su centro; alrededor de un cilindro, lo que ocupan la nave y la cámara.
      if (Math.abs(road.wrap(s - i * STEP + 200) - 200) < 100 && Math.abs(lateral) < half - 4 && height > 4 && height < (bend > 5 ? half / Math.PI : bend < -5 ? UNDER : ROOM)) return `${(s / road.length).toFixed(3)} a ${Math.round(lateral)}, ${Math.round(height)}`;
    }
    return '';
  };
}

describe('lo construido', () => {
  it.each(IDS)('%s: nada se mete en el hueco por el que corren las naves, y todo está en su sitio', (id) => {
    const road = track(id), blocks = roadSpace(road), { group } = MONUMENTS[findCourse(id).monument!].raise(road, road.ground, () => road.ground);
    const p = new Vec3(), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    let seen = 0;
    const inside: string[] = [];
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).transparent) return;
      const geometry = o.geometry as THREE.BufferGeometry, place = geometry.getAttribute('position') as THREE.BufferAttribute, index = geometry.index, corner = (v: THREE.Vector3, i: number): THREE.Vector3 => v.fromBufferAttribute(place, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      for (let i = 0; i < (index ? index.count : place.count); i += 3) {
        corner(a, i); corner(b, i + 1); corner(c, i + 2);
        const n = Math.min(24, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 110)));
        for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) {
          const u = j / n, v = k / n, w = 1 - u - v, where = blocks(p.set(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w));
          seen++;
          if (!Number.isFinite(p.x + p.y + p.z)) inside.push('un punto sin sitio');
          else if (where) inside.push(`${o.name || geometry.name} ${where}`);
        }
      }
    });
    expect(seen).toBeGreaterThan(50000);
    expect([...new Set(inside)].slice(0, Number(process.env.MANY ?? 5))).toEqual([]);
  }, 60000);
});
