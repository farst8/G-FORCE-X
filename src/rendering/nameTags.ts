import * as THREE from 'three';
import type { Vec3 } from '../math/vec3';
import { TYPEFACE } from '../hud/typeface';

/** Nombres que caben: una nave por participante de la carrera (racer.h, TOTAL_RACER_COUNT 30). */
const CAPACITY = 30;
/** Los nombres se escriben una vez en un lienzo, en casillas, y cada cartel enseña la suya. */
const COLUMNS = 2, ROWS = 16, CELL_WIDTH = 512, CELL_HEIGHT = 64;
const FONT = `700 40px ${TYPEFACE}`;
/** Altura sobre la nave, siguiendo su vertical. */
const ABOVE = 34;
/** Alto del cartel en la pista, y entre qué partes de la pantalla se queda: de cerca no tapa y de lejos se sigue leyendo. */
const HEIGHT = 26, SMALLEST = 0.025, BIGGEST = 0.038;
/** Solo los más cercanos: en un pelotón, los nombres se taparían unos a otros. */
const MOST_SHOWN = 6;
/** Se apaga pegado a la cámara y a lo lejos, donde una nave es un punto (10 unidades son un metro). */
const NEAR = [70, 170] as const, FAR = [1200, 2000] as const;
const STRIDE = 4;

const VERTEX = /* glsl */ `
attribute vec4 spot;
varying vec2 vUv; varying float vAlpha;
void main() {
  vec4 at = projectionMatrix * viewMatrix * vec4(spot.xyz, 1.0);
  float away = at.w, row = mod(spot.w, ${ROWS}.0), column = floor(spot.w / ${ROWS}.0);
  vUv = vec2((column + position.x * 0.5 + 0.5) / ${COLUMNS}.0, 1.0 - (row + 0.5 - position.y * 0.5) / ${ROWS}.0);
  vAlpha = smoothstep(${NEAR[0]}.0, ${NEAR[1]}.0, away) * (1.0 - smoothstep(${FAR[0]}.0, ${FAR[1]}.0, away));
  float tall = clamp(${HEIGHT}.0 * projectionMatrix[1][1] / max(away, 1.0), ${SMALLEST}, ${BIGGEST});
  at.xy += vec2(position.x * tall * ${CELL_WIDTH / CELL_HEIGHT}.0 * projectionMatrix[0][0] / projectionMatrix[1][1], (position.y + 1.0) * tall) * away;
  gl_Position = vAlpha > 0.0 ? at : vec4(2.0, 2.0, 2.0, 1.0);
}`;
/** Alfa premultiplicado, como el resto de lo que se pinta encima de la pista (spriteBatch.ts). */
const FRAGMENT = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv; varying float vAlpha;
void main() { gl_FragColor = texture2D(map, vUv) * vAlpha; }`;

/**
 * El nombre de cada persona encima de su nave, en una carrera de muchos. Van todos en una sola llamada de dibujo y sin memoria nueva por
 * fotograma: un cuadro por nave que el propio programa de la gráfica vuelve hacia la cámara.
 */
export class NameTags {
  readonly mesh: THREE.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(CAPACITY * STRIDE);
  private readonly buffer = new THREE.InstancedBufferAttribute(this.data, STRIDE);
  /** Por el número de la nave; sin texto, esa no lleva cartel. */
  private names: readonly string[] = [];
  /** Las naves más cercanas de este fotograma, por orden, y a qué distancia al cuadrado están. */
  private readonly close = new Int32Array(MOST_SHOWN);
  private readonly away = new Float64Array(MOST_SHOWN);

  constructor() {
    this.canvas.width = COLUMNS * CELL_WIDTH;
    this.canvas.height = ROWS * CELL_HEIGHT;
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.premultiplyAlpha = true;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('spot', this.buffer);
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: { map: { value: this.map } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  /** Quién lleva cada nave. @param names por su número; vacío donde no haga falta cartel */
  write(names: readonly string[]): void {
    if (names.length === this.names.length && names.every((name, i) => name === this.names[i])) return;
    this.names = names.slice(0, CAPACITY);
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.font = FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    this.names.forEach((name, i) => {
      const x = (Math.floor(i / ROWS) + 0.5) * CELL_WIDTH, y = ((i % ROWS) + 0.5) * CELL_HEIGHT;
      g.lineWidth = 9;
      g.strokeStyle = 'rgba(6, 8, 20, 0.82)';
      g.strokeText(name, x, y, CELL_WIDTH - 24);
      g.fillStyle = '#ffffff';
      g.fillText(name, x, y, CELL_WIDTH - 24);
    });
    this.map.needsUpdate = true;
  }

  /** @param ships dónde se ha dibujado cada nave; @param shown si sigue en la pista; @param eye desde dónde se mira */
  draw(ships: ReadonlyArray<{ readonly pos: Vec3; readonly basis: { readonly up: Vec3 } }>, shown: ReadonlyArray<{ readonly present: boolean }>, eye: Vec3): void {
    const { data, names, geometry, buffer, close } = this;
    let used = 0;
    for (let i = 0; i < names.length; i++) {
      if (names[i] === '' || !shown[i]?.present) continue;
      const { pos } = ships[i], x = pos.x - eye.x, y = pos.y - eye.y, z = pos.z - eye.z;
      used = this.rank(i, x * x + y * y + z * z, used);
    }
    for (let k = 0; k < used; k++) {
      const { pos, basis: { up } } = ships[close[k]], o = k * STRIDE;
      data[o] = pos.x + up.x * ABOVE;
      data[o + 1] = pos.y + up.y * ABOVE;
      data[o + 2] = pos.z + up.z * ABOVE;
      data[o + 3] = close[k];
    }
    geometry.instanceCount = used;
    this.mesh.visible = used > 0;
    if (used > 0) buffer.needsUpdate = true;
  }

  /** Mete una nave en su sitio entre las más cercanas, si es de ellas. @returns cuántas hay ya */
  private rank(ship: number, away: number, used: number): number {
    const { close, away: ranked } = this;
    let at = used;
    while (at > 0 && ranked[at - 1] > away) at--;
    if (at >= MOST_SHOWN) return used;
    const count = Math.min(used + 1, MOST_SHOWN);
    for (let k = count - 1; k > at; k--) {
      close[k] = close[k - 1];
      ranked[k] = ranked[k - 1];
    }
    close[at] = ship;
    ranked[at] = away;
    return count;
  }
}
