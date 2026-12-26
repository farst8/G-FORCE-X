import * as THREE from 'three';
import { Vec3 } from '../src/math/vec3';
import { computeStats } from '../src/physics/machine';
import { Vehicle } from '../src/physics/vehicle';
import { SHIPS } from '../src/race/roster';
import type { Track, TrackFrame } from '../src/track/track';
import { createFrame } from '../src/track/track';

const stats = computeStats(SHIPS[0], 0.5);

/** Dice si un punto está donde corren las naves: sobre el asfalto, siguiendo su forma, hasta bastante por encima de ellas. @param skip tramos que no se miran */
export function roadSpace(road: Track, skip: (s: number) => boolean = () => false): (p: Vec3) => string {
  const CELL = 500, STEP = 50, ROOM = 200, UNDER = 165, cells = new Map<string, number[]>(), frames: TrackFrame[] = [], spot = new Vehicle(road, stats).surface;
  for (let i = 0; i * STEP < road.length; i++) {
    if (skip(i * STEP)) continue;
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

/** Lo macizo de un grupo que se mete donde corren las naves, y cuántos puntos se han mirado. */
export function intruders(group: THREE.Object3D, blocks: (p: Vec3) => string): { readonly seen: number; readonly inside: readonly string[] } {
  const p = new Vec3(), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()), inside = new Set<string>(), own = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  let seen = 0;
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).transparent) return;
    const geometry = o.geometry as THREE.BufferGeometry, place = geometry.getAttribute('position') as THREE.BufferAttribute, index = geometry.index;
    const corner = (v: THREE.Vector3, i: number): THREE.Vector3 => v.fromBufferAttribute(place, index ? index.getX(i) : i).applyMatrix4(matrix);
    for (let copy = 0; copy < (o instanceof THREE.InstancedMesh ? o.count : 1); copy++) {
      matrix.copy(o.matrixWorld);
      if (o instanceof THREE.InstancedMesh) { o.getMatrixAt(copy, own); matrix.multiply(own); }
      for (let i = 0; i < (index ? index.count : place.count); i += 3) {
        corner(a, i); corner(b, i + 1); corner(c, i + 2);
        const n = Math.min(24, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 110)));
        for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) {
          const u = j / n, v = k / n, w = 1 - u - v, where = blocks(p.set(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w));
          seen++;
          if (!Number.isFinite(p.x + p.y + p.z)) inside.add('un punto sin sitio');
          else if (where) inside.add(`${o.name || geometry.name} ${where}`);
        }
      }
    }
  });
  return { seen, inside: [...inside] };
}
