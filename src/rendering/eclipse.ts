import * as THREE from 'three';
import { valueNoise } from '../math/noise';
import type { Theme } from './palette';
import { css, hex, mix } from './tones';
import type { Tone } from './tones';
import { glowTexture } from './textures';
import { vaultTexture } from './sunset';

const FLAT = { fog: false, depthWrite: false } as const;
/** Radio de la luna a la distancia del sol, y lo que abarca la corona, en radios suyos. */
const MOON_RADIUS = 1420;
const SPREAD = 6.4;

/** La corona: un aro que deslumbra y penachos que se abren hacia fuera, más largos por el ecuador. En medio, la luna, negra. */
function coronaTexture(): THREE.CanvasTexture {
  const S = 1024, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = canvas.height = S;
  if (!g) throw new Error('Cannot create the texture canvas');
  const image = g.createImageData(S, S), { data } = image, broad = valueNoise(881), fine = valueNoise(882), white: Tone = [255, 252, 246], pale: Tone = [176, 200, 255], rose: Tone = [255, 96, 104];
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
    const dx = ((x + 0.5) / S - 0.5) * 2 * SPREAD, dy = ((y + 0.5) / S - 0.5) * 2 * SPREAD, r = Math.hypot(dx, dy);
    if (r < 0.985 || r > SPREAD) continue;
    const a = Math.atan2(dy, dx), out = r - 1, c = Math.cos(a), s = Math.sin(a);
    // Los penachos se curvan un poco al alejarse, como limaduras alrededor de un imán.
    const bent = a + 0.16 * out * Math.sin(2 * a), bc = Math.cos(bent), bs = Math.sin(bent);
    const plume = broad(bc * 3.1 + 20, bs * 3.1 + 20) ** 1.6, thread = fine(bc * 15 + 32, bs * 15 + 32), belt = 0.55 + 0.75 * Math.abs(c) ** 2.2;
    const reach = 0.34 + 2.5 * plume * belt, halo = Math.exp(-out / reach) * (0.78 + 0.6 * thread) * Math.min(1, (SPREAD - r) / 1.6);
    const ring = Math.exp(-out / 0.055), flames = ring * Math.max(0, fine(c * 9 + 50, s * 9 + 12) - 0.66) * 3.4;
    const light = Math.min(1, halo * 0.95 + ring), color = mix(mix(pale, white, Math.min(1, light * 1.3)), rose, Math.min(0.85, flames));
    data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255 * light;
  }
  g.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Bruma a ras de mar: lo único que separa el agua del cielo. */
function mistTexture(theme: Theme): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = 4;
  canvas.height = 256;
  if (!g) throw new Error('Cannot create the texture canvas');
  const glow = hex(theme.dusk?.glow ?? theme.haze), fill = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, k] of [[0, 0], [0.45, 0.12], [0.7, 0.5], [0.8, 0.62], [1, 0.62]] as const) fill.addColorStop(at, css(glow, k));
  g.fillStyle = fill;
  g.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Eclipse total: el sol negro con su corona, noche arriba y, todo alrededor del horizonte, el amanecer de los sitios adonde no llega la sombra.
 * @param radius el de la bóveda
 */
export function createEclipse(theme: Theme, sun: THREE.Vector3, radius: number, stars: THREE.Object3D): THREE.Object3D[] {
  const vault = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshBasicMaterial({ map: vaultTexture(theme, sun), side: THREE.BackSide, ...FLAT }));
  const place = sun.clone().multiplyScalar(radius * 0.9), out: THREE.Object3D[] = [vault, stars];
  const veil = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7f92d8, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, ...FLAT }));
  veil.position.copy(place);
  veil.scale.setScalar(MOON_RADIUS * 11);
  veil.renderOrder = -10;
  const facing = (mesh: THREE.Mesh, order: number): THREE.Mesh => { mesh.position.copy(place); mesh.lookAt(0, 0, 0); mesh.renderOrder = order; return mesh; };
  // En la pasada transparente aunque la luna sea opaca: así se dibujan después de la bóveda, que va la última.
  const corona = facing(new THREE.Mesh(new THREE.PlaneGeometry(MOON_RADIUS * SPREAD * 2, MOON_RADIUS * SPREAD * 2), new THREE.MeshBasicMaterial({ map: coronaTexture(), transparent: true, ...FLAT })), -9);
  const moon = facing(new THREE.Mesh(new THREE.CircleGeometry(MOON_RADIUS, 96), new THREE.MeshBasicMaterial({ color: 0x030409, transparent: true, ...FLAT })), -8);
  const mist = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.87, radius * 0.87, 2600, 48, 1, true), new THREE.MeshBasicMaterial({ map: mistTexture(theme), side: THREE.BackSide, transparent: true, ...FLAT }));
  mist.position.y = 780;
  mist.renderOrder = -7;
  out.push(veil, corona, moon, mist);
  return out;
}
