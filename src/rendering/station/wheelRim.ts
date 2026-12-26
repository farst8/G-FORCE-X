import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3, clamp, lerp } from '../../math/vec3';
import { BULKHEADS, GALLERY, WHEEL, rimPart } from '../../track/starwheelCircuit';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { HAZE } from '../monuments/monument';
import { hullSkin, skinnedBox, streetSkin, towerSkin } from './skins';

const DEG = Math.PI / 180;
/** El aro está abierto por donde llega el muelle: empieza y acaba en estos ángulos, y le falta el casco en la galería. */
const HULL = { from: 5, to: 323 } as const;
/** Hasta dónde sigue la pista por el aro, y hasta dónde pasa por encima de la ciudad mientras sube al radio. */
const RIDDEN = 247;
const CLIMB = { to: 270, clear: 430 } as const;
const FLOOR = WHEEL.radius + 175;
const HALF = 1920;
/** Perfil del interior, de un lado a otro: distancia al centro de la calle y radio. */
const INSIDE = [[2230, 4900], [2370, 5380], [2270, 5880], [HALF, FLOOR], [-HALF, FLOOR], [-2270, 5880], [-2370, 5380], [-2230, 4900]] as const;
/** Y el del casco, al revés. */
const OUTSIDE = [[-2230, 4900], [-2560, 5300], [-2480, 6150], [-1820, 6720], [0, 6900], [1820, 6720], [2480, 6150], [2560, 5300], [2230, 4900]] as const;
/** Los cuartos del aro: hasta qué ángulo llegan y qué hay en ellos. */
const QUARTERS = [[BULKHEADS[0], 'dock'], [BULKHEADS[1], 'park'], [BULKHEADS[2], 'works'], [GALLERY[0], 'dock'], [GALLERY[1], 'gallery'], [HULL.to, 'town']] as const;
type Quarter = (typeof QUARTERS)[number][1];

const STEEL = 0x3a3f4c;
const DARK = 0x1c1f28;
const WHITE = 0x8e94a2;
const ORANGE = 0xb4521c;
const CYAN = 0x4fd8f0;
const AMBER = 0xffa23c;
const ROSE = 0xff4f9a;
const CARGO = [0x9a4a22, 0x2f6a78, 0x8a8f9c, 0x7a6a2c, 0x5a3448, 0x3c5a3a] as const;

/** Punto del aro: ángulo desde abajo en el sentido de la marcha, a cuánto del centro de la calle y a qué distancia del eje. */
export const rimAt = (degrees: number, z: number, r: number): Vec3 => new Vec3(Math.sin(degrees * DEG) * r, WHEEL.height - Math.cos(degrees * DEG) * r, z);
/** Hacia dónde queda delante, y hacia dónde arriba, en un ángulo del aro. */
const ahead = (degrees: number): Vec3 => new Vec3(Math.cos(degrees * DEG), Math.sin(degrees * DEG), 0);
const inward = (degrees: number): Vec3 => new Vec3(-Math.sin(degrees * DEG), Math.cos(degrees * DEG), 0);
const ASIDE = new Vec3(0, 0, 1);

const quarterAt = (degrees: number): Quarter => QUARTERS.find(([to]) => degrees < to)?.[1] ?? 'town';
const inGallery = (degrees: number): boolean => degrees > GALLERY[0] - 1 && degrees < GALLERY[1] + 1;

/** Por dónde va la pista en cada ángulo: su centro y su semiancho. Donde ya no pasa, nada. */
function roadIn(track: Track): (degrees: number) => readonly [center: number, half: number] {
  const f = createFrame();
  return (degrees) => { if (degrees > RIDDEN) return [0, -600]; track.sample(track.wrap(track.fromPlan(rimPart(degrees))), f); return [f.pos.z, f.halfWidth]; };
}

