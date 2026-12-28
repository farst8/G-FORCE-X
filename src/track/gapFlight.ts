import { KMH_PER_UNIT } from '../physics/constants';
import { BALANCED, computeStats } from '../physics/machine';
import { PILOT_RULES } from '../physics/rules';
import { Vehicle } from '../physics/vehicle';
import { Autopilot } from './autopilot';
import { CornerLimits } from './cornerLimits';
import type { Track, TrackSpan } from './track';
import { createFrame } from './track';

/** Velocidades de llegada a la rampa que se prueban, en km/h, y cada cuánto. */
const SPEEDS = [400, 1200] as const, STEP = 50;
/** Dónde se sale, antes de que empiece la rampa; pasos de vuelo, como mucho, y los que hay que seguir rodando al otro lado. */
const RUN_UP = 600, LONGEST = 400, SETTLED = 40;
/** Unidades por paso a las que se va, como poco, hasta llegar a la rampa. */
const SLOWEST = 12;
/** El motor puesto entero para correr: es el que menos empuja en el aire, y el que antes se queda corto. Lo que pasa él lo pasan todos. */
const ENGINE = 1;
/** A lo que se sigue después de caer, en km/h: importa haber llegado, no la curva que venga. */
const AFTER = 700;

/** Lo que se corre antes de una rampa para ver a cuánto se llega a ella, y a lo que se empieza, en km/h. */
const APPROACH = 9000, ENTRY = 500;
/** Carril de quien va por un lado, en semianchos: cae más cerca del borde. */
const ASIDE = -0.6;

const rampOf = (track: Track, { start }: TrackSpan): number => track.zones.jumps.find(({ lip }) => lip === start)?.start ?? start;

/** Corre hasta pasar un salto al vacío. @param limit a cuánto se puede ir en cada sitio, en km/h @returns si se cae al otro lado y se sigue corriendo */
function run(track: Track, { start: lip, length }: TrackSpan, from: number, kmh: number, lane: number, limit: (s: number) => number): boolean {
  const v = new Vehicle(track, computeStats(BALANCED, ENGINE), PILOT_RULES), pilot = new Autopilot(track), before = track.wrap(lip - from);
  v.reset(from);
  v.vel.copy(v.basis.forward).scale(kmh / KMH_PER_UNIT);
  for (let steps = 0, landed = 0; steps < LONGEST + before / SLOWEST; steps++) {
    const past = track.wrap(v.s - lip), beyond = past > length && past < track.length / 2;
    v.step(pilot.drive(v, lane * v.surface.halfWidth, beyond ? AFTER : limit(v.s)));
    v.energy = 100;
    if (v.status !== 'racing') return false;
    if (beyond && !v.airborne && ++landed >= SETTLED) return true;
  }
  return false;
}

/** ¿Se pasa un salto al vacío llegando a la rampa a esa velocidad, en km/h? El piloto automático lleva el morro a donde vuelve a empezar la pista. */
export const clearsGap = (track: Track, gap: TrackSpan, kmh: number): boolean => run(track, gap, track.wrap(rampOf(track, gap) - RUN_UP), kmh, 0, () => kmh);

/** ¿Lo pasa hasta el más lento, tal como se llega a él corriendo? Si está al principio de la vuelta, saliendo desde parado. */
export function reachesGap(track: Track, gap: TrackSpan): boolean {
  const ramp = rampOf(track, gap), corners = new CornerLimits(track), limit = (s: number): number => corners.at(s) * KMH_PER_UNIT, frame = createFrame();
  if (ramp < APPROACH) return run(track, gap, 0, 0, ASIDE, limit);
  // Donde se empieza tiene que haber una pista corriente.
  for (let from = ramp - APPROACH; from > 0; from -= RUN_UP) {
    if (track.isGap(from) || track.isGap(from - RUN_UP) || track.isLoop(from) || Math.abs(track.sample(from, frame).bend) > 0.01) continue;
    return run(track, gap, from, Math.min(ENTRY, limit(from)), ASIDE, limit);
  }
  return run(track, gap, 0, 0, ASIDE, limit);
}

/** Desde qué velocidad se pasa un salto al vacío, en km/h; nulo si no se pasa a ninguna: es muy largo, o la pista se va hacia un lado. */
export function gapSpeed(track: Track, gap: TrackSpan): number | null {
  // Cuanto más deprisa, más lejos: se busca partiendo por la mitad.
  let low = 0, high = (SPEEDS[1] - SPEEDS[0]) / STEP + 1;
  const top = high, at = (k: number): number => SPEEDS[0] + k * STEP;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (clearsGap(track, gap, at(middle))) high = middle;
    else low = middle + 1;
  }
  return low < top ? at(low) : null;
}
