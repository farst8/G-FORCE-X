import * as THREE from 'three';
import type { Vec3 } from '../math/vec3';
import { NEMESIS_COLOR } from '../hud/minimap';

/** Altura sobre la nave, siguiendo su vertical (el original pone su cartel a 20: racer.c, sRivalRacer; aquí deja ver los alerones). */
const ABOVE = 27;
/** Medio alto del pico en la pista, y entre qué partes de la pantalla se queda: de cerca no tapa y de lejos aún se encuentra. */
const HEIGHT = 10, SMALLEST = 0.019, BIGGEST = 0.03;
/** Se apaga pegado a la cámara y muy a lo lejos. */
const NEAR = [60, 140] as const, FAR = [3200, 4800] as const;

const VERTEX = /* glsl */ `
uniform vec3 spot;
varying vec2 vAt; varying float vAlpha;
void main() {
  vec4 at = projectionMatrix * viewMatrix * vec4(spot, 1.0);
  float away = at.w, tall = clamp(${HEIGHT}.0 * projectionMatrix[1][1] / max(away, 1.0), ${SMALLEST}, ${BIGGEST});
  vAt = position.xy * vec2(1.7, 1.0);
  vAlpha = smoothstep(${NEAR[0]}.0, ${NEAR[1]}.0, away) * (1.0 - smoothstep(${FAR[0]}.0, ${FAR[1]}.0, away));
  at.xy += vec2(vAt.x * tall * projectionMatrix[0][0] / projectionMatrix[1][1], (position.y + 1.0) * tall) * away;
  gl_Position = vAlpha > 0.0 ? at : vec4(2.0, 2.0, 2.0, 1.0);
}`;
/** Un pico hacia abajo con un filo oscuro, que lo separa del cielo claro. Alfa premultiplicado, como los nombres (nameTags.ts). */
const FRAGMENT = /* glsl */ `
uniform vec3 color;
varying vec2 vAt; varying float vAlpha;
void main() {
  vec2 p = vec2(abs(vAt.x), vAt.y + 0.55), arm = vec2(1.1, 0.9);
  float away = length(p - arm * clamp(dot(p, arm) / dot(arm, arm), 0.0, 1.0)), soft = fwidth(away);
  float body = 1.0 - smoothstep(0.27 - soft, 0.27 + soft, away), rim = 1.0 - smoothstep(0.45 - soft, 0.45 + soft, away);
  gl_FragColor = vec4(mix(vec3(0.02, 0.03, 0.08), color, body), 1.0) * max(body * 0.95, rim * 0.6) * vAlpha;
}`;

/** En el campeonato, un pico pequeño encima del rival a batir: el mismo rojo que lleva en el mapa y en la lista. */
export class RivalMark {
  readonly mesh: THREE.Mesh;
  private readonly spot = new THREE.Vector3();

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      // El color va tal cual se verá, sin pasar a lineal, como en stage.ts.
      uniforms: { spot: { value: this.spot }, color: { value: new THREE.Color().setStyle(NEMESIS_COLOR, THREE.LinearSRGBColorSpace) } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
  }

  /** @param ship dónde se ha dibujado la nave del rival, o nada si no toca señalarla */
  draw(ship: { readonly pos: Vec3; readonly basis: { readonly up: Vec3 } } | null): void {
    this.mesh.visible = ship !== null;
    if (!ship) return;
    const { pos, basis: { up } } = ship;
    this.spot.set(pos.x + up.x * ABOVE, pos.y + up.y * ABOVE, pos.z + up.z * ABOVE);
  }
}
