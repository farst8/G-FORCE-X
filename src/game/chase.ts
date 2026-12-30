import { RULES } from '../physics/rules';
import type { Course, CourseSpec } from './courses';
import type { Ghost } from './ghost';
import { marksOf } from './marks';
import { originalIndexOf } from './originalCourses';
import { inForce } from './originalOptions';
import { formatTime } from './records';
import type { Settings } from './settings';
import { CHASE_BOTH, CHASE_NONE, CHASE_OWN, CHASE_STAFF, GHOSTS } from './settings';
import { staffGhost, staffRun } from './staffGhosts';

/** Algo que se elige con izquierda y derecha: lo que hay, por dónde se va y cómo se cambia. */
export interface Chase { readonly label: string; readonly labels: readonly string[]; readonly at: number; readonly turn: (direction: number) => void }

/** Lo que tardó el desarrollador en una pista, en pasos, o nada si no se tiene. */
export function staffTime(course: CourseSpec): number | null {
  const index = originalIndexOf(course.id);
  return index === null ? null : staffRun(index)?.steps ?? null;
}

/** El fantasma del desarrollador, listo para correr en una pista ya construida. */
export function staffOn({ id, track }: Course): Ghost | null {
  const index = originalIndexOf(id), run = index === null ? null : staffRun(index);
  return run && staffGhost(run, track);
}

/** Contra quién se corre, según lo elegido y lo que haya. */
export function chaseIn(course: CourseSpec, { ghost, chase }: Pick<Settings, 'ghost' | 'chase'>): { readonly own: boolean; readonly staff: boolean } {
  if (staffTime(course) === null) return { own: ghost === 0, staff: false };
  return { own: chase === CHASE_BOTH || chase === CHASE_OWN, staff: chase === CHASE_BOTH || chase === CHASE_STAFF };
}

/** Los fantasmas entre los que se puede elegir en una pista, o nada si no hay ninguno. */
export function chaseOf(course: CourseSpec, settings: Settings): Chase | null {
  const own = marksOf(course, RULES[inForce(settings).physics]).ghosts.best, staff = staffTime(course), label = 'Ghost';
  if (staff === null) return own && { label, labels: [formatTime(own.steps), GHOSTS[1]], at: settings.ghost, turn: () => { settings.ghost = 1 - settings.ghost; } };
  const theirs = `Staff ${formatTime(staff)}`, { chase } = settings;
  // Sin uno propio, con los dos y con el suyo es lo mismo: se deja en los dos, y en cuanto haya uno propio saldrá también.
  if (!own) return { label, labels: [theirs, GHOSTS[1]], at: chaseIn(course, settings).staff ? 0 : 1, turn: () => { settings.chase = chaseIn(course, settings).staff ? CHASE_NONE : CHASE_BOTH; } };
  const labels = ['Yours and staff', `Yours ${formatTime(own.steps)}`, theirs, GHOSTS[1]];
  return { label, labels, at: chase, turn: (d) => { settings.chase = (chase + d + labels.length) % labels.length; } };
}

/** El tiempo a batir, para la ficha de la pista. @param best la mejor carrera propia, en pasos */
export function staffFact(course: CourseSpec, best: number): readonly [string, string] | null {
  const staff = staffTime(course);
  return staff === null ? null : ['Staff ghost', formatTime(staff) + (beats(best, staff) ? ', beaten' : '')];
}

/** ¿Es mejor que el desarrollador? Una marca que no hay no lo es. */
export const beats = (steps: number, staff: number): boolean => steps > 0 && steps < staff;
