import * as THREE from 'three';
import { Vec3, clamp } from '../../math/vec3';
import { strut } from '../islands';
import type { MeshBuilder } from '../meshBuilder';
import type { Bulbs } from './bulbs';
import { livingSkin } from './monument';

/** Contorno de la calavera alrededor de la boca: ángulo desde abajo, en grados, y distancia al centro de la boca. Es igual por los dos lados. */
const OUTLINE: ReadonlyArray<readonly [number, number]> = [[0, 1180], [28, 1190], [50, 1130], [72, 1170], [95, 1290], [115, 1480], [135, 1760], [155, 2050], [180, 2170]];
/** La boca es el hueco del túnel, con holgura para los dientes. */
const MOUTH = 790;
const AROUND = 112;
const DEEP = 16;
/** Los ojos, medidos desde el centro de la boca, y lo que se hunden. */
const EYE = { side: 560, up: 1210, radius: 300, sink: 210 } as const;

const outlineAt = (turn: number): number => {
  const a = Math.abs(((turn * 360 + 180) % 360) - 180);
  for (let i = 1; i < OUTLINE.length; i++) {
    const [a0, r0] = OUTLINE[i - 1], [a1, r1] = OUTLINE[i];
    if (a <= a1) { const t = (a - a0) / (a1 - a0), s = t * t * (3 - 2 * t); return r0 + (r1 - r0) * s; }
  }
  return OUTLINE[OUTLINE.length - 1][1];
};

/** Cuánto sobresale la cara en cada punto: abombada, con las cuencas hundidas, el hueco de la nariz y los pómulos marcados. */
function relief(u: number, v: number, t: number): number {
  const well = (x: number, y: number, r: number): number => { const d = Math.hypot(u - x, v - y) / r; return Math.exp(-(d ** 4)); };
  let out = 420 * Math.sin(Math.PI * clamp(0.12 + 0.86 * t, 0, 1)) ** 0.7;
  for (const s of [1, -1]) out += 170 * well(s * 800, 560, 380) + 110 * well(s * 520, EYE.up + 380, 330) - (EYE.sink + 200) * well(s * EYE.side, EYE.up, EYE.radius * 1.12);
  return out - 260 * well(0, 960, 125);
}

/** Pintura de la cara, en miles de unidades desde el centro de la boca: hueso oscuro, ojos que siguen a quien llega, espirales en las mejillas y puntadas. */
const PAINT = `
  float far = length( vToEye );
  vec2 p = vUv, q = vec2( abs( p.x ), p.y );
  vec3 side = normalize( vSide );
  float key = 0.5 + 0.5 * dot( side, normalize( vec3( - 0.6, 0.62, 0.3 ) ) ), rim = pow( 1.0 - abs( dot( side, vToEye / far ) ), 2.0 );
  vec3 bone = mix( vec3( 0.075, 0.05, 0.11 ), vec3( 0.2, 0.165, 0.18 ), key ) * ( 0.6 + 0.55 * drift( p * 7.0 + 40.0 ) );
  // Grietas: por donde el ruido cambia de lado.
  float crack = abs( drift( p * 4.3 + 11.0 ) + 0.35 * drift( p * 13.0 + 70.0 ) - 0.68 );
  color = bone * ( 0.16 + 0.95 * key * key ) * mix( 0.25, 1.0, smoothstep( 0.0, 0.022, crack ) ) + vec3( 0.1, 0.34, 0.14 ) * rim * 0.4;
  // Resplandor de la boca, que es por donde se entra.
  float away = length( p ) - ${(MOUTH / 1000).toFixed(3)};
  color += vec3( 0.12, 1.0, 0.32 ) * ( exp( - max( 0.0, away ) * 8.5 ) * ( 0.5 + 0.15 * sin( time * 2.3 ) ) );
  // Cuencas negras y, dentro, un ojo de brasa con la pupila puesta en quien mira.
  vec2 eye = vec2( ${(EYE.side / 1000).toFixed(3)} * sign( p.x ), ${(EYE.up / 1000).toFixed(3)} ), d = p - eye;
  float socket = length( d ) / ${(EYE.radius / 1000).toFixed(3)};
  color *= smoothstep( 0.8, 1.15, socket );
  vec2 aim = clamp( vec2( vToEye.z, vToEye.y - 900.0 ) / max( 900.0, abs( vToEye.x ) ), - 1.0, 1.0 ) * 0.085;
  float ball = length( d - aim * 0.5 ) / ${(EYE.radius / 1000).toFixed(3)}, slit = length( ( d - aim ) * vec2( 2.6, 1.0 ) ) / ${(EYE.radius / 1000).toFixed(3)}, blink = step( 0.035, fract( time * 0.17 ) );
  color += ( vec3( 1.0, 0.5, 0.06 ) * exp( - ball * ball * 5.0 ) * 1.7 + vec3( 1.0, 0.16, 0.02 ) * ( 1.0 - smoothstep( 0.7, 0.8, ball ) ) * 0.35 ) * smoothstep( 0.24, 0.34, slit ) * blink;
  float brim = abs( socket - 1.0 );
  color += vec3( 1.0, 0.24, 0.5 ) * ( 1.0 - smoothstep( 0.03, 0.055, brim ) ) * 1.1;
  // Espirales de neón en las mejillas.
  vec2 c = q - vec2( 0.86, 0.5 );
  float cr = length( c ), ca = atan( c.y, c.x ) / 6.2832, coil = abs( fract( cr / 0.075 - ca + time * 0.25 ) - 0.5 );
  color += vec3( 1.0, 0.16, 0.42 ) * ( 1.0 - smoothstep( 0.1, 0.17, coil ) ) * ( 1.0 - smoothstep( 0.2, 0.215, cr ) ) * 1.15;
  // Rombos de bufón que cruzan los ojos, y puntadas por el medio de la frente.
  float gem = abs( q.x - 0.56 ) / 0.1 + abs( p.y - 1.21 ) / 0.52;
  color += vec3( 0.42, 0.16, 1.0 ) * ( 1.0 - smoothstep( 0.03, 0.06, abs( gem - 1.0 ) ) ) * step( 1.12, socket ) * 1.1;
  float stitch = ( 1.0 - smoothstep( 0.05, 0.062, q.x ) ) * smoothstep( 0.35, 0.42, abs( fract( p.y * 9.0 ) - 0.5 ) ) * step( 1.42, p.y ) + ( 1.0 - smoothstep( 0.008, 0.014, q.x ) ) * step( 1.42, p.y );
  color = mix( color, vec3( 0.01 ), min( 1.0, stitch ) * 0.85 );
  float nose = max( abs( p.x ) * 1.25 + ( p.y - 1.1 ), 0.86 - p.y );
  color *= smoothstep( - 0.02, 0.02, nose );
  if ( ! gl_FrontFacing ) color = vec3( 0.03, 0.026, 0.036 ) * ( 0.4 + key );`;