/** El aro habitado: casco, calles, torres, un parque, los talleres y las cristaleras. Nada se mete en la calzada ni en el vuelo de las naves. */
export function createRim(track: Track, time: { value: number }): { readonly group: THREE.Group; readonly beacons: readonly THREE.Vector3[] } {
  const group = new THREE.Group(), random = seededRandom(3001), road = roadIn(track), beacons: THREE.Vector3[] = [], metal = mixedMaterial(), hull = hullSkin(time), tower = towerSkin(time), street = streetSkin(time);
  metal.defines = { ...metal.defines, HAZE };
  const put = (m: MeshBuilder, material: THREE.Material, glow?: MeshBuilder): void => { if (!m.isEmpty || (glow && !glow.isEmpty)) group.add(new THREE.Mesh(m.build(glow ? { glow } : {}), material)); };

  const PIECE = 14.5;
  for (let first = HULL.from as number; first < HULL.to; first += PIECE) {
    const end = Math.min(HULL.to, first + PIECE), shell = new MeshBuilder(), ground = new MeshBuilder(), towers = new MeshBuilder(), solid = new MeshBuilder(), glow = new MeshBuilder();
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const a = lerp(first, end, i / steps), b = lerp(first, end, (i + 1) / steps), mid = (a + b) / 2;
      if (inGallery(mid)) continue;
      const long = (deg: number, r: number): number => deg * DEG * r;
      const band = (m: MeshBuilder, [z0, r0]: readonly [number, number], [z1, r1]: readonly [number, number], from: number, shift = 0): void => {
        const wide = Math.hypot(z1 - z0, r1 - r0);
        m.quad(rimAt(a, z0, r0), rimAt(b, z0, r0), rimAt(b, z1, r1), rimAt(a, z1, r1), 0xffffff, [[long(a, r0), from + shift], [long(b, r0), from + shift], [long(b, r1), from + wide + shift], [long(a, r1), from + wide + shift]]);
      };
      let from = 0;
      for (let k = 0; k + 1 < OUTSIDE.length; k++) { band(shell, OUTSIDE[k], OUTSIDE[k + 1], from); from += Math.hypot(OUTSIDE[k + 1][0] - OUTSIDE[k][0], OUTSIDE[k + 1][1] - OUTSIDE[k][1]); }
      for (let k = 0, at = 7000; k + 1 < INSIDE.length; k++) {
        if (k === 3) band(ground, INSIDE[k], INSIDE[k + 1], 0, quarterAt(mid) === 'park' ? 10000 : 0);
        else band(shell, INSIDE[k], INSIDE[k + 1], at);
        at += 900;
      }
    }
    // Cuadernas: un arco de acero por encima de la calle, con su luz, que sujeta las cristaleras.
    for (let deg = Math.ceil(first / 7.25) * 7.25; deg < end; deg += 7.25) {
      const bare = inGallery(deg), arch = Array.from({ length: 11 }, (_, k): Vec3 => { const t = (k / 10) * Math.PI; return rimAt(deg, Math.cos(t) * 2230, 4900 - Math.sin(t) * 560); });
      // Donde el tubo atraviesa la cristalera, no hay cuaderna.
      if (Math.abs(deg - 269) > 3) for (let k = 0; k < 10; k++) strut(solid, arch[k], arch[k + 1], 62, k % 5 === 0 ? ORANGE : WHITE);
      const [c, half] = road(deg), shade = quarterAt(deg) === 'park' ? 0xe8f4d8 : bare ? CYAN : Math.round(deg / 7.25) % 2 ? AMBER : CYAN;
      if (half > 0) for (const side of [1, -1]) strut(glow, rimAt(deg, c + side * 90, 4900 - 560 + 70 + (Math.abs(c) / 2230) ** 2 * 300), rimAt(deg, c + side * 330, 4900 - 560 + 82 + (Math.abs(c) / 2230) ** 2 * 300), 22, shade);
      for (const side of [1, -1]) { if (!bare) strut(glow, rimAt(deg, side * 2175, 5080), rimAt(deg, side * 2300, 5420), 20, side > 0 ? AMBER : CYAN); }
      // En la galería solo quedan el armazón y los dos largueros.
      if (bare) {
        const under = [[-2480, 5300], [-1700, 6500], [0, 6780], [1700, 6500], [2480, 5300]].map(([z, r]) => rimAt(deg, z, r));
        for (let k = 0; k + 1 < under.length; k++) strut(solid, under[k], under[k + 1], 70, STEEL);
        for (const [z, r] of [[-2300, 5000], [2300, 5000], [-1700, 6500], [1700, 6500]] as const) for (let k = 0; k < 4; k++) strut(solid, rimAt(deg + k * 1.8125, z, r), rimAt(deg + (k + 1) * 1.8125, z, r), 84, k % 2 ? STEEL : WHITE);
        if (half > 0) for (const side of [1, -1]) strut(solid, rimAt(deg, c + side * (half - 40), WHEEL.radius + 60), rimAt(deg, side * 1700, 6500), 44, STEEL);
      }
    }
    // Los dos bordes de la cristalera, corridos.
    for (let k = 0; k < 6; k++) {
      const a = lerp(first, end, k / 6), b = lerp(first, end, (k + 1) / 6);
      if (inGallery((a + b) / 2)) continue;
      for (const side of [1, -1]) { strut(solid, rimAt(a, side * 2230, 4900), rimAt(b, side * 2230, 4900), 110, WHITE); strut(glow, rimAt(a, side * 2165, 4850), rimAt(b, side * 2165, 4850), 16, side > 0 ? 0xffc61a : 0x19d3e6); }
    }

    // La ciudad, por manzanas a los dos lados de la pista.
    for (let deg = first + 1.3; deg < end - 0.6; deg += 2.92) {
      const kind = quarterAt(deg);
      if (kind === 'gallery' || inGallery(deg) || BULKHEADS.some((at) => Math.abs(deg - at) < 2.2)) continue;
      const [center, half] = road(deg), [c1, h1] = road(Math.min(RIDDEN - 1, deg + 1.8)), [c0, h0] = road(Math.max(0, deg - 1.8)), up = inward(deg), axes = [ahead(deg), up, ASIDE] as const;
      for (const side of [1, -1]) {
        const edge = half < 0 ? (deg < CLIMB.to ? CLIMB.clear : -600) : Math.max(side * center + half, deg < RIDDEN - 2 ? side * c1 + h1 : 0, side * c0 + h0);
        for (let z = edge + 250 + 40 * random(); z < HALF - 110; z += 240 + 90 * random()) {
          const near = clamp((z - edge - 200) / 900, 0, 1), at = rimAt(deg + (random() - 0.5) * 0.5, side * z, FLOOR + 4), room = 300 + 760 * near;
          if (kind === 'park') {
            if (random() < 0.62) tree(solid, at, up, 90 + 120 * random(), random);
            else if (random() < 0.35) { strut(solid, at, new Vec3().copy(at).addScaled(up, 120), 7, DARK); strut(glow, new Vec3().copy(at).addScaled(up, 120), new Vec3().copy(at).addScaled(up, 134), 18, 0xffe0a8); }
            continue;
          }
          if (kind === 'works' && random() < 0.66) { yardStuff(solid, glow, at, axes, random); continue; }
          const w = 130 + 80 * random(), d = 130 + 80 * random(), tall = room * (0.4 + 0.6 * random());
          skinnedBox(towers, at, axes, w, tall, d, Math.floor(random() * 90));
          const roof = new Vec3().copy(at).addScaled(up, tall), neon = [AMBER, CYAN, ROSE, 0xf4f0e0][Math.floor(random() * 4)];
          if (random() < 0.4) skinnedBox(towers, roof, axes, w * 0.55, tall * 0.28, d * 0.55, Math.floor(random() * 90));
          if (random() < 0.5) for (const e of [-1, 1]) strut(glow, new Vec3().copy(roof).addScaled(ASIDE, (e * d) / 2).addScaled(axes[0], -w / 2), new Vec3().copy(roof).addScaled(ASIDE, (e * d) / 2).addScaled(axes[0], w / 2), 7, neon);
          else if (random() < 0.5) { const face = new Vec3().copy(at).addScaled(ASIDE, -side * (d / 2 + 8)).addScaled(axes[0], (random() - 0.5) * w * 0.6); strut(glow, new Vec3().copy(face).addScaled(up, tall * 0.3), new Vec3().copy(face).addScaled(up, tall * 0.9), 15, neon); }
        }
      }
    }
    put(shell, hull);
    put(ground, street);
    put(towers, tower);
    put(solid, metal, glow);
  }

  // Los mamparos: un marco grueso por el que pasa la pista, atado al arco maestro. Entre medias no hay nada, para que se vea la ciudad subir.
  const frame = new MeshBuilder(), lamp = new MeshBuilder();
  for (const deg of [HULL.from, ...BULKHEADS, GALLERY[0] - 1, GALLERY[1] + 1]) {
    const [center, half] = road(deg), sides = 30, thick = 0.75;
    const door = (k: number, extra: number): readonly [number, number] => { const t = (k / sides) * Math.PI, c = Math.cos(t), s = Math.sin(t); return [center + Math.sign(c) * Math.abs(c) ** 0.42 * (half + 170 + extra), FLOOR - Math.abs(s) ** 0.42 * (790 + extra)]; };
    const arch = (k: number): readonly [number, number] => { const t = (k / sides) * Math.PI, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * 2260, FLOOR - Math.abs(s) ** 0.55 * (FLOOR - 4420)]; };
    for (let k = 0; k < sides; k++) {
      const [d0, d1, e0, e1] = [door(k, 0), door(k + 1, 0), door(k, 130), door(k + 1, 130)], tone = k % 4 < 2 ? ORANGE : DARK;
      for (const way of [-1, 1]) {
        const at = deg + way * thick, q = [rimAt(at, ...e0), rimAt(at, ...e1), rimAt(at, ...d1), rimAt(at, ...d0)] as const;
        if (way < 0) frame.quad(q[0], q[3], q[2], q[1], tone); else frame.quad(q[0], q[1], q[2], q[3], tone);
        strut(lamp, rimAt(at + way * 0.05, ...d0), rimAt(at + way * 0.05, ...d1), 24, way < 0 ? (k % 2 ? AMBER : 0xffe0b0) : CYAN);
      }
      frame.quad(rimAt(deg - thick, ...d0), rimAt(deg + thick, ...d0), rimAt(deg + thick, ...d1), rimAt(deg - thick, ...d1), DARK);
      frame.quad(rimAt(deg + thick, ...e0), rimAt(deg - thick, ...e0), rimAt(deg - thick, ...e1), rimAt(deg + thick, ...e1), STEEL);
      strut(frame, rimAt(deg, ...arch(k)), rimAt(deg, ...arch(k + 1)), 150, k % 5 ? WHITE : ORANGE);
    }
    for (const k of [4, 9, 15, 21, 26]) strut(frame, rimAt(deg, ...door(k, 60)), rimAt(deg, ...arch(k)), 64, WHITE);
    beacons.push(...[1, -1].map((side) => { const p = rimAt(deg, side * 2230, 4780); return new THREE.Vector3(p.x, p.y, p.z); }));
  }
  put(frame, metal, lamp);

  // El trozo que falta por cerrar, encima del muelle: dos raíles con su celosía, muy a los lados de la pista.
  const gap = new MeshBuilder(), gapLight = new MeshBuilder();
  for (const side of [1, -1]) for (let deg = HULL.to; deg < HULL.from + 360 - 0.1; deg += 2.125) {
    const next = Math.min(HULL.from + 360, deg + 2.125), odd = Math.round(deg / 2.125) % 2 === 0, [r0, r1] = odd ? [5300, 6350] : [6350, 5300];
    for (const r of [5300, 6350]) strut(gap, rimAt(deg, side * 2380, r), rimAt(next, side * 2380, r), 96, WHITE);
    strut(gap, rimAt(deg, side * 2380, r0), rimAt(next, side * 2380, r1), 48, STEEL);
    if (odd) strut(gapLight, rimAt(deg, side * 2318, 5300), rimAt(deg, side * 2318, 5420), 24, AMBER);
  }
  put(gap, metal, gapLight);
  return { group, beacons };
}

