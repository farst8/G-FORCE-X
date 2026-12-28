import type { Rumble } from '../input/rumble';
import { clamp } from '../math/vec3';
import { KMH_PER_UNIT } from '../physics/constants';
import type { MachineStats } from '../physics/machine';
import type { GripFeel } from './gripFeel';
import { startOf } from './gripFeel';
import { reachOf, tensionAt } from './gripSense';
import { humSlide, humTension } from './haptics';

/** Velocidad a la que se prueba, en km/h: la palanca a tope ya pasa del límite con cualquier nave. */
export const TRIAL_KMH = 1200;
/** Carga que llena la barra de la prueba: el límite queda dentro, con sitio detrás para pasarse. */
export const TRIAL_FULL = 1.4;
/** Recorrido de la palanca que cuenta como tocarla. */
const TOUCHED = 0.12;
/** La muestra sola, en pasos: sube hasta pasarse, aguanta derrapando y suelta. Y hasta dónde llega. */
const RISE = 150;
const HOLD = 45;
const FALL = 45;
const SWEEP_TOP = 1.12;
/** Pasos en los que un derrape llega a toda su fuerza, y en los que se apaga. */
const SLIP_IN = 7;
const SLIP_OUT = 20;

/** Prueba del aviso de adherencia en los menús: una nave que no se ve, a velocidad fija, y la palanca o una muestra que gira sola. */
export class GripTrial {
  /** Parte del agarre que se está gastando: pasa de 1 al derrapar. */
  load = 0;
  tension = 0;
  /** Intensidad del derrape, de 0 a 1. */
  slip = 0;
  sliding = false;
  private clock = Infinity;

  reset(): void {
    this.load = this.tension = this.slip = 0;
    this.sliding = false;
    this.clock = Infinity;
  }

  /** Se enseña solo, una vez: para quien juega sin palanca. */
  play(): void {
    this.reset();
    this.clock = 0;
  }

  /** Un paso. @param stick palanca, de -1 a 1; @param stats la nave con la que se prueba */
  step(stick: number, stats: MachineStats, feel: GripFeel, rumble: Rumble): void {
    const reach = reachOf(TRIAL_KMH / KMH_PER_UNIT, stats), by = Math.abs(stick);
    if (by > TOUCHED) this.clock = Infinity;
    this.load = this.clock < RISE + HOLD + FALL ? this.sweep() : by > TOUCHED ? reach * by : 0;
    this.clock++;
    // Igual que en la pista: se pierde al pasar del límite, y no vuelve hasta aflojar mucho más (physics/vehicle.ts, applyGrip).
    this.sliding = this.load > (this.sliding ? stats.slideLimit / stats.gripLimit : 1);
    this.slip = clamp(this.slip + (this.sliding ? 1 / SLIP_IN : -1 / SLIP_OUT), 0, 1);
    this.tension = this.sliding ? 0 : tensionAt(this.load, reach, startOf(feel));
    humTension(rumble, this.tension, feel);
    humSlide(rumble, this.slip, feel);
  }

  private sweep(): number {
    const { clock } = this;
    return SWEEP_TOP * (clock < RISE ? clock / RISE : clock < RISE + HOLD ? 1 : 1 - (clock - RISE - HOLD) / FALL);
  }
}
