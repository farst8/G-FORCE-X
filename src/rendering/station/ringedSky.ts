import * as THREE from 'three';
import { css } from '../canvas';
import { starTexture } from '../cityTextures';
import type { Theme } from '../palette';
import { glowTexture } from '../textures';

const FLAT = { fog: false, depthWrite: false } as const;
/** Hacia dónde queda el planeta: delante de la explanada y de la subida final. Su distancia, en radios suyos, y el eje de sus anillos. */
const PLANET_AT = new THREE.Vector3(-0.83, 0.07, -0.55).normalize();
const AWAY = 2.35;
const AXIS = new THREE.Vector3(0.36, 0.9, -0.24).normalize();
const vec = ({ x, y, z }: THREE.Vector3): string => `vec3( ${x.toFixed(5)}, ${y.toFixed(5)}, ${z.toFixed(5)} )`;

/** Un gigante de gas con sus anillos, resuelto por píxel en una bóveda: bandas de nubes, la sombra de los anillos sobre él y la suya sobre ellos. */
function giant(sun: THREE.Vector3, radius: number, time: { value: number }): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, fog: false, depthWrite: false, uniforms: { time },
    vertexShader: `
varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `
uniform float time;
varying vec3 vWay;
const vec3 CENTRE = ${vec(PLANET_AT.clone().multiplyScalar(AWAY))};
const vec3 AXIS = ${vec(AXIS)};
const vec3 SUN = ${vec(sun.clone().normalize())};
float chance( float v ) { return fract( sin( v * 127.1 ) * 43758.5453 ); }
float wave( float v ) { float i = floor( v ), f = fract( v ); f = f * f * ( 3.0 - 2.0 * f ); return mix( chance( i ), chance( i + 1.0 ), f ); }
/** Lo tupidos que son los anillos a esa distancia del centro, en radios. */
float rings( float r, float soft ) {
  float body = smoothstep( 1.24 - soft, 1.24 + soft, r ) * ( 1.0 - smoothstep( 2.28 - soft, 2.28 + soft, r ) );
  float veil = mix( 0.22, 1.0, smoothstep( 1.46, 1.56, r ) ), gap = 1.0 - 0.94 * smoothstep( 1.93 - soft, 1.95 + soft, r ) * ( 1.0 - smoothstep( 2.01 - soft, 2.03 + soft, r ) );
  float thin = 1.0 - 0.9 * smoothstep( 2.19 - soft, 2.195 + soft, r ) * ( 1.0 - smoothstep( 2.205 - soft, 2.21 + soft, r ) );
  // Los surcos finos se borran cuando caben varios en un píxel.
  float grooves = 0.62 + 0.38 * wave( r * 34.0 ) , fine = mix( wave( r * 160.0 ), 0.5, clamp( soft * 220.0, 0.0, 1.0 ) );
  return body * veil * gap * thin * grooves * ( 0.72 + 0.5 * fine );
}
void main() {
  vec3 look = normalize( vWay ), color = vec3( 0.0 );
  float cover = 0.0, along = dot( look, CENTRE ), inside = along * along - dot( CENTRE, CENTRE ) + 1.0, face = 1e9;
  float slope = dot( look, AXIS ), sheet = dot( CENTRE, AXIS ) / ( abs( slope ) < 1e-4 ? 1e-4 : slope );
  vec3 onSheet = look * sheet - CENTRE;
  float r = length( onSheet ), soft = clamp( fwidth( r ), 0.002, 0.05 );
  float edge = smoothstep( 0.0, max( 0.004, fwidth( inside ) * 1.5 ), inside );
  if ( inside > 0.0 && along > 0.0 ) {
    face = along - sqrt( inside );
    vec3 up = look * face - CENTRE;
    float high = dot( up, AXIS ), sway = 0.012 * sin( atan( up.z, up.x ) * 7.0 + time * 0.02 + high * 19.0 ) + 0.006 * sin( atan( up.z, up.x ) * 17.0 - time * 0.03 );
    float band = wave( ( high + sway ) * 11.0 + 40.0 ) * 0.6 + wave( ( high + sway * 2.0 ) * 29.0 ) * 0.28 + wave( ( high + sway * 3.0 ) * 71.0 ) * 0.12;
    vec3 skin = mix( vec3( 0.34, 0.17, 0.055 ), vec3( 0.92, 0.62, 0.26 ), smoothstep( 0.24, 0.72, band ) );
    skin = mix( skin, vec3( 1.0, 0.84, 0.56 ), smoothstep( 0.62, 0.9, band ) * 0.7 );
    skin = mix( skin, vec3( 0.42, 0.36, 0.34 ), smoothstep( 0.72, 0.97, abs( high ) ) * 0.7 );
    float day = smoothstep( -0.12, 0.7, dot( up, SUN ) ), rim = pow( clamp( 1.0 - dot( up, - look ), 0.0, 1.0 ), 3.0 );
    // La sombra que echan los anillos: finas líneas curvas por el lado contrario.
    float climb = - high / dot( SUN, AXIS ), shade = climb > 0.0 ? rings( length( up + SUN * climb ), 0.02 ) : 0.0;
    color = skin * ( 0.012 + 0.62 * day * ( 1.0 - 0.82 * shade ) ) + vec3( 1.0, 0.62, 0.26 ) * rim * day * 0.22;
    cover = edge;
  }
  if ( sheet > 0.0 && r < 2.4 ) {
    float thick = rings( r, soft ), before = step( sheet, face ), behind = dot( onSheet, SUN );
    float dark = behind < 0.0 ? 1.0 - smoothstep( 0.97, 1.03, length( onSheet - SUN * behind ) ) : 0.0;
    vec3 ice = mix( vec3( 0.62, 0.4, 0.2 ), vec3( 1.0, 0.86, 0.62 ), wave( r * 9.0 + 3.0 ) ) * ( 0.5 * ( 1.0 - 0.95 * dark ) );
    float veil = clamp( thick, 0.0, 1.0 ) * 0.9 * max( before, 1.0 - cover );
    color = mix( color * cover, ice, veil );
    cover = max( cover, veil );
    color /= max( cover, 0.001 );
  }
  if ( cover < 0.004 ) discard;
  gl_FragColor = vec4( color, cover );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.95, 48, 32), material);
  mesh.renderOrder = -10;
  mesh.onBeforeRender = () => { time.value = (performance.now() / 1000) % 3600; };
  return mesh;
}

/** Entre las lunas de un gigante de oro: estrellas por todas partes, el planeta con sus anillos y un sol pequeño y lejano. */
export function createRingedSky(theme: Theme, sun: THREE.Vector3, radius: number, stars: THREE.Object3D): THREE.Object3D[] {
  const time = { value: 0 }, vault = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshBasicMaterial({ map: starTexture(css(theme.skyTop), css(theme.skyHorizon)), side: THREE.BackSide, color: 0xffd8b0, ...FLAT }));
  const place = sun.clone().normalize().multiplyScalar(radius * 0.9), out: THREE.Object3D[] = [vault, stars, giant(sun, radius, time)];
  for (const [wide, high, color, opacity] of [[7600, 7600, 0xffa04a, 0.4], [1900, 1900, 0xfff2d8, 1], [12000, 260, 0xffd9a0, 0.4]] as const) {
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, ...FLAT }));
    flare.position.copy(place);
    flare.scale.set(wide, high, 1);
    flare.renderOrder = -9;
    out.push(flare);
  }
  return out;
}
