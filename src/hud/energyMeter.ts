import type { BoostKind, Vehicle } from '../physics/vehicle';

/** Por debajo de esta parte de la energía, la barra avisa. */
const LOW = 0.32;
/** Lo que se acerca cada valor a donde va, en cada fotograma de 1/60 s. */
const FOLLOW = 0.35;
const SURGE_RISE = 0.3;
const SURGE_FALL = 0.06;
/** Lo que se pierde de golpe se queda ardiendo un momento antes de consumirse: fotogramas de espera y parte de la barra que se va en cada uno. */
const EMBER_HOLD = 14;
const EMBER_BURN = 0.012;
/** Pérdida en un fotograma que cuenta como golpe: el turbo gasta bastante menos. */
const BLOW = 0.006;
const FLASH_FADE = 0.93;

/** Sitio de la barra en la pantalla, en píxeles de CSS desde la esquina de arriba a la izquierda. */
export interface MeterRect { left: number; top: number; width: number; height: number }

/**
 * Lo que enseña la barra de energía de un jugador. Aquí solo está lo que vale en cada momento y dónde va: la dibuja con su propio
 * sombreador rendering/energyBar.ts, sobre la imagen del juego y debajo de los textos.
 */
export class EnergyMeter {
  /** De 0 a 1: la energía que se ve, y hasta dónde llega lo que se acaba de perder y aún arde. */
  level = 1;
  ember = 1;
  /** Lo encendidos que están el turbo, la recarga, el aviso de poca energía y el permiso para gastarla, de 0 a 1. */
  surge = 0;
  charge = 0;
  low = 0;
  armed = 0;
  /** Fogonazo de los momentos señalados: gastar, recibir un golpe, llenarse o poder usar el turbo por primera vez. */
  flash = 0;
  /** De dónde sale el turbo: del panel o de la propia energía. */
  kind: BoostKind = 'energy';
  readonly rect: MeterRect = { left: 0, top: 0, width: 0, height: 0 };
  private hold = 0;
  private wasFull = true;
  private wasArmed = false;
  private wasBoosting = false;
  private energy = 1;

  /** @param frame el hueco que le deja la página, y del que copia el sitio */
  constructor(private readonly frame: HTMLElement) {}

  /** Vuelve a mirar dónde está el hueco; con la carrera escondida mide cero, y no se dibuja. */
  measure(): void {
    const { left, top, width, height } = this.frame.getBoundingClientRect();
    Object.assign(this.rect, { left, top, width, height });
  }

  /** Empieza otra carrera: sin nada a medias. */
  reset(): void {
    this.level = this.ember = this.energy = 1;
    this.surge = this.charge = this.low = this.armed = this.flash = this.hold = 0;
    this.wasFull = true;
    this.wasArmed = this.wasBoosting = false;
  }

  update(v: Vehicle): void {
    const energy = v.energy / v.stats.maxEnergy, full = energy > 0.999, ease = (from: number, to: number, k: number): number => from + (to - from) * k;
    if (energy < this.energy - BLOW) {
      this.hold = EMBER_HOLD;
      this.flash = Math.max(this.flash, Math.min(1, (this.energy - energy) * 9));
    }
    this.energy = energy;
    this.level = ease(this.level, energy, FOLLOW);
    if (this.hold > 0) this.hold--;
    else this.ember = Math.max(this.level, this.ember - EMBER_BURN);
    this.ember = Math.max(this.ember, this.level);
    if (v.boostKind) this.kind = v.boostKind;
    this.surge = ease(this.surge, v.boosting ? 1 : 0, v.boosting ? SURGE_RISE : SURGE_FALL);
    this.charge = ease(this.charge, v.recharging ? 1 : 0, 0.15);
    this.low = ease(this.low, energy < LOW ? 1 : 0, 0.1);
    this.armed = ease(this.armed, v.boostUnlocked ? 1 : 0, 0.05);
    this.flash *= FLASH_FADE;
    if ((full && !this.wasFull) || (v.boostUnlocked && !this.wasArmed) || (v.boosting && !this.wasBoosting)) this.flash = 1;
    this.wasFull = full;
    this.wasArmed = v.boostUnlocked;
    this.wasBoosting = v.boosting;
  }
}
