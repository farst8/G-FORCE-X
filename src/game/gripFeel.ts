import { clamp } from '../math/vec3';

/**
 * Vibraciones que tapan el aviso de adherencia si va en el mando. De fábrica el aviso solo suena y están todas; quien lo quiera en la mano puede quitarlas.
 * boost: el zumbido mientras arde el turbo · energy: el golpecito de la energía baja · rush: el temblor de la velocidad extrema ·
 * slide: el de los propulsores laterales, L y R · both: derrape, muros, suelos y recarga también en el motor fino, y no solo en el pesado.
 */
export const EXTRAS = ['boost', 'energy', 'rush', 'slide', 'both'] as const;
export type Extra = (typeof EXTRAS)[number];

/** Cómo avisa la nave de que se acaba el agarre, y qué más se quiere notar en el mando. */
export interface GripFeel {
  output: number;
  start: number;
  strength: number;
  readonly extras: Record<Extra, boolean>;
}

/** Por dónde sale el aviso. */
export const GRIP_OUTPUTS = ['Controller', 'Sound', 'Both', 'Off'] as const;
const IN_HAND: readonly boolean[] = [true, false, true, false];
const BY_EAR: readonly boolean[] = [false, true, true, false];
export const GRIP_OFF = GRIP_OUTPUTS.length - 1;
/** Con cuánto del agarre gastado empieza. */
export const GRIP_STARTS = ['Early', 'Medium', 'Late'] as const;
export const GRIP_STARTS_AT: readonly number[] = [0.55, 0.65, 0.8];
/** Con cuánta fuerza, en la mano y al oído. */
export const GRIP_STRENGTHS = ['Light', 'Medium', 'Strong'] as const;
const GRIP_GAINS: readonly number[] = [0.6, 1, 1.5];

/** De fábrica el aviso solo suena, así que no compite con nada en la mano y vibra todo lo demás. */
export const defaultFeel = (): GripFeel => ({ output: 1, start: 1, strength: 1, extras: { boost: true, energy: true, rush: true, slide: true, both: true } });

export const inHand = ({ output }: GripFeel): boolean => IN_HAND[output];
export const byEar = ({ output }: GripFeel): boolean => BY_EAR[output];
export const startOf = ({ start }: GripFeel): number => GRIP_STARTS_AT[start];
export const gainOf = ({ strength }: GripFeel): number => GRIP_GAINS[strength];

/** Lo guardado; lo que falte o no se entienda queda como de fábrica. */
export function readFeel(saved: unknown): GripFeel {
  const known: Partial<Record<keyof GripFeel, unknown>> = typeof saved === 'object' && saved !== null ? saved : {}, feel = defaultFeel();
  const pick = (value: unknown, count: number, fallback: number): number => (typeof value === 'number' && Number.isInteger(value) ? clamp(value, 0, count - 1) : fallback);
  feel.output = pick(known.output, GRIP_OUTPUTS.length, feel.output);
  feel.start = pick(known.start, GRIP_STARTS.length, feel.start);
  feel.strength = pick(known.strength, GRIP_STRENGTHS.length, feel.strength);
  const extras: Partial<Record<Extra, unknown>> = typeof known.extras === 'object' && known.extras !== null ? known.extras : {};
  for (const extra of EXTRAS) if (typeof extras[extra] === 'boolean') feel.extras[extra] = extras[extra];
  return feel;
}
