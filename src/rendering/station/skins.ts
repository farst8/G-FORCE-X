import type * as THREE from 'three';
import { Vec3 } from '../../math/vec3';
import { MeshBuilder } from '../meshBuilder';
import { livingSkin } from '../monuments/monument';

/** Hacia dónde mira la cara que se ve, sin que la malla tenga que llevarlo. */
const FACE = `
  vec3 side = cross( dFdx( vToEye ), dFdy( vToEye ) );
  side /= max( length( side ), 1e-9 );
  if ( dot( side, vToEye ) < 0.0 ) side = - side;`;
/** Luz común a todo lo que lleva dibujo propio: el sol bajo por delante, el cielo negro y el reflejo azul del planeta por debajo. */
const LIGHT = `${FACE}
  float sunny = max( 0.0, dot( side, normalize( vec3( 0.3, 0.16, -0.94 ) ) ) );
  vec3 light = mix( vec3( 0.1, 0.17, 0.32 ), vec3( 0.13, 0.15, 0.21 ), 0.5 + 0.5 * side.y ) + vec3( 1.0, 0.72, 0.5 ) * sunny * 0.8;
  float far = length( vToEye ), sharp = 1.0 - smoothstep( 2600.0, 9000.0, far );`;

/** Casco: planchas con juntas, franjas de ventanas encendidas y marcas naranjas. `uv` va en unidades. */
export const hullSkin = (time: { value: number }, side?: THREE.Side): THREE.ShaderMaterial => livingSkin(time, `${LIGHT}
  vec2 plate = vec2( vUv.x / 260.0, vUv.y / 130.0 ), cell = floor( plate ), in_ = fract( plate );
  float tone = 0.84 + 0.22 * chance( cell ), seam = min( min( in_.x, 1.0 - in_.x ) * 2.0, min( in_.y, 1.0 - in_.y ) );
  vec3 metal = vec3( 0.27, 0.29, 0.34 ) * mix( 0.85, tone, sharp ) * mix( 1.0, 0.45 + 0.55 * smoothstep( 0.0, 0.035, seam ), sharp );
  metal = mix( metal, vec3( 0.5, 0.17, 0.05 ), step( 0.975, chance( cell + 71.0 ) ) );
  color = metal * light;
  // Pisos con ventanas: cada tantas filas de planchas, una de luces.
  float home = step( 6990.0, vUv.y ) * step( vUv.y, 14000.0 ), deck = step( 0.72 - 0.3 * home, chance( vec2( cell.y * 7.0, 3.0 ) ) ), run = step( 0.4, chance( vec2( floor( vUv.x / 780.0 ), cell.y ) ) );
  vec2 pane = vec2( vUv.x / 21.0, vUv.y / 44.0 );
  float on = step( 0.4, chance( floor( pane ) ) ) * step( 0.24, fract( pane.x ) ) * step( 0.42, fract( pane.y ) );
  vec3 warm = mix( vec3( 1.0, 0.62, 0.28 ), vec3( 0.55, 0.82, 1.0 ), step( 0.7, chance( vec2( floor( vUv.x / 210.0 ), cell.y + 9.0 ) ) ) );
  // De lejos, cada grupo de ventanas es un punto de luz.
  vec2 group = abs( fract( vec2( vUv.x / 156.0, plate.y ) ) - 0.5 );
  float dot_ = step( 0.45, chance( vec2( floor( vUv.x / 156.0 ), cell.y + 3.0 ) ) ) * smoothstep( 0.24, 0.16, group.x ) * smoothstep( 0.2, 0.12, group.y );
  color += warm * deck * run * mix( dot_ * 0.6, on, 1.0 - smoothstep( 1400.0, 5200.0, far ) ) * 0.95;`, side);

/** Fachadas: cristal encendido por oficinas, más vivo en unas plantas que en otras. */
export const towerSkin = (time: { value: number }): THREE.ShaderMaterial => livingSkin(time, `${LIGHT}
  vec2 pane = vec2( vUv.x / 19.0, vUv.y / 27.0 ), cell = floor( pane ), in_ = fract( pane );
  float house = floor( vUv.x / 2000.0 ), busy = 0.2 + 0.36 * chance( vec2( house, 5.0 ) ), clear = 1.0 - smoothstep( 1500.0, 4800.0, far );
  float lit = step( 1.0 - busy, chance( cell + house * 3.0 ) ) * step( 0.55, chance( vec2( cell.y * 3.0, house ) ) + 0.35 ), glass = step( 0.18, in_.x ) * step( 0.3, in_.y );
  vec3 warm = mix( vec3( 1.0, 0.6, 0.26 ), vec3( 0.42, 0.86, 1.0 ), step( 0.62, chance( vec2( house, 11.0 ) ) ) );
  warm = mix( warm, vec3( 1.0, 0.25, 0.62 ), step( 0.9, chance( vec2( house, 17.0 ) ) ) );
  color = mix( vec3( 0.1, 0.11, 0.15 ), vec3( 0.2, 0.19, 0.22 ), chance( vec2( house, 2.0 ) ) ) * light * mix( 1.0, 0.7 + 0.3 * glass, clear );
  color += warm * mix( busy * 0.3, lit * glass * ( 0.55 + 0.6 * chance( cell + 41.0 ) ), clear ) * step( 0.001, vUv.y );`);

