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
import type { Corner } from '../src/track/circuitBuilder';
import { DRAGON_CIRCUIT, DRAGON_PLACES } from '../src/track/dragonCircuit';
import { LeapPilot } from '../src/track/leapPilot';
import { createFrame } from '../src/track/track';
import { intruders, roadSpace } from './roadSpace';

// Aquí no hay lienzos: los dibujos de las superficies dan igual, lo que se mira es dónde queda cada cosa.
vi.mock('../src/rendering/canvas', async (original) => ({ ...(await original<object>()), draw: () => new THREE.Texture() }));

const course = findCourse('dragon'), road = trackOf(course), stats = computeStats(SHIPS[0], 0.5), { leaps, pits, boostPads } = road.zones;
const [STEP, FIRST, SECOND, THIRD, BACK, FAST, DOOR] = [0, 1, 2, 3, 4, 5, 6];
/** Lo que se adelanta por la pista desde una banda hasta un sitio. */
const ahead = (band: number, s: number): number => road.wrap(s - leaps[band].start);

/** Pisa una banda a una velocidad. Sin piloto, manos quietas: solo la palanca del morro. */
function leap(band: number, kmh: number, pitch: number | 'aim', see: (v: Vehicle) => void = () => {}): Vehicle {
  const zone = leaps[band], v = new Vehicle(road, stats), pilot = new Autopilot(road), aim = new LeapPilot(road), lane = LeapPilot.lane(zone);
  v.reset(road.wrap(zone.start - 520), lane);
  v.vel.copy(v.basis.forward).scale(kmh / 21.6);
  for (let k = 0, flown = false; k < 500 && v.status === 'racing' && !(flown && !v.leaping); k++) {
    const input = pilot.drive(v, lane, Infinity, true);
    if (pitch === 'aim') aim.steer(v, zone, zone.landing!, input);
    v.step(pitch === 'aim' ? input : { ...input, accelerate: true, steer: 0, strafeLeft: false, strafeRight: false, pitch: v.leaping ? pitch : 0 });
    flown ||= v.leaping;
    if (v.leaping) see(v);
  }
  return v;
}

