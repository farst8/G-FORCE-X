import { clamp } from '../math/vec3';
import type { Vehicle } from '../physics/vehicle';

/** Pasos con los que se mide hacia dónde va la mano, y los que se adelanta el aviso: el motor de un mando tarda en arrancar. */
const TREND_STEPS = 3;
const AHEAD_STEPS = 6;
/** Por debajo de esta carga no se adelanta nada: un toque de palanca no es ir al límite. */
const TREND_FROM = 0.5;
/** Con la palanca a tope se llegaría a esta parte del agarre: por debajo no hay derrape posible y el aviso calla; a 1, va entero. */
const REACH_FROM = 0.85;

/** Parte del agarre que se gastaría con la palanca a tope a la velocidad que lleva la nave: de 1 en adelante, girar basta para derrapar. */
export const reachOf = (speed: number, { turnGrip, gripLimit }: Vehicle['stats']): number => (speed * turnGrip) / gripLimit;

/** Con cuánta fuerza hay que avisar, de 0 a 1. @param load parte del agarre gastada; @param from desde cuál se avisa */
export const tensionAt = (load: number, reach: number, from: number): number => clamp((load - from) / (1 - from), 0, 1) * clamp((reach - REACH_FROM) / (1 - REACH_FROM), 0, 1);

/**
 * Lo cerca que está una nave de perder el agarre. El original lo daba a entender con la vibración de fondo, que crecía con lo que se
 * torcía la trayectoria y caía al derrapar (racer.c, unk_80 y D_800CE754); aquí se mide el agarre gastado (physics/vehicle.ts, gripLoad).
 */
export class GripSense {
  private readonly past: number[] = Array.from({ length: TREND_STEPS }, () => 0);

  reset(): void { this.past.fill(0); }

  /** Una llamada por paso. @param from parte del agarre gastado desde la que avisa @returns de 0, lejos, a 1, en el límite */
  step({ gripLoad: load, speed, stats, status }: Vehicle, from: number): number {
    const before = this.past.shift() ?? load;
    this.past.push(load);
    if (load === 0 || status !== 'racing') return 0;
    // Se avisa de adonde se va a llegar, no solo de donde se está. Tras un hueco sin agarre no hay tendencia que valga.
    const trend = load > TREND_FROM && before > 0 ? Math.max(0, (load - before) / TREND_STEPS) : 0;
    return tensionAt(load + trend * AHEAD_STEPS, reachOf(speed, stats), from);
  }
}
