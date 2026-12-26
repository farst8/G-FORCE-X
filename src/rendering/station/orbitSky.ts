import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { css } from '../canvas';
import { moonTexture, starTexture } from '../cityTextures';
import type { Theme } from '../palette';
import { glowTexture } from '../textures';

const FLAT = { fog: false, depthWrite: false } as const;
/** Distancia al centro del planeta, en radios suyos: tapa unos 68 grados alrededor de donde está. */
const ORBIT = 1.08;
/** Hacia dónde queda: debajo y algo por delante del eje, para que al correr por él se vea amanecer por el borde a la altura de los ojos. */
const NADIR = new THREE.Vector3(0.103, -0.94, -0.326).normalize();
const MOON_AT = new THREE.Vector3(-0.3, 0.24, 0.92).normalize();
const MAP = 1024;

/** Ruido que se repite cada `cells`, para que el mapa no tenga costuras. */
function tiled(seed: number, cells: number): (u: number, v: number) => number {
  const random = seededRandom(seed), grid = Float32Array.from({ length: cells * cells }, () => random()), smooth = (t: number): number => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), s = smooth(x - i), t = smooth(y - j), i0 = i % cells, i1 = (i + 1) % cells, j0 = (j % cells) * cells, j1 = ((j + 1) % cells) * cells;
    return (grid[i0 + j0] * (1 - s) + grid[i1 + j0] * s) * (1 - t) + (grid[i0 + j1] * (1 - s) + grid[i1 + j1] * s) * t;
  };
}
function layered(seed: number, first: number, octaves: number): (u: number, v: number) => number {
  const layers = Array.from({ length: octaves }, (_, k) => tiled(seed + k * 17, first * 2 ** k)), total = 2 - 2 ** (1 - octaves);
  return (u, v) => { let sum = 0, k = 1; for (const layer of layers) { sum += layer(u, v) * k; k /= 2; } return sum / total; };
}

/** Mapa del planeta visto desde arriba: tierra en rojo, ciudades en verde y nubes en azul. */
function planetMap(): THREE.DataTexture {
  const land = layered(301, 5, 6), warp = layered(341, 4, 3), cloud = layered(377, 6, 6), crowd = layered(419, 9, 3), street = tiled(457, 170), avenue = tiled(461, 64), spark = seededRandom(463), data = new Uint8Array(MAP * MAP * 4);
  const step = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0, i = 0; y < MAP; y++) for (let x = 0; x < MAP; x++, i += 4) {
    const u = x / MAP, v = y / MAP, w = warp(u, v), h = land(u, v), shore = step(0.5, 0.535, h), swirl = cloud((u + 0.09 * w) % 1, (v + 0.06 * (1 - w)) % 1);
    // La gente vive junto a la costa y a lo largo de las carreteras, que son las crestas del ruido.
    const coast = Math.exp(-(((h - 0.545) / 0.035) ** 2)), dense = step(0.47, 0.74, crowd(u, v) + 0.16 * coast), road = Math.max(1 - Math.abs(street(u, v) - 0.5) * 11, 1 - Math.abs(avenue(u, v) - 0.5) * 22, 0);
    const city = shore * (dense * (0.1 + 0.9 * spark() ** 3) + dense * road * 0.7 + 0.34 * road * step(0.36, 0.6, crowd(u, v)));
    data[i] = 255 * Math.min(1, shore * (0.4 + 1.2 * (h - 0.5) + 0.3 * w)); data[i + 1] = 255 * Math.min(1, city); data[i + 2] = 255 * step(0.47, 0.72, swirl); data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, MAP, MAP);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** El planeta entero, resuelto por píxel en una bóveda: noche con ciudades y nubes, y una rodaja de amanecer por donde asoma el sol. */
