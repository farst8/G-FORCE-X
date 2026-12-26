import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3, lerp } from '../../math/vec3';
import { HANGAR, WHEEL, wheelPart } from '../../track/starwheelCircuit';
import type { Track } from '../../track/track';
import { createFrame } from '../../track/track';
import { strut } from '../islands';
import { MeshBuilder, mixedMaterial } from '../meshBuilder';
import { HAZE } from '../monuments/monument';
import { hullSkin, skinnedBox } from './skins';

const STEEL = 0x3a3f4c;
const DARK = 0x1c1f28;
const WHITE = 0x8e94a2;
const ORANGE = 0xb4521c;
const CYAN = 0x4fd8f0;
const AMBER = 0xffa23c;
const CARGO = [0x9a4a22, 0x2f6a78, 0x8a8f9c, 0x7a6a2c, 0x5a3448, 0x3c5a3a] as const;

/** El hangar que se salta: hasta dónde llega por delante y por detrás del filo, y su sección. */
const BAY = { before: 900, after: 2500, half: 980, low: -760, high: 900, ribs: 9 } as const;
/** Cargueros amarrados: sitio, rumbo en planta y tamaño. */
const DOCKED = [[-17300, 250, -8600, Math.PI / 2, 1.25], [-10300, -650, -7200, -Math.PI / 2, 0.95], [4700, 6500, -13300, Math.PI, 1.3], [-22500, 2600, 3800, 0.35, 1.7], [9500, -2300, -8200, 1.9, 1.5]] as const;
/** Naves de servicio que dan vueltas a la rueda: cuántas y a qué distancia del eje. */
const SHUTTLES = 26;
const LANES = [7450, 7900, 8500] as const;

/** Carguero: quilla con la carga a la vista, puente arriba y cuatro toberas encendidas. */
function freighter(solid: MeshBuilder, glow: MeshBuilder, shell: MeshBuilder, [x, y, z, turn, size]: (typeof DOCKED)[number], random: () => number): void {
  const along = new Vec3(Math.cos(turn), 0, Math.sin(turn)), aside = new Vec3(-Math.sin(turn), 0, Math.cos(turn)), up = new Vec3(0, 1, 0), p = (a: number, h: number, l: number): Vec3 => new Vec3(x, y, z).addScaled(along, a * size).addScaled(up, h * size).addScaled(aside, l * size), axes = [along, up, aside] as const;
  skinnedBox(shell, p(-150, -110, 0), axes, 2500 * size, 220 * size, 260 * size, 11);
  skinnedBox(shell, p(-1180, -190, 0), axes, 560 * size, 460 * size, 620 * size, 23);
  skinnedBox(shell, p(-1120, 270, 0), axes, 240 * size, 240 * size, 340 * size, 31);
  skinnedBox(shell, p(1240, -150, 0), axes, 420 * size, 300 * size, 460 * size, 47);
  strut(glow, p(-1000, 420, -170), p(-1000, 420, 170), 26 * size, 0xffe0b0);
  strut(solid, p(-1120, 500, 0), p(-1120, 760, 0), 18 * size, STEEL);
  strut(glow, p(-1120, 755, 0), p(-1120, 785, 0), 30 * size, 0xff4a32);
  for (let k = 0; k < 9; k++) for (const l of [-1, 1]) for (let level = 0; level < 2; level++) if (random() < 0.85) {
    const a = lerp(-780, 920, k / 8);
    solid.box((i, j, n) => p(a + (i - 0.5) * 196, 116 + level * 104 + j * 98, l * 118 + (n - 0.5) * 200), CARGO[Math.floor(random() * CARGO.length)]);
  }
  for (const h of [-60, 130]) for (const l of [-160, 160]) {
    const ring = (i: number, r: number, a: number): Vec3 => p(a, h + Math.sin((i / 10) * Math.PI * 2) * r, l + Math.cos((i / 10) * Math.PI * 2) * r);
    for (let i = 0; i < 10; i++) { solid.quad(ring(i, 88, -1460), ring(i + 1, 88, -1460), ring(i + 1, 96, -1640), ring(i, 96, -1640), DARK); solid.quad(ring(i + 1, 88, -1460), ring(i, 88, -1460), ring(i, 96, -1640), ring(i + 1, 96, -1640), DARK); glow.tri(ring(i, 84, -1600), ring(i + 1, 84, -1600), p(-1600, h, l), 0x6fd0ff); glow.tri(ring(i + 1, 84, -1600), ring(i, 84, -1600), p(-1600, h, l), 0x6fd0ff); }
  }
}

