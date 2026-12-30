import { originalCourses } from './originalCourses';
import type { Settings } from './settings';

/** ¿Están aquí las pistas del original, del pack o del cartucho? Lo demás que hay suyo va ligado a ellas: el aspecto de sus pistas y de sus naves, sus físicas y su sonido. */
export const hasOriginals = (): boolean => originalCourses().length > 0;

/**
 * Los ajustes que valen ahora. Sin las pistas del original, las naves, las físicas y los efectos de sonido son los nuestros aunque se hubieran elegido las otras; lo elegido no se
 * toca, así que vuelve con ellas. A distancia no se mira esto, sino lo acordado en la sala.
 */
export const inForce = (settings: Settings): Settings => (hasOriginals() ? settings : { ...settings, models: 0, physics: 0, effects: 0 });
