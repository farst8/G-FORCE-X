import * as exact from '../math/exact';
import { clamp } from '../math/vec3';
import type { DriveInput } from '../input/driveInput';
import { neutralInput } from '../input/driveInput';
import type { Vehicle } from '../physics/vehicle';
import type { SurfacePoint, Track } from './track';
import { glide } from './leapPilot';
import { createFrame, isClosedSection, isSteep } from './track';

/** Pasos que se adelanta la vista para trazar, y los que se proyecta la deriva lateral. */
const LOOK_AHEAD = 9;
const DRIFT_AHEAD = 9;
const HEADING_GAIN = 5;
const LANE_GAIN = 0.0022;
/** Distancia a la que se aparta de una banda de salto que no va a usar, y hueco que le deja. */
const LEAP_SIGHT = 3400;
const LEAP_ROOM = 90;
/** En las pistas del cartucho hay curvas largas sin muros: con esta antelación, en pasos, se empieza a sujetar la nave con más firmeza, y también con L/R. */
const EDGE_AHEAD = 45;
const EDGE_URGENCY = 3;
const EDGE_SLIDING = 4;
/** Y en ellas también en las curvas con muro a partir de esta curvatura: son más bruscas que las nuestras. */
const FIRM_CURVATURE = 1 / 3500;
/** Hasta dónde se mira, ya en el aire, si viene un hueco, y dónde se quiere caer después de él. */
const GAP_SIGHT = 900;
const TOUCHDOWN = 420;
/** Desde dónde se coge carril para una bifurcación, y lo que se deja mover en él; y desde dónde se rodea un trozo sin suelo, y el hueco que se le deja. */
const FORK_SIGHT = 4200;
const FORK_ROOM = 110;
const HOLE_SIGHT = 5200;
const HOLE_ROOM = 130;
const HOLE_URGENCY = 4;
/** En curva, el agujero de un tubo se rodea por fuera, que es hacia donde ya se va la nave: por dentro se acabaría cruzando el techo sin querer. */
const HOLE_CURVE = 1 / 4000;
/** Con cuánta antelación se baja al suelo de un tubo que se abre, y qué parte de la calzada de después se usa. */
const OPENING_SIGHT = 2800;
const OPENING_ROOM = 0.55;
/** Desde dónde se aparta de un borde sin barrera, y a cuánto del centro se queda. */
const EDGE_SIGHT = 1500;
const EDGE_ROOM = 70;
/** Desde qué parte de su media anchura desplegada, medida del asfalto hacia arriba, una nave está fuera de un tubo y no dentro: algo más que el radio. */
const OUTSIDE = 0.4;
/** Deriva hacia fuera de la curva, en unidades por paso, a partir de la cual se da por roto el agarre. */
const SLIDING = 6;

/** Lleva una nave por un carril: lo usan los rivales, la demostración (?auto=1) y el jugador tras la meta. */
export class Autopilot {
  private readonly ahead = createFrame();
  private readonly beyond = createFrame();
  private readonly input = neutralInput();

  /** En una bifurcación, coge el segundo camino. */
  aside = false;

  constructor(private track: Track) {}

  /**
   * @param lane desplazamiento lateral deseado; @param limit velocidad a la que deja de acelerar, en km/h
   * @param leaping va a por una banda de salto; si no, las rodea cuando dejan sitio @param urgency prisa por llegar al carril
   */
  drive(v: Vehicle, lane = 0, limit = Infinity, leaping = false, urgency = 1): DriveInput {
    const { surface } = v;
    this.track = v.track;
    lane = this.offEdge(this.atFork(lane, surface.s), surface.s);
    const solid = this.pastHoles(this.toFloor(lane, surface), surface);
    if (solid !== lane) urgency = Math.max(urgency, HOLE_URGENCY);
    lane = solid;
    const band = leaping ? null : this.track.leapAhead(surface.s, LEAP_SIGHT);
    if (band && band.lateral !== 0) {
      const free = band.lateral - Math.sign(band.lateral) * (band.halfWidth + LEAP_ROOM);
      lane = band.lateral > 0 ? Math.min(lane, free) : Math.max(lane, free);
    }
    this.track.sample(v.s + v.speed * LOOK_AHEAD, this.ahead);
    const edge = this.track.zones.rails.length > 0 && (Math.abs(this.ahead.curvature) > FIRM_CURVATURE || this.track.isOpen(v.s) || this.track.isOpen(v.s + v.speed * EDGE_AHEAD));
    if (edge) urgency = Math.max(urgency, EDGE_URGENCY);
    // Combina el error de dirección con el desplazamiento respecto al carril (cpu.c, Cpu_GenerateInputs).
    // Se mide sobre la superficie que pisa la nave: dentro de un tubo «izquierda» cambia al subir por la pared.
    // Por fuera de un tubo suelto en el aire no hay carril que valga: se sigue recto.
    const outside = v.airborne && this.track.zones.shells !== undefined && isClosedSection(surface.bend) && surface.height > surface.halfWidth * OUTSIDE;
    const { left } = outside ? this.ahead.basis : surface.basis;
    const heading = v.basis.forward.dot(left) - this.ahead.basis.forward.dot(left);
    let aside = surface.lateral - lane;
    if (isClosedSection(surface.bend) && Math.abs(aside) > surface.halfWidth) aside -= Math.sign(aside) * 2 * surface.halfWidth;
    if (outside) aside = 0;
    aside += v.localLateral * DRIFT_AHEAD;
    this.input.steer = clamp(heading * HEADING_GAIN + clamp(aside, -260, 260) * LANE_GAIN * urgency, -1, 1);
    // En las curvas cerradas se ayuda del derrape con L/R, como haría un jugador.
    const hairpin = Math.abs(this.ahead.curvature) > 1 / 1300, tight = hairpin && Math.abs(this.input.steer) > 0.8;
    // Y si aun así el agarre se rompe y la nave se va hacia fuera, L/R del lado de dentro: es lo que la sujeta.
    const sliding = (hairpin || edge || this.track.pull > 0) && v.localLateral * this.ahead.curvature < 0 && Math.abs(v.localLateral) > (edge ? EDGE_SLIDING : SLIDING);
    this.input.strafeLeft = (tight && this.input.steer < 0) || (sliding && this.ahead.curvature > 0);
    this.input.strafeRight = (tight && this.input.steer > 0) || (sliding && this.ahead.curvature < 0);
    this.input.accelerate = v.kmh < limit;
    // Con la pista de canto o boca abajo, despegarse es perderse: morro abajo a tope.
    // Y tras una banda de salto, cuanto antes se vuelva al asfalto, mejor.
    this.input.pitch = this.overGap(v) ?? this.toTouchdown(v) ?? (v.leaping || (v.airborne && isSteep(surface.basis.up)) ? -1 : 0);
    return this.input;
  }

