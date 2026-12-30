import type { Rendered } from './score';

/** Muestras a cada lado con las que se calcula cada una de las nuevas. */
const REACH = 12;
/** Por debajo de esto, el paso que hace el navegador hasta la velocidad de la tarjeta de sonido se oye áspero: une las muestras con rectas. */
const ENOUGH = 40_000;

/** Lo que pesa cada muestra en la que va a medio camino: un seno cardinal con ventana de Blackman. Suman uno. */
const WEIGHTS = ((): Float32Array => {
  const raw = Array.from({ length: REACH }, (_, i) => {
    const x = i + 0.5, t = Math.PI * x, u = x / REACH;
    return (Math.sin(t) / t) * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u));
  });
  const sum = 2 * raw.reduce((a, b) => a + b, 0);
  return Float32Array.from(raw, (w) => w / sum);
})();

function double({ samples, rate, loop }: Rendered): Rendered {
  // Si se repite, el final se alarga con lo que sigue tras volver, y la repetición se corre un poco: así, a los dos lados del salto, las muestras de
  // alrededor son las mismas y la costura queda exacta.
  const [start, end] = loop ?? [0, samples.length], turn = end - start, body = loop ? end + REACH : end, padded = new Float32Array(body + 2 * REACH);
  padded.set(samples.subarray(0, end), REACH);
  if (loop) for (let i = end; i < body + REACH; i++) padded[REACH + i] = samples[start + ((i - start) % turn)];
  const out = new Float32Array(body * 2);
  for (let i = 0; i < body; i++) {
    const at = i + REACH;
    let sum = 0;
    for (let k = 0; k < REACH; k++) sum += WEIGHTS[k] * (padded[at - k] + padded[at + 1 + k]);
    out[i * 2] = padded[at];
    out[i * 2 + 1] = sum;
  }
  return { samples: out, rate: rate * 2, loop: loop ? [(start + REACH) * 2, body * 2] : null };
}

/** El mismo sonido con las muestras que hagan falta para que se oiga limpio. */
export function refined(sound: Rendered): Rendered {
  let out = sound;
  while (out.rate < ENOUGH) out = double(out);
  return out;
}
