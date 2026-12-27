import * as THREE from 'three';
import { Vec3 } from '../../math/vec3';
import type { Living } from '../cityLife';
import { LIGHT_BLENDING } from '../wetRoad';

/** Bombillas de feria: puntos de luz que se encienden por turnos. Todas las de un sitio van en una sola llamada de dibujo. */
export class Bulbs implements Living {
  readonly group = new THREE.Group();
  private readonly spots: number[] = [];
  private readonly tones: number[] = [];
  private readonly beats: number[] = [];
  private readonly time = { value: 0 };
  private readonly tone = new THREE.Color();

  /** @param beat su turno: entre dos bombillas que se encienden a la vez hay una unidad; @param size cuánto abulta, en unidades */
  put({ x, y, z }: { readonly x: number; readonly y: number; readonly z: number }, color: number, beat: number, size = 34): void {
    this.spots.push(x, y, z);
    this.tone.set(color);
    this.tones.push(this.tone.r, this.tone.g, this.tone.b);
    this.beats.push(beat, size);
  }

  /** Guirnalda colgada entre dos puntos, con lo que cae en el medio. */
  string(from: Vec3, to: Vec3, sag: number, every: number, color: number, size = 34): void {
    const n = Math.max(2, Math.round(new Vec3().subVectors(to, from).length() / every)), p = new Vec3();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      p.lerpVectors(from, to, t);
      p.y -= sag * 4 * t * (1 - t);
      this.put(p, color, i / 6, size);
    }
  }

  /** Se llama cuando ya están todas. */
  hang(): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.spots, 3));
    geometry.setAttribute('tone', new THREE.Float32BufferAttribute(this.tones, 3));
    geometry.setAttribute('beat', new THREE.Float32BufferAttribute(this.beats, 2));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, ...LIGHT_BLENDING, uniforms: { time: this.time },
      vertexShader: `
attribute vec3 tone;
attribute vec2 beat;
uniform float time;
varying vec3 vTone;
void main() {
  vec4 view = viewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * view;
  float far = max( 1.0, - view.z ), on = pow( 0.5 + 0.5 * cos( 6.2832 * ( beat.x - time * 1.1 ) ), 2.0 );
  // De lejos no baja de un punto visible: lo que le falta de tamaño lo pierde de brillo.
  float size = beat.y * projectionMatrix[ 1 ][ 1 ] * 900.0 / far, shown = clamp( size, 2.6, 70.0 );
  gl_PointSize = shown * ( 0.75 + 0.25 * on );
  vTone = tone * ( 0.22 + 0.95 * on ) * min( 1.0, 0.25 + size / shown ) * exp( - far * 0.00005 ) * smoothstep( 40.0, 260.0, far );
}`,
      fragmentShader: `
varying vec3 vTone;
void main() {
  float away = length( gl_PointCoord - 0.5 ) * 2.0, core = 1.0 - smoothstep( 0.16, 0.34, away ), halo = pow( max( 0.0, 1.0 - away ), 2.4 );
  gl_FragColor = vec4( mix( vTone, vec3( dot( vTone, vec3( 0.4 ) ) ), 0.35 * core ) * ( core * 1.1 + halo * 0.5 ), 1.0 );
  #include <colorspace_fragment>
}`,
    }));
    points.frustumCulled = false;
    points.renderOrder = 3;
    this.group.add(points);
    return this;
  }

  animate(seconds: number): void { this.time.value = seconds % 1000; }
}