/** El suelo del aro: calles con farolas entre las manzanas y, en el parque, césped y estanques. `uv.x` va a lo largo; con `uv.y` pasado de 5000, parque. */
export const streetSkin = (time: { value: number }): THREE.ShaderMaterial => livingSkin(time, `${LIGHT}
  float park = step( 5000.0, vUv.y ), across = vUv.y - park * 10000.0, clear = 1.0 - smoothstep( 1800.0, 6000.0, far );
  vec2 block = abs( fract( vec2( vUv.x / 314.0, across / 330.0 ) ) - 0.5 );
  float street = max( smoothstep( 0.4, 0.45, block.x ), smoothstep( 0.4, 0.45, block.y ) ), lane = max( smoothstep( 0.488, 0.497, block.x ), smoothstep( 0.488, 0.497, block.y ) );
  vec3 town = mix( vec3( 0.05, 0.052, 0.066 ), vec3( 0.022, 0.024, 0.034 ), street ) + vec3( 1.0, 0.56, 0.2 ) * ( street * 0.055 + lane * 0.5 * clear );
  float lawn = drift( vec2( vUv.x, across ) / 170.0 ), blade = drift( vec2( vUv.x, across ) / 14.0 );
  vec3 green = mix( vec3( 0.018, 0.075, 0.03 ), vec3( 0.06, 0.16, 0.05 ), lawn * 0.7 + 0.3 * blade * clear );
  float pond = smoothstep( 0.71, 0.74, drift( vec2( vUv.x, across ) / 420.0 + 5.0 ) ), path = 1.0 - smoothstep( 0.012, 0.03, abs( lawn - 0.46 ) );
  green = mix( green, vec3( 0.2, 0.17, 0.12 ), path * 0.8 );
  green = mix( green, vec3( 0.02, 0.09, 0.14 ) + vec3( 0.1, 0.3, 0.4 ) * pow( drift( vec2( vUv.x + time * 26.0, across ) / 60.0 ), 5.0 ), pond );
  color = mix( town, green * 1.3, park ) * ( 0.7 + 1.2 * light );`);

/** Célula solar: rejilla azul que destella hacia el sol. */
export const solarSkin = (time: { value: number }, side: THREE.Side): THREE.ShaderMaterial => livingSkin(time, `${FACE}
  vec2 cell = vUv / vec2( 92.0, 92.0 ), in_ = abs( fract( cell ) - 0.5 ), bay = abs( fract( vUv / vec2( 736.0, 736.0 ) ) - 0.5 );
  float far = length( vToEye ), clear = 1.0 - smoothstep( 2500.0, 8000.0, far ), wire = max( smoothstep( 0.455, 0.475, max( in_.x, in_.y ) ) * clear, smoothstep( 0.48, 0.49, max( bay.x, bay.y ) ) );
  vec3 look = - vToEye / max( far, 1.0 ), bounce = reflect( look, side );
  float tilt = chance( floor( cell / 8.0 ) ) * 0.05, sun = max( 0.0, dot( normalize( bounce + vec3( tilt, tilt, 0.0 ) ), normalize( vec3( 0.3, 0.01, -0.95 ) ) ) );
  float behind = max( 0.0, dot( look, normalize( vec3( 0.3, 0.01, -0.95 ) ) ) );
  color = mix( vec3( 0.012, 0.03, 0.1 ), vec3( 0.02, 0.055, 0.17 ), chance( floor( cell ) ) * clear + 0.5 * ( 1.0 - clear ) );
  color += vec3( 1.0, 0.66, 0.4 ) * ( pow( sun, 18.0 ) * 0.7 + pow( behind, 6.0 ) * 0.07 ) + vec3( 0.03, 0.08, 0.2 ) * pow( 1.0 - abs( dot( look, side ) ), 2.0 );
  color = mix( color, vec3( 0.24, 0.25, 0.28 ) * ( 0.5 + 0.5 * sun ), wire * 0.8 );`, side);

/** Caja con su dibujo en unidades por cada cara; `shift` la distingue de las demás. `axis` va a lo ancho, a lo alto y a lo hondo. */
export function skinnedBox(m: MeshBuilder, base: Vec3, [ax, up, az]: readonly [Vec3, Vec3, Vec3], w: number, h: number, d: number, shift: number): void {
  const p = (x: number, y: number, z: number): Vec3 => new Vec3().copy(base).addScaled(ax, x * w).addScaled(up, y * h).addScaled(az, z * d), x = 0.5, y = shift * 2000;
  const wall = (a: Vec3, b: Vec3, c: Vec3, e: Vec3, long: number, from: number): void => m.quad(a, b, c, e, 0xffffff, [[y + from, 1], [y + from + long, 1], [y + from + long, 1 + h], [y + from, 1 + h]]);
  wall(p(-x, 0, x), p(x, 0, x), p(x, 1, x), p(-x, 1, x), w, 0);
  wall(p(x, 0, x), p(x, 0, -x), p(x, 1, -x), p(x, 1, x), d, w);
  wall(p(x, 0, -x), p(-x, 0, -x), p(-x, 1, -x), p(x, 1, -x), w, w + d);
  wall(p(-x, 0, -x), p(-x, 0, x), p(-x, 1, x), p(-x, 1, -x), d, 2 * w + d);
  m.quad(p(-x, 1, x), p(x, 1, x), p(x, 1, -x), p(-x, 1, -x), 0xffffff, [[y, 0], [y + 1, 0], [y + 1, 0], [y, 0]]);
}