describe('Dragon Gate', () => {
  it('es un circuito propio, con su decorado y sus récords, y en la cuarta copa', () => {
    expect(COURSES).toContain(course);
    expect(MONUMENTS[course.monument!]).toBeDefined();
    expect(COURSES.filter((c) => c.lapKey === course.lapKey || c.raceKey === course.raceKey)).toHaveLength(1);
    expect(CUPS.filter(({ courses }) => courses.includes('dragon')).map(({ id }) => id)).toEqual(['fourth']);
  });

  it('todo llano y a escuadra', () => {
    const f = createFrame();
    let straight = 0, steps = 0;
    for (let s = 0; s < road.length; s += 50, steps++) {
      const { pos, basis: { up, forward } } = road.sample(s, f);
      expect(Math.abs(pos.y - DRAGON_PLACES.level)).toBeLessThan(0.5);
      expect(up.y).toBeGreaterThan(0.9999);
      if (Math.max(Math.abs(forward.x), Math.abs(forward.z)) > 0.999) straight++;
    }
    expect(straight / steps).toBeGreaterThan(0.6);
    const corners = DRAGON_CIRCUIT.corners as readonly Corner[];
    corners.forEach(({ x, z }, i) => { const { x: px, z: pz } = corners.at(i - 1)!; expect(Math.min(Math.abs(x - px), Math.abs(z - pz))).toBe(0); });
  });

  it('cada banda ocupa un lado y deja sitio de sobra para no pisarla', () => {
    expect(leaps).toHaveLength(7);
    for (const { start, lateral, halfWidth } of leaps) {
      expect(road.sample(start, createFrame()).halfWidth + Math.abs(lateral) - halfWidth).toBeGreaterThan(220);
    }
  });

  it('las almenas se saltan de una en una con las manos quietas', () => {
    for (const [band, next] of [[FIRST, SECOND], [SECOND, THIRD], [THIRD, BACK]]) for (const [kmh, pitch] of [[700, 0], [900, 0], [1100, -0.5], [1300, -1]] as const) {
      const v = leap(band, kmh, pitch), far = ahead(band, v.s);
      expect(v.status, `banda ${band} a ${kmh}`).toBe('racing');
      expect(far, `banda ${band} a ${kmh}`).toBeGreaterThan(2500);
      expect(far, `banda ${band} a ${kmh}`).toBeLessThan(ahead(band, leaps[next].start) + 1500);
    }
  });

  it('a más de 1.200 se saltan dos almenas de golpe', () => {
    for (const [band, over] of [[FIRST, SECOND], [SECOND, THIRD]]) for (const kmh of [1200, 1300]) {
      const v = leap(band, kmh, 0);
      expect(v.status, `banda ${band} a ${kmh}`).toBe('racing');
      expect(ahead(band, v.s), `banda ${band} a ${kmh}`).toBeGreaterThan(ahead(band, leaps[over].start) + 2500);
    }
  });

  it('la puerta se cruza volando, y quien la cruza se queda sin la recarga del rodeo', () => {
    for (const kmh of [900, 1000, 1100]) {
      const v = leap(DOOR, kmh, 0), far = ahead(DOOR, v.s), skipped = pits.filter(({ start, length }) => ahead(DOOR, start + length) < far);
      expect(v.status, `${kmh} km/h`).toBe('racing');
      expect(skipped, `${kmh} km/h`).toHaveLength(6);
    }
    expect(boostPads.filter(({ start }) => ahead(DOOR, start) > road.length - 3000)).toHaveLength(2);
  });

  it('los dos quiebros se cortan apuntando a la recta de después', () => {
    for (const band of [STEP, BACK]) for (const kmh of [700, 900, 1100]) {
      const v = leap(band, kmh, 'aim');
      expect(v.status, `banda ${band} a ${kmh}`).toBe('racing');
      expect(ahead(band, v.s), `banda ${band} a ${kmh}`).toBeGreaterThan(2500);
    }
    expect(leaps[FAST].landing).toBeNull();
  });

  it.each([['nuestras', OWN_RULES], ['del original', ORIGINAL_RULES]] as const)('dos vueltas sin saltar, con las físicas %s', (_, rules) => {
    const v = new Vehicle(road, stats, rules), pilot = new Autopilot(road), limits = new CornerLimits(road);
    v.reset(0);
    let done = 0, last = v.s;
    for (let k = 0; done < road.length * 2 && k < 9000 && v.status === 'racing'; k++) {
      v.step(pilot.drive(v, 0, limits.at(v.s) * 21.6 * 1.05));
      done += ((v.s - last + road.length * 1.5) % road.length) - road.length / 2;
      last = v.s;
    }
    expect([v.status, done >= road.length * 2]).toEqual(['racing', true]);
  });

  it('en Expert acaban casi todos los rivales, y usan los atajos', () => {
    const race = new Race(road, [stats], DIFFICULTIES[2], { pace: course.pace }), pilot = new Autopilot(road), used = new Set<number>();
    for (let k = 0; k < 60 * 220 && !race.racers.slice(1).every((r) => r.finishSteps > 0 || !r.vehicle.present); k++) {
      race.step([pilot.drive(race.ships[0])]);
      race.ships.forEach((ship, i) => { if (i && ship.leaping) used.add(i); });
    }
    expect(race.racers.slice(1).filter((r) => r.finishSteps > 0).length).toBeGreaterThan(22);
    expect(used.size).toBeGreaterThan(10);
  }, 90000);

  it('nada macizo se mete donde corren las naves, ni donde vuelan', () => {
    const { group, animate, contains } = MONUMENTS[course.monument!].raise(road, road.ground, () => road.ground), way = roadSpace(road);
    const CELL = 200, REACH = 90, sky = new Map<string, Vec3[]>(), key = (x: number, y: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
    let blocked = 0;
    for (const [band, speeds] of [[STEP, [700, 1000]], [FIRST, [700, 1000, 1300]], [SECOND, [700, 1000, 1300]], [THIRD, [700, 1000, 1300]], [BACK, [700, 1000]], [FAST, [700, 1000, 1300]], [DOOR, [900, 1100, 1300]]] as const) {
      for (const kmh of speeds) for (const pitch of band === STEP || band === BACK ? ['aim' as const] : [0, -1]) leap(band, kmh, pitch, ({ pos }) => {
        const p = new Vec3().copy(pos), at = key(p.x, p.y, p.z);
        sky.get(at)?.push(p) ?? sky.set(at, [p]);
        if (contains?.(pos)) blocked++;
      });
    }
    expect(blocked).toBe(0);
    const near = (p: Vec3): string => {
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const dz of [-1, 0, 1]) for (const q of sky.get(key(p.x + dx * CELL, p.y + dy * CELL, p.z + dz * CELL)) ?? []) if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < REACH) return `en vuelo, ${Math.round(q.x)} ${Math.round(q.y)} ${Math.round(q.z)}`;
      return '';
    };
    animate(3, new THREE.PerspectiveCamera());
    const { seen, inside } = intruders(group, (p) => way(p) || near(p));
    expect(seen).toBeGreaterThan(20000);
    expect(inside.slice(0, Number(process.env.MANY ?? 5))).toEqual([]);
  }, 60000);
});