  /** Antes de una bifurcación, y mientras los dos caminos van a la par, cada cual por su carril. */
  private atFork(lane: number, s: number): number {
    const { side } = this.track;
    if (!side) return lane;
    const { span: { start }, solid, lanes } = side, ahead = this.track.wrap(start - s);
    if (ahead < FORK_SIGHT) return clamp(lane, lanes[this.aside ? 1 : 0] - FORK_ROOM, lanes[this.aside ? 1 : 0] + FORK_ROOM);
    return solid && this.track.wrap(s - solid.start) < solid.length ? clamp(lane, lanes[0] - FORK_ROOM, lanes[0] + FORK_ROOM) : lane;
  }

  /** Rodea los trozos sin suelo que vienen por el lado en el que ya está. */
  private pastHoles(lane: number, { s, lateral, halfWidth, bend, curvature }: SurfacePoint): number {
    for (const hole of this.track.zones.holes ?? []) {
      if (this.track.wrap(hole.start + hole.length - s) > hole.length + HOLE_SIGHT || Math.abs(lane - hole.lateral) > hole.halfWidth + HOLE_ROOM) continue;
      const off = lateral - hole.lateral, way = Math.sign(isClosedSection(bend) && Math.abs(curvature) > HOLE_CURVE ? -curvature : off) || 1, limit = isClosedSection(bend) ? Infinity : halfWidth;
      return clamp(hole.lateral + way * (hole.halfWidth + HOLE_ROOM), -limit, limit);
    }
    return lane;
  }

  /** Un tubo suelto se abre hasta quedar en calzada: antes de eso hay que haber bajado de las paredes. */
  private toFloor(lane: number, { s, bend }: SurfacePoint): number {
    if (this.track.zones.shells === undefined || !isClosedSection(bend)) return lane;
    const { bend: next, halfWidth } = this.track.sample(s + OPENING_SIGHT, this.beyond), room = halfWidth * OPENING_ROOM;
    return isClosedSection(next) ? lane : clamp(lane, -room, room);
  }

  /** Donde solo falta la barrera de un lado, se corre por la otra mitad. */
  private offEdge(lane: number, s: number): number {
    for (const { start, length, side } of this.track.zones.open) if (side && this.track.wrap(start + length - s) < length + EDGE_SIGHT) lane = side > 0 ? Math.min(lane, -EDGE_ROOM) : Math.max(lane, EDGE_ROOM);
    return lane;
  }

  /** Volando sobre un hueco, o hacia él, el morro se lleva a caer justo donde sigue la pista. */
  private overGap(v: Vehicle): number | null {
    const gap = v.airborne ? this.track.gapAhead(v.s, GAP_SIGHT) : null;
    if (!gap) return null;
    const { pos } = this.track.sample(gap.start + gap.length + TOUCHDOWN, this.beyond);
    return glide(v, exact.hypot(pos.x - v.pos.x, pos.z - v.pos.z), pos.y - v.pos.y);
  }

  /** En un salto que dice dónde caer, el morro se lleva allí. */
  private toTouchdown(v: Vehicle): number | null {
    const aim = v.airborne ? this.track.aimAt(v.s) : null;
    if (aim === null) return null;
    const { pos } = this.track.sample(this.track.wrap(aim), this.beyond);
    return glide(v, exact.hypot(pos.x - v.pos.x, pos.z - v.pos.z), pos.y - v.pos.y);
  }
}