function planet(sun: THREE.Vector3, radius: number, time: { value: number }): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, fog: false, depthWrite: false,
    uniforms: { map: { value: planetMap() }, sun: { value: sun.clone().normalize() }, nadir: { value: NADIR }, time },
    vertexShader: `
varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `
uniform sampler2D map;
uniform vec3 sun;
uniform vec3 nadir;
uniform float time;
varying vec3 vWay;
const float ORBIT = ${ORBIT.toFixed(3)};
float chance( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }
void main() {
  vec3 look = normalize( vWay );
  // Cuánto se mira hacia el centro del planeta, y cuánto hacia el lado del sol.
  vec3 east = normalize( cross( nadir, vec3( 1.0, 0.0, 0.0 ) ) ), north = cross( nadir, east );
  float down = dot( look, nadir ), side = max( 0.0, dot( normalize( look - nadir * down + east * 0.0001 ), normalize( sun - nadir * dot( sun, nadir ) ) ) );
  float reach = down * ORBIT, inside = reach * reach - ( ORBIT * ORBIT - 1.0 );
  vec3 color = vec3( 0.0 );
  float cover = 0.0;
  if ( inside > 0.0 && down > 0.0 ) {
    float along = reach - sqrt( inside );
    vec3 up = look * along - nadir * ORBIT;
    vec2 flat_ = vec2( dot( up, east ), dot( up, north ) ), at = flat_ * 1.15 + vec2( 0.31, 0.12 ) + vec2( 0.0011, - 0.0016 ) * time;
    vec4 ground = texture2D( map, at ), fine = texture2D( map, at * 4.7 + 0.37 );
    vec2 high = at + flat_ * 0.006 + vec2( 0.0002, 0.00035 ) * time;
    float cloud = clamp( texture2D( map, high * 1.6 + 0.2 ).b * 0.9 + 0.55 * ( texture2D( map, high * 6.3 ).b - 0.5 ), 0.0, 1.0 );
    float land = clamp( ground.r + 0.3 * ( fine.r - 0.4 ) * step( 0.1, ground.r ), 0.0, 1.0 ), day = smoothstep( - 0.035, 0.12, dot( up, sun ) ), dusk = smoothstep( - 0.09, 0.0, dot( up, sun ) ) * ( 1.0 - day );
    vec3 night = mix( vec3( 0.0022, 0.006, 0.016 ), vec3( 0.0075, 0.0085, 0.012 ), land );
    float city = ground.g * ( 0.45 + 1.5 * fine.g ) + 0.4 * ground.g * ground.g;
    vec3 lamps = mix( vec3( 1.0, 0.5, 0.17 ), vec3( 0.75, 0.88, 1.0 ), smoothstep( 0.55, 1.0, fine.r + 0.4 * ground.g ) );
    color = night + lamps * city * 0.95 * ( 1.0 - 0.8 * cloud ) * ( 1.0 - day );
    vec3 lit = mix( vec3( 0.02, 0.07, 0.16 ), vec3( 0.13, 0.13, 0.09 ), land );
    color += lit * day * vec3( 1.0, 0.82, 0.66 );
    color = mix( color, vec3( 0.011, 0.016, 0.028 ) + vec3( 0.95, 0.62, 0.42 ) * day * 0.75 + vec3( 0.5, 0.13, 0.08 ) * dusk * 0.6, cloud * 0.85 );
    // Tormentas: relámpagos que alumbran las nubes desde dentro.
    vec2 cell = floor( high * 26.0 );
    float strike = step( 0.972, chance( cell + floor( time * 1.7 ) * 0.37 ) ) * step( 0.45, fract( time * 6.3 + chance( cell ) ) );
    color += vec3( 0.5, 0.62, 1.0 ) * strike * cloud * cloud * smoothstep( 0.6, 0.1, length( fract( high * 26.0 ) - 0.5 ) ) * 0.55;
    // El aire, más espeso cuanto más de lado se mira.
    float thick = pow( clamp( 1.0 - dot( up, - look ), 0.0, 1.0 ), 5.0 );
    color = mix( color, vec3( 0.028, 0.075, 0.19 ) * ( 0.6 + 1.6 * side * side ) + vec3( 1.0, 0.42, 0.16 ) * pow( side, 14.0 ) * 0.55, thick * 0.9 );
    cover = 1.0;
  }
  // La capa fina de atmósfera por encima del borde.
  float nearest = sqrt( max( 0.0, ORBIT * ORBIT - reach * reach ) ) - 1.0, above = max( 0.0, nearest );
  if ( down > 0.0 ) {
    float blue = exp( - above / 0.0062 ), low = exp( - above / 0.0024 ), glow = step( 0.0, nearest );
    vec3 air = vec3( 0.1, 0.32, 0.95 ) * blue * ( 0.32 + 2.4 * pow( side, 5.0 ) ) + vec3( 0.12, 0.5, 0.28 ) * exp( - pow( ( above - 0.0125 ) / 0.0022, 2.0 ) ) * 0.12;
    air += mix( vec3( 1.0, 0.36, 0.1 ), vec3( 1.0, 0.86, 0.62 ), pow( side, 40.0 ) ) * low * pow( side, 9.0 ) * 2.2;
    color += air * glow;
    cover = max( cover, clamp( max( air.r, max( air.g, air.b ) ), 0.0, 1.0 ) * glow );
  }
  gl_FragColor = vec4( color / max( cover, 0.001 ), cover );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.95, 48, 32), material);
  mesh.renderOrder = -10;
  mesh.onBeforeRender = () => { time.value = (performance.now() / 1000) % 3600; };
  return mesh;
}

/** Desde una órbita baja: estrellas por arriba, el planeta de noche llenándolo todo por debajo y el sol a punto de salir por el borde. */
export function createOrbitSky(theme: Theme, sun: THREE.Vector3, radius: number, stars: THREE.Object3D): THREE.Object3D[] {
  const time = { value: 0 }, vault = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshBasicMaterial({ map: starTexture(css(theme.skyTop), css(theme.skyHorizon)), side: THREE.BackSide, ...FLAT }));
  const place = sun.clone().normalize().multiplyScalar(radius * 0.9), out: THREE.Object3D[] = [vault, stars, planet(sun, radius, time)];
  for (const [wide, high, color, opacity] of [[9000, 9000, 0xff9a5a, 0.5], [3300, 3300, 0xffe6c8, 0.95], [16000, 420, 0xffc89a, 0.55]] as const) {
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, ...FLAT }));
    flare.position.copy(place);
    flare.scale.set(wide, high, 1);
    flare.renderOrder = -9;
    out.push(flare);
  }
  // La luna, enfrente del sol: llena el lado al que se corre por el astillero.
  const moon = new THREE.Mesh(new THREE.CircleGeometry(1500, 64), new THREE.MeshBasicMaterial({ map: moonTexture(), color: 0xd8dcea, transparent: true, ...FLAT }));
  moon.position.copy(MOON_AT).multiplyScalar(radius * 0.9);
  moon.lookAt(0, 0, 0);
  moon.renderOrder = -9;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x5a6a94, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, ...FLAT }));
  halo.position.copy(moon.position);
  halo.scale.setScalar(7600);
  halo.renderOrder = -10;
  out.push(halo, moon);
  return out;
}
