import * as THREE from 'three';
import type { EnergyMeter } from '../hud/energyMeter';

/** Lo que las llamas y el resplandor se salen de la barra, en altos de barra: a los lados, por arriba y por abajo. */
const ROOM = { side: 1.5, over: 2.3, under: 1.1 } as const;
/** Parte de la energía que cuesta un turbo (physics/constants.ts, BOOST_ENERGY_COST por BOOST_STEPS): cada muesca es uno. */
const NOTCH = 0.15;

const VERTEX = `
uniform vec4 place;
varying vec2 vAt;
uniform vec4 field;
void main() {
  vAt = mix( field.xy, field.zw, position.xy );
  gl_Position = vec4( mix( place.xy, place.zw, position.xy ), 0.0, 1.0 );
}`;

/**
 * Barra de energía al estilo de los juegos de carreras de choques: un tubo de cristal inclinado lleno de plasma que corre hacia la punta, con hilos
 * al rojo blanco, chispas y llamas que se escapan por arriba. Las llamas solo asoman cuando la energía ya se puede gastar, y rugen con el turbo.
 * Todo se mide en altos de barra; la imagen va premultiplicada: lo que suma luz no tapa lo de detrás.
 */
const FRAGMENT = `
precision highp float;
varying vec2 vAt;
uniform vec4 field;
uniform float span;
uniform float level;
uniform float ember;
uniform float surge;
uniform float charge;
uniform float low;
uniform float armed;
uniform float flash;
uniform float time;
uniform float flow;
uniform float dot1;
uniform vec3 surgeHue;

float hash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float value( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float turbulence( vec2 p ) { return 0.52 * value( p ) + 0.3 * value( p * 2.03 + 7.1 ) + 0.18 * value( p * 4.1 + 3.7 ); }

void main() {
  // Tubo inclinado: las coordenadas se enderezan. y va de 0, abajo, a 1, arriba.
  float y = vAt.y, x = vAt.x - ( y - 0.5 ) * 0.34;
  float soft = dot1 * 0.9;
  vec2 side = abs( vec2( x - span * 0.5, y - 0.5 ) ) - vec2( span * 0.5, 0.5 ) + 0.2;
  float shell = length( max( side, 0.0 ) ) + min( max( side.x, side.y ), 0.0 ) - 0.2;
  float inside = smoothstep( soft, -soft, shell );

  // El plasma: dos corrientes que se retuercen una a otra.
  vec2 run = vec2( x * 0.85 - flow, y * 1.5 );
  float bend = turbulence( run * 0.9 + vec2( 0.0, time * 0.35 ) );
  float smoke = turbulence( run * vec2( 0.9, 1.5 ) + vec2( bend * 1.7, bend * 0.9 - time * 0.5 ) );
  float thread = pow( max( 0.0, 1.0 - abs( 2.0 * turbulence( run * vec2( 0.62, 1.15 ) + vec2( -flow * 0.35, bend * 2.2 ) ) - 1.0 ) ), 7.0 );

  float lick = ( value( vec2( y * 2.6, time * 5.0 ) ) - 0.5 ) * ( 0.35 + 0.8 * surge );
  float tip = level * span, ahead = x - tip - lick * smoothstep( 0.0, 0.6, tip );
  float filled = smoothstep( soft * 1.5, -soft * 1.5, ahead ) * step( 0.002, level );

  // Colores: verde eléctrico; naranja al rojo con poca; rosa al recargar; el del turbo mientras empuja.
  vec3 hue = vec3( 0.05, 1.0, 0.42 ), deep = vec3( 0.0, 0.3, 0.26 );
  hue = mix( hue, vec3( 0.12, 0.78, 1.0 ), ( 1.0 - armed ) * 0.85 );
  deep = mix( deep, vec3( 0.01, 0.16, 0.42 ), ( 1.0 - armed ) * 0.85 );
  float beat = 0.5 + 0.5 * sin( time * 9.0 );
  hue = mix( hue, vec3( 1.0, 0.26, 0.06 ), low );
  deep = mix( deep, vec3( 0.42, 0.02, 0.0 ), low );
  hue = mix( hue, surgeHue, surge * 0.9 );
  deep = mix( deep, surgeHue * 0.34, surge * 0.8 );
  hue = mix( hue, vec3( 1.0, 0.32, 0.78 ), charge );
  deep = mix( deep, vec3( 0.42, 0.02, 0.3 ), charge );

  float tube = 1.0 - pow( abs( y * 2.0 - 1.0 ), 2.6 );
  float heat = 0.2 + 0.62 * smoke * tube + 0.75 * thread * ( 0.45 + 0.55 * tube ) + 0.24 * surge * tube;
  heat *= mix( 1.0, 0.72 + 0.5 * beat, low * ( 1.0 - charge ) );
  // La punta va al rojo blanco, y arrastra detrás su calor.
  float front = exp( -max( 0.0, -ahead ) * 1.25 ) * filled;
  heat += front * ( 0.55 + 0.5 * surge );
  vec3 plasma = mix( deep, hue, smoothstep( 0.12, 0.72, heat ) );
  plasma = mix( plasma, vec3( 1.0 ), smoothstep( 0.74, 1.35, heat ) * 0.92 );
  plasma += hue * 0.3 * smoothstep( 0.8, 1.0, y ) * smoke;

  // Fondo de cristal oscuro, lo recién perdido ardiendo, y el plasma.
  vec3 light = vec3( 0.0 );
  float cover = 0.66 * inside;
  float lost = smoothstep( soft * 1.5, -soft * 1.5, x - ember * span ) * ( 1.0 - filled ) * inside * step( level + 0.003, ember );
  vec3 burning = mix( vec3( 0.9, 0.12, 0.02 ), vec3( 1.0, 0.86, 0.5 ), smoothstep( 0.35, 0.75, smoke + 0.35 * flash ) );
  light += burning * lost * ( 0.55 + 0.6 * smoke );
  light += plasma * filled * inside;
  cover = max( cover, max( filled, lost * 0.85 ) * inside );

  // Muescas: una por turbo que cabe. Oscuras sobre el plasma y claras sobre el hueco.
  float step1 = span * ${NOTCH.toFixed(2)}, near = abs( mod( x + step1 * 0.5, step1 ) - step1 * 0.5 );
  float notch = smoothstep( dot1 * 1.3, dot1 * 0.4, near ) * step( step1 * 0.5, x ) * step( x, span * 0.95 ) * inside;
  light = mix( light, light * 0.35 + hue * 0.05, notch * filled * 0.8 );
  light += hue * notch * ( 1.0 - filled ) * 0.3;

  // Borde del tubo y brillo del cristal.
  float rim = smoothstep( dot1 * 2.0, dot1 * 0.6, abs( shell + dot1 * 0.8 ) );
  light += mix( vec3( 0.42, 0.52, 0.66 ), mix( hue, vec3( 1.0 ), 0.35 ), 0.35 + 0.5 * filled ) * rim * ( 0.5 + 0.5 * surge + 0.3 * charge );
  light += vec3( 1.0 ) * inside * 0.2 * smoothstep( 0.2, 0.0, abs( y - 0.8 ) ) * ( 0.35 + filled );

  // Llamas que se escapan por arriba, tumbadas por la carrera.
  float over = y - 0.9, lean = x + over * 0.9;
  float power = 0.2 * armed + 0.9 * surge + 0.65 * charge + 0.35 * low * armed;
  float root = smoothstep( 0.1, 1.2, x ) * smoothstep( 0.25, -0.5, x - tip );
  float tongue = turbulence( vec2( lean * 1.15 - flow * 1.35, over * 0.8 - time * ( 1.6 + 2.2 * surge ) ) );
  float tall = ( 0.12 + 1.9 * power * tongue * tongue * 1.7 ) * root;
  float fire = over > 0.0 ? smoothstep( tall, tall * 0.15, over ) * root * smoothstep( 0.05, 0.4, power + tongue * 0.3 ) : 0.0;
  fire *= 1.0 - inside;
  light += mix( hue, vec3( 1.0 ), 0.5 * smoothstep( 0.5, 0.0, over / max( 0.05, tall ) ) ) * fire * ( 0.35 + 0.75 * power );

  // Chispas que salen de la punta con el turbo o la recarga.
  float sparks = 0.0;
  for ( int i = 0; i < 7; i ++ ) {
    float k = float( i ), life = fract( time * ( 1.1 + 0.23 * k ) + k * 0.37 ), seed = floor( time * ( 1.1 + 0.23 * k ) + k * 0.37 );
    vec2 way = vec2( ( hash( vec2( seed, k ) ) - 0.62 ) * 3.6, 0.3 + hash( vec2( k, seed ) ) * 1.7 ) * life;
    vec2 off = vec2( x + ( y - 0.5 ) * 0.34 - tip, y - 0.5 ) - way;
    sparks += ( 1.0 - life ) * exp( -dot( off, off ) * 190.0 );
  }
  light += mix( hue, vec3( 1.0 ), 0.6 ) * sparks * min( 1.0, surge + charge );

  // Resplandor alrededor de lo lleno, y destello en la punta.
  vec2 away = vec2( max( max( -x, x - tip ), 0.0 ), max( max( -y, y - 1.0 ), 0.0 ) );
  float halo = exp( -length( away ) * 2.6 ) * ( 1.0 - inside ) * step( 0.002, level );
  light += hue * halo * ( 0.2 + 0.4 * surge + 0.3 * charge + 0.22 * low * beat + 0.8 * flash );
  float flare = exp( -length( vec2( ahead * 1.1, ( y - 0.5 ) * 1.5 ) ) * 3.2 ) * step( 0.002, level );
  light += mix( hue, vec3( 1.0 ), 0.55 ) * flare * ( 0.24 + 0.6 * surge + 0.35 * charge );
  light += mix( hue, vec3( 1.0 ), 0.7 ) * filled * inside * flash * 0.75;

  // Nada llega al borde de su recuadro: se vería el corte.
  vec2 margin = min( vAt - field.xy, field.zw - vAt );
  light *= max( inside, smoothstep( 0.0, 0.75, min( margin.x, margin.y ) ) );
  gl_FragColor = vec4( min( light, vec3( 1.0 ) ), clamp( cover, 0.0, 1.0 ) );
}`;