/** Cuerno del gorro: sale de la frente, cae hacia fuera y acaba en un cascabel. */
interface Horn { readonly path: ReadonlyArray<readonly [number, number, number]>; readonly thick: number; readonly tones: readonly [number, number] }
const HORNS: readonly Horn[] = [
  { path: [[0, 1850, 60], [60, 2500, 10], [-40, 3100, -60], [120, 3560, 0], [420, 3700, 120]], thick: 430, tones: [0x5a1430, 0xa8781c] },
  { path: [[-560, 1650, 40], [-1050, 2350, 0], [-1700, 2620, -40], [-2280, 2280, 40], [-2480, 1700, 160]], thick: 400, tones: [0x3a1c70, 0x126a5c] },
  { path: [[560, 1650, 40], [1050, 2350, 0], [1700, 2620, -40], [2280, 2280, 40], [2480, 1700, 160]], thick: 400, tones: [0x126a5c, 0x3a1c70] },
];

/**
 * La cara del tren fantasma: una calavera con gorro de bufón y la boca abierta alrededor del túnel. Mira hacia -x, que es por donde se llega.
 * @param mouth centro del túnel en su entrada; @param clear lo que hay que dejar libre desde ese centro
 */
export function raiseFace(group: THREE.Group, solid: MeshBuilder, glow: MeshBuilder, bulbs: Bulbs, time: { value: number }, mouth: Vec3, clear: number, ground: number): void {
  const place = (u: number, v: number, out: number): Vec3 => new Vec3(mouth.x - out, mouth.y + v, mouth.z + u);
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= DEEP; i++) for (let k = 0; k <= AROUND; k++) {
    const turn = k / AROUND, a = turn * Math.PI * 2, t = i / DEEP, r = MOUTH + (outlineAt(turn) - MOUTH) * t, u = Math.sin(a) * r, v = -Math.cos(a) * r, p = place(u, v, relief(u, v, t));
    position.push(p.x, p.y, p.z);
    uv.push(u / 1000, v / 1000);
    if (i < DEEP && k < AROUND) { const n = i * (AROUND + 1) + k; index.push(n, n + AROUND + 1, n + 1, n + 1, n + AROUND + 1, n + AROUND + 2); }
  }
  const face = new THREE.BufferGeometry();
  face.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  face.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  face.setIndex(index);
  face.computeVertexNormals();
  group.add(new THREE.Mesh(face, livingSkin(time, PAINT, THREE.DoubleSide)));

  // Dientes por arriba y por los lados de la boca: nunca llegan al hueco del túnel.
  const teeth = 18, tip = Math.max(clear, MOUTH - 135);
  for (let i = 0; i < teeth; i++) {
    const a0 = (0.2 + (0.6 * i) / teeth) * Math.PI * 2, a1 = (0.2 + (0.6 * (i + 1)) / teeth) * Math.PI * 2, am = (a0 + a1) / 2, spot = (a: number, r: number, out: number): Vec3 => place(Math.sin(a) * r, -Math.cos(a) * r, out);
    const root0 = spot(a0 + 0.012, MOUTH + 14, 170), root1 = spot(a1 - 0.012, MOUTH + 14, 170), low = spot(am, tip, 230), back0 = spot(a0 + 0.012, MOUTH + 14, 60), back1 = spot(a1 - 0.012, MOUTH + 14, 60);
    solid.tri(root0, low, root1, 0xfff0d8); solid.tri(root0, root1, low, 0xfff0d8);
    solid.tri(back0, root0, low, 0xc4b498); solid.tri(back0, low, root0, 0xc4b498); solid.tri(root1, back1, low, 0xc4b498); solid.tri(root1, low, back1, 0xc4b498);
  }
  // Bombillas por el borde de la boca y por el contorno.
  for (let i = 0; i < 64; i++) { const a = (0.12 + (0.76 * i) / 63) * Math.PI * 2; bulbs.put(place(Math.sin(a) * (MOUTH + 45), -Math.cos(a) * (MOUTH + 45), 235), 0x6aff7a, i / 6, 46); }
  for (let i = 0; i < 96; i++) { const turn = (i + 0.5) / 96, a = turn * Math.PI * 2, r = outlineAt(turn) + 26, v = -Math.cos(a) * r; if (mouth.y + v > ground + 60) bulbs.put(place(Math.sin(a) * r, v, 70), 0xffb52e, -i / 6, 44); }

  // El gorro, a gajos de dos colores.
  for (const { path, thick, tones } of HORNS) {
    const curve = new THREE.CatmullRomCurve3(path.map(([u, v, out]) => { const { x, y, z } = place(u, v, out + 130); return new THREE.Vector3(x, y, z); })), n = 26, sides = 12, frames = curve.computeFrenetFrames(n);
    const ring = (i: number, k: number): Vec3 => {
      const t = i / n, c = curve.getPoint(t), r = thick * (1 - t) ** 0.72 * (0.62 + 0.38 * Math.cos(t * 1.2)) + 46, a = (k / sides) * Math.PI * 2, { normals, binormals } = frames;
      return new Vec3(c.x + (normals[i].x * Math.cos(a) + binormals[i].x * Math.sin(a)) * r, c.y + (normals[i].y * Math.cos(a) + binormals[i].y * Math.sin(a)) * r, c.z + (normals[i].z * Math.cos(a) + binormals[i].z * Math.sin(a)) * r);
    };
    for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) solid.quad(ring(i, k), ring(i, k + 1), ring(i + 1, k + 1), ring(i + 1, k), tones[Math.floor(i / 3 + k / (sides / 2)) % 2]);
    for (let i = 2; i < n; i += 3) for (let k = 0; k < sides; k++) strut(glow, ring(i, k), ring(i, k + 1), 14, 0xffa630);
    const end = curve.getPoint(1), ball = (lat: number, lon: number): Vec3 => new Vec3(end.x + Math.cos(lat) * Math.cos(lon) * 150, end.y - 60 + Math.sin(lat) * 150, end.z + Math.cos(lat) * Math.sin(lon) * 150);
    for (let i = 0; i < 8; i++) for (let k = 0; k < 14; k++) {
      const [a, b] = [i, i + 1].map((j) => (j / 8 - 0.5) * Math.PI), [c, d] = [k, k + 1].map((j) => (j / 14) * Math.PI * 2);
      (i === 3 ? glow : solid).quad(ball(a, d), ball(a, c), ball(b, c), ball(b, d), i === 3 ? 0xffd27a : 0xb87e18);
    }
  }
  // Andamio por detrás, que es lo que se ve al salir.
  for (const u of [-900, -300, 300, 900]) {
    const high = u * u > 400000 ? 1500 : 1750;
    if (Math.abs(u) > MOUTH) strut(solid, place(u, ground - mouth.y, -260), place(u, high, -180), 60, 0x2c2632);
    strut(solid, place(u, high, -180), place(u * 0.9, high + 60, 200), 40, 0x2c2632);
  }
  for (const v of [1050, 1500]) strut(solid, place(-1150, v, -220), place(1150, v, -220), 46, 0x2c2632);
}
