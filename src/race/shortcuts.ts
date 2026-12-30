import { aimLeap } from '../track/leapAim';
import type { LeapPad, Track } from '../track/track';

/**
 * Las bandas de una pista con lo que un rival necesita saber de ellas: dónde se cae si se usan para atajar. Las nuestras lo traen puesto; las
 * del cartucho solo dicen dónde están (course_gadgets.c, Course_JumpsInit), así que se busca y se prueba en vuelo, una vez por pista y solo
 * al ir a correr en ella.
 */
const known = new WeakMap<Track, readonly LeapPad[]>();

export function shortcutsOf(track: Track): readonly LeapPad[] {
  const { leaps, rails } = track.zones;
  // Solo las del cartucho tienen muros que se acaban (track.ts, RailSpan). En las nuestras, una banda sin destino es solo un salto.
  if (rails.length === 0) return leaps;
  const found = known.get(track) ?? Object.freeze(leaps.map((band) => (band.landing ? band : { ...band, landing: aimLeap(track, band) })));
  known.set(track, found);
  return found;
}
