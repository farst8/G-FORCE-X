import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { alpha, blob, css, draw } from '../canvas';
import { PAINT_GAIN } from '../textures';

/** Hueso por el que se corre: gastado, limpio y el de las suturas. */
export interface BoneTone { readonly dark: number; readonly light: number; readonly seam: number }

/** Calzada de un espinazo: placas pulidas por el paso de las naves, suturas en zigzag entre vértebra y vértebra, poros y alguna grieta. */
export function boneRoadTexture({ dark, light, seam }: BoneTone): THREE.CanvasTexture {
  const W = 1024, H = 2048, random = seededRandom(67);
  const texture = draw(W, H, (g) => {
    g.fillStyle = css(dark, 1.25 / PAINT_GAIN);
    g.fillRect(0, 0, W, H);
    const tint = (color: number, k: number): string => css(color, k / PAINT_GAIN);
    // Manchas anchas, que se repiten por arriba y por abajo para que no haya costura.
    for (let i = 0; i < 170; i++) {
      const x = random() * W, y = random() * H, r = 50 + 190 * random(), color = tint(random() < 0.6 ? light : dark, 0.9 + 0.5 * random()), strength = 0.12 + 0.24 * random();
      for (const wrap of [-H, 0, H]) blob(g, x, y + wrap, r, color, strength);
    }
    // Vetas finas a lo largo.
    for (let i = 0; i < 260; i++) {
      const x = random() * W, y = random() * H, tall = 80 + 420 * random(), lean = (random() - 0.5) * 24;
      g.strokeStyle = random() < 0.4 ? alpha(css(seam), 0.1 + 0.2 * random()) : alpha(css(light), 0.05 + 0.13 * random());
      g.lineWidth = 1 + 2.4 * random();
      for (const wrap of [-H, 0]) { g.beginPath(); g.moveTo(x, y + wrap); g.quadraticCurveTo(x + lean, y + wrap + tall / 2, x + lean * 0.4, y + wrap + tall); g.stroke(); }
    }
    // Suturas: el diente de sierra irregular con el que encajan dos huesos. Marcan el ritmo de la velocidad.
    for (let y = 128; y < H; y += 256) {
      const tooth = Array.from({ length: 58 }, (_, i) => [(i / 57) * W, y + (i % 2 ? 1 : -1) * (5 + 15 * random())] as const);
      for (const [shift, width, tone] of [[9, 9, alpha(css(light), 0.4)], [0, 9, alpha(css(seam), 0.92)], [-1, 3, 'rgba(0,0,0,0.8)']] as const) {
        g.strokeStyle = tone; g.lineWidth = width; g.lineJoin = 'round';
        g.beginPath(); for (const [x, at] of tooth) g.lineTo(x, at + shift); g.stroke();
      }
    }
    // Una sutura a lo largo, por donde se juntan las dos mitades.
    for (const [width, tone] of [[7, alpha(css(seam), 0.7)], [2.5, 'rgba(0,0,0,0.7)']] as const) {
      const wave = seededRandom(5);
      g.strokeStyle = tone; g.lineWidth = width;
      g.beginPath(); g.moveTo(W / 2, 0); for (let y = 16; y < H; y += 16) g.lineTo(W / 2 + (wave() - 0.5) * 18, y); g.lineTo(W / 2, H); g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = alpha(css(seam), 0.25 + 0.5 * random());
      g.beginPath(); g.ellipse(random() * W, random() * H, 1 + 2.6 * random(), 2 + 5 * random(), 0, 0, Math.PI * 2); g.fill();
    }
    // Grietas que se ramifican.
    for (let i = 0; i < 16; i++) {
      let x = random() * W, y = random() * H, a = Math.PI / 2 + (random() - 0.5);
      g.strokeStyle = alpha(css(seam), 0.85); g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 12; k++) { a += (random() - 0.5) * 1.1; x += Math.cos(a) * 26; y += Math.sin(a) * 26; g.lineTo(x, y); }
      g.stroke();
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
