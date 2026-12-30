/**
 * Fuego animado que sirve de fondo a los submenús, como el de los del original.
 * Es dibujo nuestro, calculado: ruido suave que sube, más caliente cuanto más abajo. Se pinta en pequeño y lo amplía el navegador.
 */
const WIDTH = 176;
const HEIGHT = 104;
/** Fotogramas del fuego por segundo: más no se nota, y así cuesta poco. */
const RATE = 24;
/** Lado de la cuadrícula del ruido, que se repite sin costura; potencia de dos. */
const GRID = 64;
/** Colores del fuego, de frío a caliente: cuánto calor y su rojo, verde y azul. */
const RAMP = [
  [0, 0, 0, 0], [0.16, 38, 0, 0], [0.34, 150, 12, 0], [0.5, 232, 52, 0], [0.66, 255, 140, 8], [0.82, 255, 226, 60], [1, 255, 255, 232],
] as const;

const PALETTE = Uint8ClampedArray.from({ length: 256 * 3 }, (_, k) => {
  const heat = Math.floor(k / 3) / 255, channel = 1 + (k % 3), next = Math.max(1, RAMP.findIndex(([at]) => at >= heat)), from = RAMP[next - 1], to = RAMP[next];
  return from[channel] + ((to[channel] - from[channel]) * (heat - from[0])) / (to[0] - from[0]);
});

/** Valores al azar, siempre los mismos. */
const NOISE = (() => {
  let seed = 20261230;
  return Float32Array.from({ length: GRID * GRID }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
})();

/** Ruido suave entre 0 y 1. */
function noise(x: number, y: number): number {
  const left = Math.floor(x), top = Math.floor(y), fx = x - left, fy = y - top, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), mask = GRID - 1;
  const a = left & mask, b = (left + 1) & mask, c = (top & mask) * GRID, d = ((top + 1) & mask) * GRID;
  const high = NOISE[c + a] + (NOISE[c + b] - NOISE[c + a]) * u, low = NOISE[d + a] + (NOISE[d + b] - NOISE[d + a]) * u;
  return high + (low - high) * v;
}

/** Calor de un punto, de 0 a 1. @param x a lo ancho, en alturas; @param y de 0 arriba a 1 abajo; @param time segundos */
export function heatAt(x: number, y: number, time: number): number {
  // Las lenguas se balancean, más cuanto más altas.
  const sway = (noise(x * 2.2 + 9, y * 2 + time * 0.9) - 0.5) * 0.34 * (1.2 - y), at = x + sway;
  // Alargadas hacia arriba: mucho detalle a lo ancho y poco a lo alto.
  const tongues = noise(at * 6.5, y * 1.7 + time * 1.25) * 0.62 + noise(at * 13 + 31, y * 3.6 + time * 2.1) * 0.27 + noise(at * 27 + 7, y * 8 + time * 3.4) * 0.11;
  return Math.min(1, Math.max(0, y * 1.32 - 0.62 + (tongues - 0.28) * (1.25 - y * 0.35)));
}

export class Flames {
  readonly element = Object.assign(document.createElement('canvas'), { className: 'flames', width: WIDTH, height: HEIGHT });
  private readonly paint = this.element.getContext('2d');
  private readonly image = this.paint?.createImageData(WIDTH, HEIGHT) ?? null;
  /** Quien pide menos movimiento en su equipo lo ve quieto. */
  private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private frame = -1;

  /** Pinta el fuego si le toca. @param now milisegundos */
  update(now: number): void {
    const frame = this.still ? 0 : Math.floor((now / 1000) * RATE);
    if (frame === this.frame || !this.paint || !this.image) return;
    this.frame = frame;
    // El ruido se repite: con la vuelta en un múltiplo de su lado, no se ve el salto.
    const { data } = this.image, time = (frame / RATE) % (GRID * 20);
    for (let row = 0, at = 0; row < HEIGHT; row++) {
      for (let column = 0; column < WIDTH; column++, at += 4) {
        const color = Math.round(heatAt(column / HEIGHT, row / (HEIGHT - 1), time) * 255) * 3;
        data[at] = PALETTE[color];
        data[at + 1] = PALETTE[color + 1];
        data[at + 2] = PALETTE[color + 2];
        data[at + 3] = 255;
      }
    }
    this.paint.putImageData(this.image, 0, 0);
  }
}
