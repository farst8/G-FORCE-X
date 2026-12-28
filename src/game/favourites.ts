import type { CourseSpec } from './courses';
import { COURSES } from './courses';
import { codeOf } from './generatedCourses';
import { originalCourse } from './originalCourses';
import { findOwn, nameOwn, ownIdOf } from './ownCourses';

const KEY = 'pistas-favoritas';

/** Lo que hace falta para enseñar una favorita en una lista sin construirla: una generada tarda una décima de segundo. */
export interface Favourite { readonly id: string; readonly name: string; readonly neon: number }

/** El número con el que se recuerda una pista. El de las propias lleva detrás una huella que cambia al editarlas: aquí no va, para que sigan siendo favoritas. */
const lasting = (id: string): string => {
  const own = ownIdOf(id);
  return own === null ? id : nameOwn(own);
};

/** Las marcadas, por el orden en el que se marcaron, estén o no a mano; nulo si aún no se ha mirado en el navegador. */
let marked: Map<string, Favourite> | null = null;

function all(): Map<string, Favourite> {
  if (marked) return marked;
  marked = new Map();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(saved)) for (const { id, name, neon } of saved.filter(Boolean) as Array<Partial<Record<keyof Favourite, unknown>>>) {
      if (typeof id === 'string' && typeof name === 'string' && typeof neon === 'number') marked.set(lasting(id), { id: lasting(id), name, neon });
    }
  } catch { /* Dato ilegible, o sin almacenamiento: no hay ninguna. */ }
  return marked;
}

function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify([...all().values()])); } catch { /* Sin almacenamiento, duran la sesión. */ }
}

/** Cómo es ahora una favorita, que puede haber cambiado de nombre, o nulo si no está a mano: borrada, o del cartucho sin tenerlo puesto. */
function current(favourite: Favourite): Favourite | null {
  const { id } = favourite, own = ownIdOf(id);
  if (own !== null) {
    const sketch = findOwn(own)?.sketch;
    return sketch ? { id, name: sketch.name, neon: sketch.neon } : null;
  }
  if (codeOf(id)) return favourite;
  return originalCourse(id) ?? COURSES.find((course) => course.id === id) ?? null;
}

/** Las que se pueden correr ahora mismo, por el orden en el que se marcaron. */
export const favourites = (): readonly Favourite[] => [...all().values()].flatMap((one) => current(one) ?? []);

export const isFavourite = (id: string): boolean => all().has(lasting(id));

/** Marca una pista, o la quita. @returns si queda marcada */
export function toggleFavourite({ id, name, neon }: Pick<CourseSpec, 'id' | 'name' | 'neon'>): boolean {
  const key = lasting(id), on = !all().delete(key);
  if (on) all().set(key, { id: key, name, neon });
  save();
  return on;
}

/** Una pista propia se ha borrado: no va a volver. */
export function forgetFavourite(id: string): void { if (all().delete(lasting(id))) save(); }