/** El hangar abierto del patio, los cargueros amarrados y el tráfico que da vueltas a la rueda. */
export function createShipyard(track: Track, time: { value: number }): { readonly group: THREE.Group; animate(seconds: number): void } {
  const group = new THREE.Group(), random = seededRandom(4111), solid = new MeshBuilder(), glow = new MeshBuilder(), shell = new MeshBuilder(), metal = mixedMaterial(), f = createFrame();
  metal.defines = { ...metal.defines, HAZE };
  track.sample(track.wrap(track.fromPlan(wheelPart(HANGAR))), f);
  const { pos } = f, along = new Vec3().copy(f.basis.forward), aside = new Vec3().copy(f.basis.left), up = new Vec3(0, 1, 0), base = new Vec3().copy(pos), p = (a: number, [l, h]: readonly [number, number], k = 1): Vec3 => new Vec3().copy(base).addScaled(along, a).addScaled(aside, l * k).addScaled(up, h * k);
  const at = (k: number): number => lerp(-BAY.before, BAY.after, k / (BAY.ribs - 1)), section = [[BAY.half, BAY.low], [BAY.half + 130, 100], [BAY.half, 640], [BAY.half * 0.6, BAY.high], [-BAY.half * 0.6, BAY.high], [-BAY.half, 640], [-BAY.half - 130, 100], [-BAY.half, BAY.low]] as const;
  for (let k = 0; k < BAY.ribs; k++) {
    for (let i = 0; i + 1 < section.length; i++) {
      strut(solid, p(at(k), section[i]), p(at(k), section[i + 1]), 92, k % 2 ? WHITE : ORANGE);
      strut(glow, p(at(k) - 30, section[i], 0.94), p(at(k) - 30, section[i + 1], 0.94), 20, k % 2 ? CYAN : AMBER);
    }
    if (k + 1 === BAY.ribs) continue;
    for (let i = 0; i + 1 < section.length; i++) {
      strut(solid, p(at(k), section[i]), p(at(k + 1), section[i]), 54, STEEL);
      // Paredes y techo a trozos: por lo demás se ven los barcos y el planeta.
      if ((k + i) % 3 === 0 || i === 1 || i === 5) continue;
      const [q, r] = [section[i], section[i + 1]], [a, b, c, d] = [p(at(k), q), p(at(k + 1), q), p(at(k + 1), r), p(at(k), r)], u = at(k) + 20000, wide = Math.hypot(r[0] - q[0], r[1] - q[1]), v = 3000 * i;
      shell.quad(a, b, c, d, 0xffffff, [[u, v], [u + 425, v], [u + 425, v + wide], [u, v + wide]]);
      shell.quad(d, c, b, a, 0xffffff, [[u, v + wide], [u + 425, v + wide], [u + 425, v], [u, v]]);
    }
  }
  for (const spot of DOCKED) freighter(solid, glow, shell, spot, random);
  group.add(new THREE.Mesh(solid.build({ glow }), metal), new THREE.Mesh(shell.build(), hullSkin(time)));

  // El tráfico: cada calle, una malla que gira entera alrededor del eje.
  const lanes = LANES.map((radius, n) => {
    const body = new MeshBuilder(), lights = new MeshBuilder(), way = n % 2 ? -1 : 1;
    for (let k = 0; k < SHUTTLES / LANES.length; k++) {
      const a = (k / (SHUTTLES / LANES.length)) * Math.PI * 2 + random(), l = (random() - 0.5) * 3600, r = radius + 160 * random(), ahead = new Vec3(Math.cos(a) * way, Math.sin(a) * way, 0), over = new Vec3(-Math.sin(a), Math.cos(a), 0), c = new Vec3(Math.sin(a) * r, -Math.cos(a) * r, l), q = (x: number, y: number, w: number): Vec3 => new Vec3().copy(c).addScaled(ahead, x).addScaled(over, y).addScaled(new Vec3(0, 0, 1), w);
      strut(body, q(-90, 0, 0), q(80, 0, 0), 58, WHITE); strut(body, q(80, -6, 0), q(140, -10, 0), 34, DARK); strut(body, q(-50, 0, -95), q(-50, 0, 95), 16, ORANGE);
      strut(lights, q(-112, 0, -16), q(-112, 0, 16), 30, 0x8fe0ff); strut(lights, q(-50, 8, 92), q(-50, 8, 104), 16, 0xff4a32); strut(lights, q(100, 14, -12), q(100, 14, 12), 14, 0xffe0b0);
    }
    const mesh = new THREE.Mesh(body.build({ glow: lights }), metal);
    mesh.position.y = WHEEL.height;
    group.add(mesh);
    return { mesh, speed: (way * 260) / radius };
  });
  return { group, animate: (seconds) => { for (const { mesh, speed } of lanes) mesh.rotation.z = (seconds % 3600) * speed; } };
}