/** Dibuja las barras de energía de los jugadores encima de la imagen terminada, cada una donde le deja sitio su marcador. */
export class EnergyBars {
  private readonly scene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly uniforms = {
    place: { value: new THREE.Vector4() }, field: { value: new THREE.Vector4() }, span: { value: 10 }, dot1: { value: 0.05 },
    level: { value: 1 }, ember: { value: 1 }, surge: { value: 0 }, charge: { value: 0 }, low: { value: 0 }, armed: { value: 0 }, flash: { value: 0 },
    time: { value: 0 }, flow: { value: 0 }, surgeHue: { value: new THREE.Color() },
  };
  /** Lo que lleva corrido el plasma de cada barra: va más deprisa con el turbo, y no puede dar saltos al cambiar de paso. */
  private readonly flows: number[] = [];
  private last = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly tones: Readonly<Record<EnergyMeter['kind'], number>>) {
    const square = new THREE.BufferGeometry();
    square.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    const mesh = new THREE.Mesh(square, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    // Preparar el sombreador en plena carrera sería un tirón.
    renderer.compile(this.scene, this.flat);
  }

  /** @param seconds reloj de la animación */
  draw(meters: readonly EnergyMeter[], seconds: number): void {
    const { renderer, uniforms: u } = this, lapse = Math.min(0.1, Math.max(0, seconds - this.last)), size = renderer.getSize(new THREE.Vector2());
    this.last = seconds;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, size.x, size.y);
    meters.forEach((meter, i) => {
      const { rect: { left, top, width, height }, surge, charge, low } = meter;
      this.flows[i] = ((this.flows[i] ?? i * 3) + lapse * (1.1 + 5.4 * surge + 2.2 * charge + 0.8 * low)) % 4096;
      if (width === 0 || height === 0) return;
      const x0 = left - ROOM.side * height, x1 = left + width + ROOM.side * height, y0 = top - ROOM.over * height, y1 = top + height + ROOM.under * height;
      u.place.value.set((x0 / size.x) * 2 - 1, 1 - (y1 / size.y) * 2, (x1 / size.x) * 2 - 1, 1 - (y0 / size.y) * 2);
      u.field.value.set(-ROOM.side, -ROOM.under, width / height + ROOM.side, 1 + ROOM.over);
      u.span.value = width / height;
      // Un píxel de la imagen, en altos de barra.
      u.dot1.value = 1 / (height * renderer.getPixelRatio());
      for (const key of ['level', 'ember', 'surge', 'charge', 'low', 'armed', 'flash'] as const) u[key].value = meter[key];
      u.time.value = seconds % 600;
      u.flow.value = this.flows[i];
      u.surgeHue.value.setHex(this.tones[meter.kind], THREE.LinearSRGBColorSpace);
      renderer.render(this.scene, this.flat);
    });
  }
}
