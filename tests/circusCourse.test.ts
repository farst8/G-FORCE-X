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
import { TrackClearance } from '../src/rendering/clearance';
import { FAIR_TRESTLE, createTrestle } from '../src/rendering/trestle';
import { Autopilot } from '../src/track/autopilot';
import { CIRCUS_MARKS as AT, CIRCUS_PLACES as PLACE, circusPart } from '../src/track/circusCircuit';
import { CornerLimits } from '../src/track/cornerLimits';
import { createFrame } from '../src/track/track';
import { intruders, roadSpace } from './roadSpace';

// Aquí no hay lienzos: los dibujos de las superficies dan igual, lo que se mira es dónde queda cada cosa.
vi.mock('../src/rendering/canvas', async (original) => ({ ...(await original<object>()), draw: () => new THREE.Texture() }));

const course = findCourse('circo'), road = trackOf(course), stats = computeStats(SHIPS[0], 0.5), { pits, boostPads, jumps, open, mines } = road.zones, [jump] = jumps;
const place = (mark: number): number => road.fromPlan(circusPart(mark));

/** Llega al filo de la rampa a una velocidad y vuela con las manos quietas: solo la palanca del morro. */
function fly(kmh: number, pitch: number, see: (v: Vehicle) => void = () => {}): Vehicle {
  const v = new Vehicle(road, stats), pilot = new Autopilot(road);
  v.reset(jump.lip - 400);
  v.vel.copy(v.basis.forward).scale(kmh / 21.6);
  for (let k = 0, flown = false; k < 400 && v.status === 'racing' && !(flown && !v.airborne); k++) {
    v.step({ ...pilot.drive(v), pitch: v.airborne ? pitch : 0 });
    flown ||= v.airborne;
    if (v.airborne) see(v);
  }
  return v;
}

describe('Circus Maximus', () => {
  it('es un circuito propio, con su decorado y sus récords, y en la cuarta copa', () => {
    expect(COURSES).toContain(course);
    expect(MONUMENTS[course.monument!]).toBeDefined();
    expect(COURSES.filter((c) => c.lapKey === course.lapKey || c.raceKey === course.raceKey)).toHaveLength(1);
    expect(CUPS.filter(({ courses }) => courses.includes('circo')).map(({ id }) => id)).toEqual(['fourth']);
  });

  it('solo tres turbos, y lejos unos de otros', () => {
    expect(boostPads).toHaveLength(3);
    boostPads.forEach(({ start }, i) => expect(road.wrap(boostPads[(i + 1) % 3].start - start)).toBeGreaterThan(8000));
  });

  it('tres volteretas: una sin ningún muro y dos seguidas con la energía arriba, boca abajo', () => {
    const f = createFrame();
    let flips = 0, under = false;
    for (let s = 0; s < road.length; s += 50) { const now = road.sample(s, f).basis.up.y < -0.5; if (now && !under) flips++; under = now; }
    expect(flips).toBe(3);
    expect(open.some(({ start, length, side }) => !side && start < place(AT.ring) && start + length > place(AT.ringEnd))).toBe(true);
    const aloft = pits.filter(({ start, length }) => road.sample(start + length / 2, f).basis.up.y < -0.9);
    expect(aloft).toHaveLength(2);
    // Cada tira, junto al borde al que le falta el muro.
    for (const { start, length, lateral } of aloft) expect(open.some((o) => o.side === Math.sign(lateral) && o.start < start && o.start + o.length > start + length)).toBe(true);
  });

  it('la cuesta pasa por el ojo del looping, y luego se cae todo lo subido', () => {
    const f = createFrame(), { ring } = PLACE;
    let near = Infinity, fall = Infinity;
    for (let s = place(AT.level); s < place(AT.top); s += 20) { const { pos } = road.sample(s, f); near = Math.min(near, Math.hypot(pos.x - ring.x, pos.y - PLACE.eye, pos.z - ring.z)); }
    for (let s = place(AT.brow); s < place(AT.foot); s += 20) fall = Math.min(fall, road.sample(s, f).basis.forward.y);
    expect(near).toBeLessThan(60);
    expect(Math.asin(fall) * (180 / Math.PI)).toBeLessThan(-65);
    expect(PLACE.top - road.sample(place(AT.foot), f).pos.y).toBeGreaterThan(4000);
  });

  it('el salto por los aros llega al otro lado con el morro recto o levantado, a cualquier velocidad de carrera', () => {
    for (const kmh of [700, 850, 1000, 1200, 1400]) for (const pitch of [0, 1]) {
      const v = fly(kmh, pitch);
      expect(v.status, `${kmh} km/h, morro ${pitch}`).toBe('racing');
      expect(v.s, `${kmh} km/h, morro ${pitch}`).toBeGreaterThan(jump.end);
    }
  });

  it('entre las minas de la bajada siempre queda por dónde pasar', () => {
    const f = createFrame(), rows = new Map<number, number[]>();
    for (const { s, lateral } of mines) rows.set(Math.round(s), [...(rows.get(Math.round(s)) ?? []), lateral]);
    expect(rows.size).toBe(7);
    for (const [s, row] of rows) {
      const { halfWidth } = road.sample(s, f), edges = [-halfWidth, ...row.sort((a, b) => a - b), halfWidth];
      expect(Math.max(...edges.slice(1).map((e, i) => e - edges[i]))).toBeGreaterThan(350);
    }
  });

  it.each([['nuestras', OWN_RULES], ['del original', ORIGINAL_RULES]] as const)('dos vueltas enteras, con las físicas %s', (_, rules) => {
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

  it('en Expert acaban casi todos los rivales', () => {
    const race = new Race(road, [stats], DIFFICULTIES[2], { pace: course.pace }), pilot = new Autopilot(road);
    for (let k = 0; k < 60 * 220 && !race.racers.slice(1).every((r) => r.finishSteps > 0 || !r.vehicle.present); k++) race.step([pilot.drive(race.ships[0])]);
    expect(race.racers.slice(1).filter((r) => r.finishSteps > 0).length).toBeGreaterThan(24);
  }, 90000);

  it('nada macizo se mete donde corren las naves, ni donde vuelan', () => {
    const { group, animate, contains } = MONUMENTS[course.monument!].raise(road, road.ground, () => road.ground), way = roadSpace(road);
    const flight: Vec3[] = [];
    let blocked = 0;
    for (const kmh of [700, 1000, 1300]) for (const pitch of [-0.4, 0, 1]) fly(kmh, pitch, ({ pos }) => { flight.push(new Vec3().copy(pos)); if (contains?.(pos)) blocked++; });
    expect(blocked).toBe(0);
    const near = (p: Vec3): string => (Math.abs(p.x - PLACE.hoop.x) < 1200 && Math.abs(p.z - PLACE.hoop.z) < 3000 && flight.some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 90) ? 'en vuelo' : '');
    animate(3, new THREE.PerspectiveCamera());
    group.add(createTrestle(road, new TrackClearance(road), () => road.ground, FAIR_TRESTLE));
    const { seen, inside } = intruders(group, (p) => way(p) || near(p));
    expect(seen).toBeGreaterThan(20000);
    expect(inside.slice(0, Number(process.env.MANY ?? 5))).toEqual([]);
  }, 60000);
});
