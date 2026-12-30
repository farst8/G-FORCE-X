import type { SoundName } from './shipSound';

/**
 * Lo que puede pasar en una carrera o en un menú, y cómo se oye con cada juego de efectos: los nuestros, o los del cartucho de quien juega. De esos aquí solo va
 * el número de cada uno en su lista (fzerox, sfx.h, NA_SE_*) y cuándo los toca (racer.c y menus.c). Donde un juego no tiene nada para algo, calla.
 */
interface Moment {
  /** El nuestro; si hay varios, uno al azar. */
  readonly own: readonly SoundName[];
  /** El del cartucho; `own` si allí no existe la cosa misma, como una cascada, y suena el nuestro. */
  readonly rom: number | 'own' | null;
  /** Volumen con el que se pide el nuestro cuando pasa al lado y con toda la fuerza: el del cartucho, que no distingue tanto, se mide con él. */
  readonly full: number;
}
const moment = (own: SoundName | readonly SoundName[] | null, rom: Moment['rom'], full = 1): Moment => ({ own: own === null ? [] : typeof own === 'string' ? [own] : own, rom, full });

export const MOMENTS = {
  wall: moment('golpe', 3, 0.28),
  contact: moment('golpe', 4, 0.28),
  ram: moment('golpe', 4, 0.6),
  land: moment(null, 54),
  sideAttack: moment('latigazo', 6, 0.75),
  spinAttack: moment('latigazo', 2, 0.75),
  /** Cada vuelta del trompo, después de la primera. */
  spinAgain: moment(null, 2),
  gas: moment(null, 41),
  /** Turbo o panel. El nuestro es el de cada nave (ShipSound.ignite). */
  boost: moment(null, 7),
  /** Encender la nave en la parrilla. */
  wake: moment(null, 40),
  rivalWakes: moment('rafaga', null),
  spring: moment('latigazo', 55, 0.7),
  springClick: moment('panel', null),
  springAir: moment('rafaga', null),
  takeOff: moment('rafaga', null),
  arch: moment('rafaga', null),
  flyby: moment('pasada', null),
  waterfall: moment('cascada', 'own'),
  screamHim: moment('scream', 52, 1.15),
  screamHer: moment('scream', 53, 1.15),
  explosion: moment('explosion', 8, 0.84),
  explosionFar: moment('explosionLejos', 8, 0.8),
  blast: moment(['reventon', 'reventonMetal'], 5, 0.42),
  mine: moment(['reventon', 'reventonMetal'], 1, 0.42),
  pitIn: moment('energia', null),
  pitFull: moment('energia', null),
  ko: moment('energia', 57, 0.5),
  /** Energía baja: tres avisos, según lo poca que quede. */
  low: moment('alarm', 19, 0.3),
  lower: moment('alarm', 20, 0.3),
  lowest: moment('alarm', 21, 0.3),
  count: moment('count', null),
  go: moment('go', null),
  /** Allí, al pasar por meta, solo habla el locutor (hud.c). */
  lap: moment('lap', null),
  lapRecord: moment('record', null),
  lapUnlock: moment('unlock', null),
  finish: moment('finish', 15, 0.5),
  screen: moment('rafaga', null),
  move: moment('move', 30, 0.22),
  accept: moment('accept', 33, 0.35),
  back: moment('move', 16, 0.22),
  /** Salir de la portada y dar por buena la nave (title.c, machine.c). */
  start: moment('accept', 62, 0.35),
  pause: moment(null, 12),
  resume: moment(null, 13),
} as const satisfies Record<string, Moment>;
export type MomentName = keyof typeof MOMENTS;
/** Lo que suena al andar por los menús. */
export type MenuSound = 'move' | 'accept' | 'back' | 'start';

/** Los que hacen falta del cartucho para poder elegir los suyos. */
export const ROM_SHOTS: readonly number[] = [...new Set(Object.values(MOMENTS).flatMap(({ rom }) => (typeof rom === 'number' ? [rom] : [])))];