/** Árbol del parque: tronco y dos copas de pocas caras. */
function tree(m: MeshBuilder, at: Vec3, up: Vec3, size: number, random: () => number): void {
  const east = new Vec3().crossVectors(up, ASIDE).normalize(), tone = [0x2c5a2e, 0x3a6e34, 0x24503a, 0x4a6e2a][Math.floor(random() * 4)], p = (h: number, a = 0, r = 0): Vec3 => new Vec3().copy(at).addScaled(up, h).addScaled(east, Math.cos(a) * r).addScaled(ASIDE, Math.sin(a) * r);
  strut(m, at, p(size * 0.6), size * 0.09, 0x4a3828);
  for (const [low, high, wide] of [[0.38, 1.05, 0.46], [0.75, 1.42, 0.32]] as const) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + low * 3, b = ((k + 1) / 6) * Math.PI * 2 + low * 3, belly = lerp(low, high, 0.42) * size;
    m.tri(p(high * size), p(belly, a, wide * size), p(belly, b, wide * size), tone);
    m.tri(p(low * size), p(belly, b, wide * size), p(belly, a, wide * size), 0x1c3a22);
  }
}

/** Lo que se amontona en los talleres: contenedores, depósitos y brazos de carga. */
function yardStuff(m: MeshBuilder, glow: MeshBuilder, at: Vec3, [along, up, aside]: readonly [Vec3, Vec3, Vec3], random: () => number): void {
  const p = (x: number, y: number, z: number): Vec3 => new Vec3().copy(at).addScaled(along, x).addScaled(up, y).addScaled(aside, z), roll = random();
  if (roll < 0.55) {
    const long = 170, high = 52, deep = 56;
    for (let level = 0; level < 1 + Math.floor(random() * 5); level++) for (const z of [-34, 34]) if (random() < 0.86) m.box((i, j, k) => p((i - 0.5) * long, level * (high + 2) + j * high, z + (k - 0.5) * deep), CARGO[Math.floor(random() * CARGO.length)]);
  } else if (roll < 0.82) {
    const r = 62 + 30 * random(), tall = 170 + 190 * random(), side = (k: number, h: number, s = 1): Vec3 => p(Math.cos((k / 10) * Math.PI * 2) * r * s, h, -Math.sin((k / 10) * Math.PI * 2) * r * s);
    for (let k = 0; k < 10; k++) { m.quad(side(k, 0), side(k + 1, 0), side(k + 1, tall), side(k, tall), k % 5 ? WHITE : STEEL); m.quad(side(k, tall), side(k + 1, tall), side(k + 1, tall + r * 0.5, 0.5), side(k, tall + r * 0.5, 0.5), STEEL); m.tri(side(k, tall + r * 0.5, 0.5), side(k + 1, tall + r * 0.5, 0.5), p(0, tall + r * 0.6, 0), DARK); }
    for (let k = 0; k < 10; k += 2) strut(glow, side(k + 0.1, tall * 0.7, 1.04), side(k + 0.9, tall * 0.7, 1.04), 7, ORANGE);
  } else {
    const tall = 330 + 160 * random(), reach = 190 + 90 * random();
    strut(m, p(0, 0, 0), p(0, tall, 0), 34, ORANGE); strut(m, p(0, tall, 0), p(reach, tall + 60, 0), 26, ORANGE); strut(m, p(reach, tall + 60, 0), p(reach * 1.2, tall * 0.55, 0), 18, STEEL); strut(m, p(-90, tall - 30, 0), p(0, tall, 0), 40, DARK);
    strut(glow, p(reach * 1.2, tall * 0.55 - 12, 0), p(reach * 1.2, tall * 0.55, 0), 26, 0xfff0d0);
  }
}
