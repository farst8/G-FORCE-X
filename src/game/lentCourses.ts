import { readSketch, writeSketch } from '../editor/sketchFile';
import type { CourseSpec } from './courses';
import type { OwnCourse } from './ownCourses';
import { hasOwn, specOf, takeOwn } from './ownCourses';
import { print } from './print';

/**
 * Pistas hechas por un jugador que se corren a distancia. La que elige quien ha creado la sala viaja entera al otro equipo, en texto, y los dos la
 * construyen a partir de ese mismo texto: así sale idéntica. Ninguna se queda guardada en el equipo del otro si no lo pide.
 */
const PREFIX = 'v-';
/** Las que se recuerdan mientras el juego está abierto: cada una ocupa cerca de un megabyte. */
const KEPT = 6;
/** Número de una pista propia (ownCourses.ts), que aquí reparte el decorado, y ritmo de los pilotos de pruebas que se da por bueno, en km/h. */
const ID = /^[a-z0-9]{6}$/;
const KMH = [50, 5000] as const;

interface Lent { readonly own: OwnCourse; readonly spec: CourseSpec; readonly text: string }
const lent = new Map<string, Lent>();

/** El nombre lleva la huella del texto: dos equipos que nombran la misma tienen exactamente la misma. */
const nameOf = (id: string, text: string): string => `${PREFIX}${id}-${print(text)}`;

/** Prepara una pista propia para correrla con otro. @returns cómo se la nombra a distancia, o nada si no se puede */
export function lendOwn({ id, sketch, kmh }: OwnCourse): string | null {
  const text = JSON.stringify({ id, kmh, course: JSON.parse(writeSketch(sketch)) as unknown }), course = nameOf(id, text);
  return receiveCourse(course, text) ? course : null;
}

/** Deja lista una pista a partir de su texto. Puede venir de cualquiera: se mira como un archivo de fuera. @returns falso si no es la que se nombra o no se entiende */
export function receiveCourse(course: string, text: string): boolean {
  const known = lent.get(course);
  if (known) {
    // La última que se nombra es la última en olvidarse.
    lent.delete(course);
    lent.set(course, known);
    return true;
  }
  let own: OwnCourse | null = null;
  try { own = read(JSON.parse(text)); } catch { /* No es lo que se esperaba. */ }
  if (!own || course !== nameOf(own.id, text)) return false;
  try {
    lent.set(course, { own, text, spec: { ...specOf(own), id: course } });
  } catch (error) {
    console.error('That course could not be built:', error);
    return false;
  }
  for (const old of lent.keys()) {
    if (lent.size <= KEPT) break;
    lent.delete(old);
  }
  return true;
}

function read(from: unknown): OwnCourse | null {
  if (typeof from !== 'object' || from === null) return null;
  const { id, kmh, course } = from as Record<string, unknown>, sketch = readSketch(JSON.stringify(course) ?? '');
  if (!sketch || typeof id !== 'string' || !ID.test(id)) return null;
  if (kmh === null) return { id, sketch, kmh, edited: 0 };
  return typeof kmh === 'number' && kmh >= KMH[0] && kmh <= KMH[1] ? { id, sketch, kmh, edited: 0 } : null;
}

export const isLent = (course: string): boolean => course.startsWith(PREFIX);
export const lentCourse = (course: string): CourseSpec | null => lent.get(course)?.spec ?? null;
/** Lo que hay que mandar para que el otro la tenga. */
export const textOfLent = (course: string): string | null => lent.get(course)?.text ?? null;

/** ¿Es de otro, y no está todavía entre las propias? */
export function canKeep(course: string): boolean {
  const found = lent.get(course);
  return found !== undefined && !hasOwn(found.own);
}

/** La guarda con las propias. @returns cómo ha ido, en una frase para la pantalla */
export function keepLent(course: string): string {
  const found = lent.get(course), taken = found && takeOwn(found.own);
  if (!taken) return 'There is no room for more courses: delete one of yours first';
  return taken.kept ? `${found.spec.name} is now in My Courses` : `${found.spec.name} is in My Courses until you close the game: this browser cannot keep it`;
}
