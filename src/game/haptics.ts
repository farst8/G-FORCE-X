import type { Rumble } from '../input/rumble';
import { clamp, lerp } from '../math/vec3';
import { BOOST_STEPS } from '../physics/constants';
import { flightOf } from '../physics/flight';
import type { AttackKind, Vehicle } from '../physics/vehicle';
import type { GripFeel } from './gripFeel';
import { defaultFeel, gainOf, inHand } from './gripFeel';

/** Velocidad a la que el suelo ya se nota del todo, y tramo en que el casco empieza a temblar de pura velocidad, en km/h. */
const GROUND_FULL_KMH = 700;
const RUSH_START_KMH = 1000;
const RUSH_FULL_KMH = 1500;
/** Pasos mínimos en el aire para que la caída cuente, y velocidad de caída del golpe más fuerte. */
const FLIGHT_STEPS = 14;
const HARD_FALL = 14;
/** Recargando, un latido suave cada tantos pasos. */
const BEAT = 16;
const BEAT_ON = 5;
/** Aviso de adherencia: lo que pide al motor fino nada más empezar, para que arranque, y en el mismo límite. */
const TENSION_FAINT = 0.16;
const TENSION_FULL = 0.62;
/** Derrape ya roto, a toda su fuerza: en el motor pesado, que se distingue del aviso; y repartido entre los dos, como estaba antes de haberlo. */
const SLIDE_HEAVY = 0.34;
const SLIDE_BOTH = [0.12, 0.42] as const;
/** Rodar sobre hielo, cuando va al motor pesado. */
const ICE_HEAVY = 0.12;

/** El aviso de que se acaba el agarre: el motor fino, que puede quedar solo para esto. @param tension de 0 a 1 */
export function humTension(rumble: Rumble, tension: number, feel: GripFeel): void {
  if (tension > 0 && inHand(feel)) rumble.hum(0, lerp(TENSION_FAINT, TENSION_FULL, tension) * gainOf(feel));
}

/** El derrape. @param slip de 0 a 1 */
export function humSlide(rumble: Rumble, slip: number, { extras }: GripFeel): void {
  if (extras.both) rumble.hum(SLIDE_BOTH[0] * slip, SLIDE_BOTH[1] * slip);
  else rumble.hum(SLIDE_HEAVY * slip, 0);
}

/**
 * Lo que la nave hace sentir en las manos. Las causas y sus proporciones siguen al original (racer.c, los usos de
 * unk_88 y unk_8C): golpe fuerte al perder energía, arranque del turbo, suelo sucio, y un fondo que crece con lo que se fuerza la
 * nave. Las caídas, el vuelo y la recarga son propios. Quien quiera el aviso de adherencia en la mano puede dejarle
 * el motor fino para él solo mientras rueda, quitando lo que lo tapa (gripFeel.ts, EXTRAS).
 */
export class Haptics {
  private wasBoosting = false;
  private wasLaunching = false;
  private wasFull = true;
  private lastAttack: AttackKind = 'none';
  private lastGround: Vehicle['ground'] = null;
  private flight = 0;
  private sinking = 0;
  private beat = 0;

  reset(): void {
    this.wasBoosting = this.wasLaunching = false;
    this.wasFull = true;
    this.lastAttack = 'none';
    this.lastGround = null;
    this.flight = this.sinking = this.beat = 0;
  }

  /** Un paso de carrera. @param energyBefore la energía antes de él; @param tension lo cerca que está de perder el agarre, de 0 a 1 (gripSense.ts) */
  step(v: Vehicle, energyBefore: number, rumble: Rumble, tension = 0, feel: GripFeel = defaultFeel()): void {
    const pace = clamp(v.kmh / GROUND_FULL_KMH, 0, 1), { extras } = feel, fine = extras.both ? 1 : 0;
    this.strike(v, energyBefore, rumble);
    if (v.status === 'spinningOut') rumble.hum(0.55, 0.5);
    if (v.status !== 'racing') return;

    humTension(rumble, tension, feel);
    // Turbo: fuerte al prenderse y cada vez menos según se gasta.
    if (v.boosting && extras.boost) {
      const left = Math.max(v.boostTimer, v.padTimer) / BOOST_STEPS;
      rumble.hum(lerp(0.08, 0.38, left), lerp(0.16, 0.5, left));
    }
    // Lo que se fuerza la nave: derrape, propulsores laterales, roce con el muro y velocidad extrema.
    const slip = v.gripping || v.airborne ? 0 : clamp((Math.abs(v.localLateral) - 1) / 11, 0, 1);
    humSlide(rumble, slip, feel);
    if (extras.slide && v.strafeDir !== 0 && v.attack === 'none') rumble.hum(0, 0.16 * pace);
    if (v.wallHit > 0.25) rumble.hum(0.3, 0.2 * fine);
    if (extras.rush) rumble.hum(0, 0.13 * clamp((v.kmh - RUSH_START_KMH) / (RUSH_FULL_KMH - RUSH_START_KMH), 0, 1));
    if (v.ground === 'mud') rumble.hum(0.4 * pace, 0.2 * pace * fine);
    else if (v.ground === 'ice') rumble.hum(ICE_HEAVY * pace * (1 - fine), 0.14 * pace * fine);
    // En el aire, casi nada salvo al cruzar la nave: el golpe está en volver al suelo.
    rumble.hum(0, flightOf(v) * pace * (0.04 + 0.2 * Math.abs(v.turnLoad)));

    this.beat = v.recharging ? (this.beat + 1) % BEAT : 0;
    if (v.recharging) rumble.hum(this.beat < BEAT_ON ? 0.2 : 0, 0.1 * fine);
  }

  /** Golpes sueltos: lo que empieza o acaba en este paso. */
  private strike(v: Vehicle, energyBefore: number, rumble: Rumble): void {
    if (v.wallHit > 0.8 && energyBefore > v.energy) {
      const force = clamp(v.wallHit / 10, 0.25, 1);
      rumble.hit(force, 0.7 * force, 170);
    }
    if (v.boosting && !this.wasBoosting) rumble.hit(0.6, 0.6, 230);
    this.wasBoosting = v.boosting;

    if (v.launching && !this.wasLaunching) rumble.hit(0.85, 0.6, 220);
    this.wasLaunching = v.launching;

    if (v.attack !== 'none' && this.lastAttack === 'none') rumble.hit(0.35, 0.5, 130);
    this.lastAttack = v.attack;

    if (v.ground === 'mud' && this.lastGround !== 'mud') rumble.hit(0.6, 0.3, 160);
    this.lastGround = v.ground;

    const full = v.energy >= v.stats.maxEnergy;
    if (v.onPit && full && !this.wasFull) rumble.hit(0.15, 0.55, 170);
    this.wasFull = full;

    if (v.airborne) this.flight++;
    else {
      if (this.flight > FLIGHT_STEPS && v.status === 'racing') {
        const force = clamp(this.sinking / HARD_FALL, 0.25, 1);
        rumble.hit(0.95 * force, 0.7 * force, 120 + 160 * force);
      }
      this.flight = 0;
    }
    this.sinking = -v.vel.dot(v.surface.basis.up);
  }
}
