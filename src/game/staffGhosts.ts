import { Basis, Vec3, clamp, lerp } from '../math/vec3';
import { HOVER_HEIGHT } from '../physics/constants';
import { COURSE_COUNT, GHOST_BYTES } from '../original/cartridge';
import type { StaffRun } from '../original/ghosts';
import { LEAD, STRIDE as STAFF_STRIDE, readGhosts } from '../original/ghosts';
import type { Track } from '../track/track';
import { createFrame, createSurfacePoint } from '../track/track';
import { Ghost, SAMPLE_BYTES, STRIDE, writeSample } from './ghost';

/**
 * Los fantasmas de los desarrolladores, leídos del cartucho de quien juega con sus pistas. El juego no los trae. En el original salía el de una
 * pista cuando tu récord bajaba de su tiempo más un 15 % (course_select.c, sUnlockedGhosts); aquí están todos desde el principio.
 */
const KEY = 'fantasmas-originales';

/** Las naves de cada uno, por el orden de los pilotos del original (fzx_game.h, Character; racer.c, sDefaultMachines), con nuestro número (race/roster.ts). */
const SHIPS_OF = [9, 10, 24, 25, 11, 30, 29, 27, 28, 15, 31, 46, 12, 38, 36, 49, 16, 33, 39, 40, 45, 37, 32, 19, 41, 34, 17, 13, 35, 44] as const;

/** Nada si aún no se ha mirado en el navegador. */
let runs: readonly StaffRun[] | null = null;

const encode = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};

/** Se queda con los del cartucho, o sin ninguno. @param lasting se guardan en el navegador; si no caben, valen hasta que se cierre el juego */
export function keepStaff(bytes: Uint8Array | null, lasting: boolean): void {
  runs = (bytes?.length === GHOST_BYTES ? readGhosts(bytes) : null) ?? [];
  if (bytes && runs.length === 0) console.warn('The staff ghosts in that file could not be read');
  if (!lasting) return;
  try {
    if (bytes && runs.length > 0) localStorage.setItem(KEY, encode(bytes));
    else localStorage.removeItem(KEY);
  } catch (error) { console.warn('The staff ghosts could not be kept:', error); }
}

export function forgetStaff(): void {
  runs = [];
  try { localStorage.removeItem(KEY); } catch { /* Tampoco se habían guardado. */ }
}

function all(): readonly StaffRun[] {
  if (runs) return runs;
  runs = [];
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) runs = readGhosts(Uint8Array.from(atob(saved), (letter) => letter.charCodeAt(0))) ?? [];
  } catch { /* Sin almacenamiento, o con lo guardado estropeado, no hay ninguno. */ }
  return runs;
}

export const hasStaff = (): boolean => all().length === COURSE_COUNT;
/** El de una pista, por su número en el cartucho. */
export const staffRun = (course: number): StaffRun | null => all()[course] ?? null;

/** Desde dónde sale quien corre a solas, por detrás de la meta y en el centro (racer.c, Racer_SetupStartPositions). */
const START = 146;
/** A qué altura va su nave sobre el asfalto: la nuestra flota algo más, y así se ven a la par. */
const RIDE = 8;
/** Por encima de esto vuela, y la pista que tiene más cerca puede no ser la suya. */
const FLYING = 60;
/** Muestras que se miran a cada lado para saber hacia dónde va: las posiciones van redondeadas, y entre dos seguidas temblaría. */
const REACH = 3;
/** Con menos que esto entre esas muestras está parado. */
const STILL = 12;

/** Su carrera en nuestra pista, que es la misma: cada posición, con la postura y lo recorrido, que el cartucho no guarda. */
export function staffGhost(run: StaffRun, track: Track): Ghost {
  const { moves, steps, laps, pilot } = run, count = moves.length / 3 + 1, { length } = track;
  const points: Vec3[] = [], ups: Vec3[] = [], reach: number[] = [], grounded: boolean[] = [], surface = createSurfacePoint(), pos = new Vec3();
  pos.copy(track.sample(length - START, createFrame()).pos);
  pos.set(Math.round(pos.x), Math.round(pos.y), Math.round(pos.z));
  let s = length - START, distance = -START;
  for (let i = 0; i < count; i++) {
    if (i > 0) pos.set(pos.x + moves[i * 3 - 3], pos.y + moves[i * 3 - 2], pos.z + moves[i * 3 - 1]);
    track.locate(pos, s, surface);
    const d = surface.s - s;
    distance += d - Math.round(d / length) * length;
    ({ s } = surface);
    points.push(new Vec3().copy(pos));
    ups.push(new Vec3().copy(surface.basis.up));
    reach.push(distance);
    grounded.push(surface.height < FLYING && Math.abs(surface.lateral) < surface.halfWidth);
  }
  // En el aire se va de donde se despegó a donde se cayó, a ritmo constante.
  for (let i = 1; i < count; i++) {
    if (grounded[i]) continue;
    let land = i;
    while (land < count && !grounded[land]) land++;
    if (land < count) {
      for (let k = i; k < land; k++) {
        const t = (k - i + 1) / (land - i + 1);
        reach[k] = lerp(reach[i - 1], reach[land], t);
        ups[k].lerpVectors(ups[i - 1], ups[land], t);
      }
    }
    i = land;
  }
  const last = count - 1, samples = Math.floor((last * STAFF_STRIDE - LEAD) / STRIDE) + 1, view = new DataView(new ArrayBuffer(samples * SAMPLE_BYTES)), basis = new Basis(), ahead = new Vec3(), place = new Vec3();
  for (let i = 0; i < samples; i++) {
    const at = clamp((i * STRIDE + LEAD) / STAFF_STRIDE, 0, last), a = Math.min(Math.floor(at), last - 1), t = at - a;
    basis.up.lerpVectors(ups[a], ups[a + 1], t).normalize();
    ahead.subVectors(points[Math.min(last, a + REACH)], points[Math.max(0, a - REACH + 1)]);
    // Subir o bajar sobre el asfalto, como al encenderse, no es ir a ningún sitio.
    ahead.addScaled(basis.up, -ahead.dot(basis.up));
    if (ahead.length() < STILL) ahead.copy(track.sample(reach[a], createFrame()).basis.forward);
    basis.forward.copy(ahead).normalize();
    basis.orthonormalizeAroundUp();
    place.lerpVectors(points[a], points[a + 1], t).addScaled(basis.up, HOVER_HEIGHT - RIDE);
    writeSample(view, i, place, lerp(reach[a], reach[a + 1], t), basis, false);
  }
  return new Ghost(steps, laps, { ship: SHIPS_OF[pilot], livery: 0 }, new Uint8Array(view.buffer));
}
