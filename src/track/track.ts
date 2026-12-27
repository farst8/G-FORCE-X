import * as exact from '../math/exact';
import { Basis, Vec3, clamp, lerp } from '../math/vec3';

/** Sección de la pista en una distancia `s`, medida en su línea central. */
export interface TrackFrame {
  readonly pos: Vec3;
  readonly basis: Basis;
  halfWidth: number;
  /** Curvatura en planta con signo: positiva hacia la izquierda. */
  curvature: number;
  /** Curvatura hacia arriba o abajo de la propia pista: positiva si se levanta por delante, negativa si se aleja. */
  rise: number;
  /**
   * Ángulo total que abarca la sección: 0 plana, π medio tubo, 2π tubo cerrado. Negativo si se curva al revés y se
   * corre por fuera: −2π es un cilindro (fzx_course.h, TRACK_SHAPE_CYLINDER).
   */
  bend: number;
}

/** Punto de la superficie bajo la nave. `lateral` se mide sobre el arco de la sección. */
export interface SurfacePoint {
  s: number;
  lateral: number;
  height: number;
  halfWidth: number;
  curvature: number;
  bend: number;
  readonly pos: Vec3;
  readonly basis: Basis;
}

export const createFrame = (): TrackFrame => ({
  pos: new Vec3(), basis: new Basis(), halfWidth: 0, curvature: 0, rise: 0, bend: 0,
});
export const createSurfacePoint = (): SurfacePoint => ({
  s: 0, lateral: 0, height: 0, halfWidth: 0, curvature: 0, bend: 0, pos: new Vec3(), basis: new Basis(),
});

export function copySurface(from: SurfacePoint, to: SurfacePoint): void {
  to.s = from.s; to.lateral = from.lateral; to.height = from.height; to.halfWidth = from.halfWidth; to.curvature = from.curvature; to.bend = from.bend;
  to.pos.copy(from.pos);
  to.basis.copy(from.basis);
}

export interface ControlPoint {
  readonly pos: Vec3;
  readonly halfWidth: number;
  /** Peralte en radianes: positivo inclina hacia la izquierda. Puede dar vueltas completas: entre dos puntos se va por el camino corto. */
  readonly bank: number;
  readonly bend: number;
  /** Hacia dónde queda arriba, sin contar el peralte. Solo hace falta en un looping: fuera de él, la vertical. */
  readonly up?: Vec3;
}

/** Zona rectangular sobre el asfalto. */
export interface TrackZone {
  readonly start: number;
  readonly length: number;
  readonly lateral: number;
  readonly halfWidth: number;
  /** Si no va siempre por el mismo carril ni mide lo mismo, cómo acaba: entre medias, cambia por igual. */
  readonly end?: { readonly lateral: number; readonly halfWidth: number };
}
/** Semiancho de calzada hasta el que un turbo mide lo de siempre, y eso que mide. */
const PAD_ROAD = 260;
const PAD = { length: 150, halfWidth: 50 } as const;
/** Lo que mide un turbo en una calzada así de ancha: de ahí en adelante crece con ella, a lo largo y a lo ancho (course_gadgets.c, segmentScale). */
export function padSize(halfRoad: number): Pick<TrackZone, 'length' | 'halfWidth'> {
  const scale = Math.max(1, halfRoad / PAD_ROAD);
  return { length: PAD.length * scale, halfWidth: PAD.halfWidth * scale };
}
/** Tramo de la vuelta, en unidades. */
export interface TrackSpan { readonly start: number; readonly length: number }
/** Tramo sin muros, o sin el de un solo lado: 1 el izquierdo, -1 el derecho. */
export interface OpenSpan extends TrackSpan { readonly side?: 1 | -1 }
/** Rampa de salto: dónde empieza a subir, dónde está el filo, dónde termina el escalón y, si se sabe, dónde conviene caer, en unidades. */
export interface JumpZone { readonly start: number; readonly lip: number; readonly end: number; readonly aim?: number }
/** Dónde se cae al atajar con una banda: el tramo de más adelante, su carril y, si se sabe, desde qué velocidad se llega y con cuál se pasa uno de largo, en km/h. */
export interface LeapLanding { readonly s: number; readonly lateral: number; readonly kmh?: number; readonly most?: number }
/** Banda que lanza la nave por el aire (course_gadgets.c, Course_JumpsInit). */
export interface LeapPad extends TrackZone {
  /** Dónde se cae si se usa para atajar. Sin él, solo es un salto. */
  readonly landing: LeapLanding | null;
}
/** Suelo especial: el hielo desliza y el barro frena (fzx_course.h, ICE_* y DIRT_*). */
export type GroundKind = 'ice' | 'mud';
export interface GroundZone extends TrackZone { readonly kind: GroundKind }
/** Mina en el asfalto (course_gadgets.c, Course_LandminesInit). */
export interface MineSpot { readonly s: number; readonly lateral: number }
export interface RailSpan extends TrackSpan { readonly top: number }
export interface TrackZones {
  readonly boostPads: readonly TrackZone[];
  readonly pits: readonly TrackZone[];
  /** Tramos sin muros, por los que se puede caer (fzx_course.h, TRACK_SHAPE_BORDERLESS_ROAD). */
  readonly open: readonly OpenSpan[];
  /** Tramos bajo techo, dentro de un túnel. */
  readonly tunnels: readonly TrackSpan[];
  readonly loops: readonly TrackSpan[];
  readonly jumps: readonly JumpZone[];
  readonly leaps: readonly LeapPad[];
  readonly grounds: readonly GroundZone[];
  /** Huecos: la pista se corta y sigue más allá; hay que pasarlos volando (fzx_course.h, TRACK_SHAPE_AIR). */
  readonly gaps: readonly TrackSpan[];
  readonly mines: readonly MineSpot[];
  /** Muros que se pueden saltar, con la altura desde la que se pasa por encima. Los demás no se acaban nunca. */
  readonly rails: readonly RailSpan[];
  /** Trozos de calzada que faltan sin que se corte la pista: medio tubo sin suelo, por ejemplo. */
  readonly holes?: readonly TrackZone[];
  /** Tubos macizos también por fuera: quien llega volando y no entra por la boca, no está dentro. */
  readonly shells?: readonly TrackSpan[];
  /** Tubos de cristal de arriba abajo: solo cambia cómo se ven. */
  readonly glass?: readonly TrackSpan[];
  /** Tramos en los que la carretera se retuerce sobre sí misma y vuelve a quedar derecha. */
  readonly twists?: readonly TrackSpan[];
}
const NO_ZONES: TrackZones = { boostPads: [], pits: [], open: [], tunnels: [], loops: [], jumps: [], leaps: [], grounds: [], gaps: [], mines: [], rails: [] };

/** Sección del segundo camino respecto a la de la pista en ese mismo punto: apartada a la izquierda, alzada, y girada sobre sí misma en radianes. */
export interface SideShape { readonly aside: number; readonly lift: number; readonly roll: number; readonly halfWidth: number; readonly bend: number }
/** Segundo camino: por dónde va entre `start` y el final, dicho desde la pista, y lo que hay en él. */
export interface SideRoad { readonly span: TrackSpan; readonly shape: (s: number) => SideShape; readonly zones: Partial<TrackZones>; /** Donde es una rampa maciza, que cierra el paso por la calzada de al lado. */ readonly solid?: TrackSpan; /** Carril por el que se sigue por la pista y carril por el que se entra en este. */ readonly lanes: readonly [number, number] }

/** Por dónde va una zona, y lo que mide a cada lado, a `d` unidades de su principio. */
export const laneOf = ({ length, lateral, halfWidth, end }: TrackZone, d: number): { readonly lateral: number; readonly halfWidth: number } =>
  (end ? { lateral: lerp(lateral, end.lateral, d / length), halfWidth: lerp(halfWidth, end.halfWidth, d / length) } : { lateral, halfWidth });
/** ¿Cae dentro de la zona un punto a `d` unidades de su principio? */
function covers(zone: TrackZone, d: number, across: number): boolean {
  if (d >= zone.length) return false;
  if (!zone.end) return Math.abs(across - zone.lateral) < zone.halfWidth;
  const { lateral, halfWidth } = laneOf(zone, d);
  return Math.abs(across - lateral) < halfWidth;
}

/** Tubo o cilindro completos: no tienen bordes. */
export const isClosedSection = (bend: number): boolean => Math.abs(bend) > Math.PI * 2 * 0.985;

/** Inclinación a partir de la cual una carretera cuenta como pared o techo: unos 57 grados. */
const STEEP = 0.55;
/** La pista está tan girada que, de soltarse, la nave no volvería a caer sobre ella. */
export const isSteep = (up: Vec3): boolean => up.y < STEEP;
/** Lo que se puede ladear una bajada a plomo para que quien despega de ella siga teniéndola debajo. */
const DIVE_BANK = 0.35;
/** Cae a plomo, pero de frente y sin ladearse: quien sale volando por arriba vuelve a encontrar la pista abajo. */
export const isDive = ({ forward, left, up }: Basis): boolean => up.y > 0 && forward.y < 0 && Math.abs(left.y) < DIVE_BANK;

const SAMPLE_SPACING = 25;
const SUBDIVISIONS = 64;
const SLOPE_STEP = 20;
/** Muestras que se saltan al buscar un tramo por toda la vuelta. */
const SEARCH_STRIDE = 4;
/** Hueco entre el punto más bajo de la pista y el suelo, si el trazado no dice otro. */
export const GROUND_CLEARANCE = 420;
/** Antes del filo de un salto, desde dónde se empieza a mirar adónde caer. */
const AIM_BEFORE = 120;
/** Muestras que el segundo camino sigue más allá de sus dos puntas, para que en ellas también se sepa hacia dónde va. */
const SPARE = 8;
/** Lo que se perdona al entrar volando por la boca de un tubo: quien pega en el canto, entra. */
const MOUTH = 90;

/**
 * Circuito cerrado sobre una curva Catmull-Rom (course.c, Course_SplineGetPosition),
 * muestreada a distancia constante para que las consultas sean baratas. La sección es un
 * arco de curvatura variable: pasa de carretera a medio tubo, a tubo o a cilindro sin cortes, donde el
 * original usa formas separadas (fzx_course.h, TRACK_SHAPE_*).
 */
export class Track {
  readonly length: number;
  /** Altura del suelo sobre el que se levanta la pista. */
  readonly ground: number;
  /** Distancia a la que queda cada punto de control. */
  private readonly knots: number[];
  private readonly frames: TrackFrame[] = [];
  /** En el segundo camino, lo que mide de verdad cada muestra respecto a la distancia que cuenta: la de la pista, que es la que vale en carrera. */
  private stretch: Float64Array | null = null;
  private readonly spacing: number;
  /**
   * Segundo camino en parte de la vuelta. Es una pista entera, igual que esta salvo entre `span`: así una nave solo tiene que saber por
   * cuál va. Las distancias son las mismas en las dos, de modo que quien ataja por fuera de una curva gana el sitio que ahorra.
   */
  side: { readonly track: Track; readonly span: TrackSpan; readonly solid?: TrackSpan; readonly lanes: readonly [number, number] } | null = null;
  /** Velocidad por debajo de la cual las paredes no sujetan a la nave, en unidades por paso; 0 si sujetan siempre. */
  cling = 0;
  private readonly delta = new Vec3();
  private readonly frameA = createFrame();
  private readonly frameB = createFrame();
  private readonly before = new Vec3();

  /** @param pull lo que tira la pendiente de las naves, en partes de la gravedad: 0 si solo cuenta en el aire, como en el original */
  constructor(points: readonly ControlPoint[], readonly zones: TrackZones = NO_ZONES, clearance = GROUND_CLEARANCE, readonly pull = 0) {
    const n = points.length;
    const at = (i: number): ControlPoint => points[((i % n) + n) % n];
    const evaluate = (u: number, out: Vec3): Vec3 => {
      const i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t;
      return out.set(0, 0, 0)
        .addScaled(at(i - 1).pos, 0.5 * (2 * t2 - t - t3))
        .addScaled(at(i).pos, 1.5 * t3 - 2.5 * t2 + 1)
        .addScaled(at(i + 1).pos, 2 * t2 - 1.5 * t3 + 0.5 * t)
        .addScaled(at(i + 2).pos, 0.5 * (t3 - t2));
    };

    const cumulative = [0];
    const a = new Vec3(), b = new Vec3(), d = new Vec3();
    evaluate(0, a);
    for (let k = 1; k <= n * SUBDIVISIONS; k++) {
      evaluate(k / SUBDIVISIONS, b);
      cumulative.push(cumulative[k - 1] + d.subVectors(b, a).length());
      a.copy(b);
    }
    this.length = cumulative[cumulative.length - 1];
    this.knots = Array.from({ length: n + 1 }, (_, i) => cumulative[i * SUBDIVISIONS]);
    const count = Math.round(this.length / SAMPLE_SPACING);
    this.spacing = this.length / count;

    let k = 0;
    const banks: number[] = [], vertical = new Vec3(0, 1, 0), ups: Vec3[] = [];
    for (let i = 0; i < count; i++) {
      const target = i * this.spacing;
      while (cumulative[k + 1] < target) k++;
      const u = (k + (target - cumulative[k]) / (cumulative[k + 1] - cumulative[k])) / SUBDIVISIONS;
      const c = Math.floor(u), t = u - c;
      const frame = createFrame();
      evaluate(u, frame.pos);
      frame.halfWidth = lerp(at(c).halfWidth, at(c + 1).halfWidth, t);
      frame.bend = lerp(at(c).bend, at(c + 1).bend, t);
      const from = at(c).bank, swing = at(c + 1).bank - from;
      banks.push(from + (swing - Math.PI * 2 * Math.round(swing / (Math.PI * 2))) * t);
      ups.push(new Vec3().lerpVectors(at(c).up ?? vertical, at(c + 1).up ?? vertical, t));
      this.frames.push(frame);
    }

    this.ground = this.frames.reduce((low, f) => Math.min(low, f.pos.y), Infinity) - clearance;

    const wrap = (i: number): TrackFrame => this.frames[(i + count) % count];
    const up = new Vec3();
    for (let i = 0; i < count; i++) {
      const { basis } = this.frames[i];
      basis.forward.subVectors(wrap(i + 1).pos, wrap(i - 1).pos).normalize();
      basis.up.copy(ups[i]);
      basis.orthonormalizeAroundForward();
      up.set(0, 0, 0).addScaled(basis.up, exact.cos(banks[i])).addScaled(basis.left, exact.sin(banks[i]));
      basis.up.copy(up);
      basis.orthonormalizeAroundForward();
    }
    for (let i = 0; i < count; i++) {
      d.subVectors(wrap(i + 1).basis.forward, wrap(i - 1).basis.forward);
      this.frames[i].curvature = d.dot(this.frames[i].basis.left) / (2 * this.spacing);
      this.frames[i].rise = d.dot(this.frames[i].basis.up) / (2 * this.spacing);
    }
  }

  /** Traza el segundo camino. Solo se llama al construir la pista. */
  branch(points: readonly ControlPoint[], clearance: number | undefined, { span, shape, zones, solid, lanes }: SideRoad): void {
    const side = new Track(points, { ...NO_ZONES, ...zones }, clearance, this.pull), { frames, spacing } = side, count = frames.length;
    const start = Math.ceil(span.start / spacing), end = Math.floor((span.start + span.length) / spacing), first = start - SPARE, last = end + SPARE;
    const stretch = new Float64Array(count).fill(1), left = new Vec3(), d = new Vec3();
    for (let i = first; i <= last; i++) {
      const f = frames[i], { aside, lift, roll, halfWidth, bend } = shape(clamp(i, start, end) * spacing);
      left.copy(f.basis.left);
      // Se levanta a plomo de la calzada aunque esta baje: en una cuesta, seguir su techo echaría el segundo camino hacia delante y lo doblaría sobre sí mismo.
      const { forward, up } = f.basis;
      d.set(forward.x, 0, forward.z).normalize();
      up.addScaled(d, -up.dot(d)).normalize();
      f.pos.addScaled(left, aside).addScaled(up, lift);
      f.basis.up.scale(exact.cos(roll)).addScaled(left, exact.sin(roll));
      f.halfWidth = halfWidth;
      f.bend = bend;
    }
    // El rumbo, con los vecinos del propio camino.
    const near = (i: number): TrackFrame => frames[clamp(i, first, last)];
    for (let i = first; i <= last; i++) {
      d.subVectors(near(i + 1).pos, near(i - 1).pos);
      stretch[i] = d.length() / ((Math.min(last, i + 1) - Math.max(first, i - 1)) * spacing);
      frames[i].basis.forward.copy(d).normalize();
      frames[i].basis.orthonormalizeAroundForward();
    }
    for (let i = first; i <= last; i++) {
      const { forward } = near(i + 1).basis, back = near(i - 1).basis.forward, run = (Math.min(last, i + 1) - Math.max(first, i - 1)) * spacing * stretch[i];
      frames[i].curvature = d.subVectors(forward, back).dot(frames[i].basis.left) / run;
      frames[i].rise = d.dot(frames[i].basis.up) / run;
    }
    side.stretch = stretch;
    this.side = { track: side, span: { start: start * spacing, length: (end - start) * spacing }, solid, lanes };
  }

  /** ¿Hay dos caminos en `s`? */
  isSplit(s: number): boolean {
    const { side } = this;
    return side !== null && this.wrap(s - side.span.start) < side.span.length;
  }

  /** Distancia que corresponde a una fracción de la vuelta medida en planta, sin contar las cuestas. */
  fromPlan(fraction: number): number {
    const x = fraction * (this.knots.length - 1), i = Math.min(this.knots.length - 2, Math.floor(x));
    return lerp(this.knots[i], this.knots[i + 1], x - i);
  }

  /** Lo contrario: la fracción en planta de una distancia. */
  toPlan(s: number): number {
    const { knots } = this;
    let i = 0;
    while (i < knots.length - 2 && knots[i + 1] <= s) i++;
    return (i + (s - knots[i]) / (knots[i + 1] - knots[i])) / (knots.length - 1);
  }

  wrap(s: number): number { return ((s % this.length) + this.length) % this.length; }

  sample(s: number, out: TrackFrame): TrackFrame {
    const x = this.wrap(s) / this.spacing;
    const count = this.frames.length;
    const i = Math.floor(x) % count, t = x - Math.floor(x);
    const a = this.frames[i], b = this.frames[(i + 1) % count];
    // Es la consulta más repetida de la simulación: se interpola sin funciones auxiliares.
    const { pos: p } = out, { forward: f, up: u } = out.basis;
    const pa = a.pos, pb = b.pos, fa = a.basis.forward, fb = b.basis.forward, ua = a.basis.up, ub = b.basis.up;
    p.x = pa.x + (pb.x - pa.x) * t; p.y = pa.y + (pb.y - pa.y) * t; p.z = pa.z + (pb.z - pa.z) * t;
    f.x = fa.x + (fb.x - fa.x) * t; f.y = fa.y + (fb.y - fa.y) * t; f.z = fa.z + (fb.z - fa.z) * t;
    u.x = ua.x + (ub.x - ua.x) * t; u.y = ua.y + (ub.y - ua.y) * t; u.z = ua.z + (ub.z - ua.z) * t;
    out.basis.orthonormalizeAroundForward();
    out.halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
    out.curvature = a.curvature + (b.curvature - a.curvature) * t;
    out.rise = a.rise + (b.rise - a.rise) * t;
    out.bend = a.bend + (b.bend - a.bend) * t;
    return out;
  }

  /** Punto de una sección a `lateral` sobre el arco y a `height` sobre la superficie. */
  static sectionPoint(f: TrackFrame, lateral: number, height: number, out: Vec3): Vec3 {
    const k = f.bend / (2 * f.halfWidth);
    if (Math.abs(k) < 1e-7) {
      return out.copy(f.pos).addScaled(f.basis.left, lateral).addScaled(f.basis.up, height);
    }
    const angle = k * lateral, radius = 1 / k;
    return out.copy(f.pos)
      .addScaled(f.basis.left, exact.sin(angle) * (radius - height))
      .addScaled(f.basis.up, radius - exact.cos(angle) * (radius - height));
  }

  /**
   * Localiza `pos` sobre la pista buscando a partir de `hint` (mismo enfoque que
   * func_8009EBEC en course.c) y calcula la superficie que tiene debajo.
   */
  locate(pos: Vec3, hint: number, out: SurfacePoint): SurfacePoint {
    const f = this.frameA;
    let s = hint;
    for (let i = 0; i < 8; i++) {
      this.sample(s, f);
      this.delta.subVectors(pos, f.pos);
      const along = this.delta.dot(f.basis.forward);
      if (Math.abs(along) < 0.05) break;
      // El avance por punto se encoge o se estira según se esté por dentro o por fuera de la curva, también en vertical.
      const step = along / Math.max(0.3, 1 - f.curvature * this.delta.dot(f.basis.left) - f.rise * this.delta.dot(f.basis.up));
      s += this.stretch ? step / this.stretch[Math.floor(this.wrap(s) / this.spacing) % this.stretch.length] : step;
    }
    out.s = this.wrap(s);
    this.sample(out.s, f);
    this.delta.subVectors(pos, f.pos);
    const x = this.delta.dot(f.basis.left), y = this.delta.dot(f.basis.up);
    const k = f.bend / (2 * f.halfWidth);
    // Por fuera (k negativa) el centro de la curva queda bajo la pista: se miden desde él los mismos dos lados.
    const flat = Math.abs(k) < 1e-7, angle = flat ? 0 : k > 0 ? exact.atan2(x, 1 / k - y) : exact.atan2(-x, y - 1 / k);
    out.lateral = flat ? x : angle / k;
    out.halfWidth = f.halfWidth;
    out.curvature = f.curvature;
    out.bend = f.bend;
    Track.sectionPoint(f, out.lateral, 0, out.pos);

    // Pendiente real de la superficie: incluye lomas, peraltes y paredes que se cierran.
    this.sample(s + SLOPE_STEP, this.frameB);
    Track.sectionPoint(this.frameB, out.lateral, 0, out.basis.forward);
    this.sample(s - SLOPE_STEP, this.frameB);
    Track.sectionPoint(this.frameB, out.lateral, 0, this.before);
    out.basis.forward.addScaled(this.before, -1).normalize();
    out.basis.left.set(0, 0, 0)
      .addScaled(f.basis.left, exact.cos(angle)).addScaled(f.basis.up, exact.sin(angle));
    out.basis.up.crossVectors(out.basis.forward, out.basis.left);
    out.basis.orthonormalizeAroundForward();
    out.height = this.delta.subVectors(pos, out.pos).dot(out.basis.up);
    return out;
  }

  /**
   * Busca por toda la vuelta el tramo que hay debajo de un punto en el aire: tras un salto puede no ser el de partida.
   * Ya a ras del asfalto, vale también quien cae un poco por fuera del borde.
   * @param depth cuánto se puede estar por debajo sin haberlo perdido @param low altura a la que se empieza a mirar el margen
   * @param bare el margen donde no hay muros
   * @returns falso si debajo no hay pista; entonces `out` no sirve
   */
  locateBelow(pos: Vec3, out: SurfacePoint, depth: number, low: number, margin: number, bare = margin): boolean {
    const { delta, frames } = this, along = this.spacing * SEARCH_STRIDE;
    let lowest = Infinity, found = -1;
    for (let i = 0; i < frames.length; i += SEARCH_STRIDE) {
      if (this.isGap(i * this.spacing)) continue;
      const f = frames[i], dx = pos.x - f.pos.x, dz = pos.z - f.pos.z, reach = f.halfWidth + margin + along;
      if (dx * dx + dz * dz > reach * reach) continue;
      delta.subVectors(pos, f.pos);
      const height = delta.dot(f.basis.up), edge = bare !== margin && this.isOpen(i * this.spacing) ? bare : margin;
      if (height < -depth || height >= lowest) continue;
      if (Math.abs(delta.dot(f.basis.left)) > f.halfWidth + (height < low ? edge : 0) || Math.abs(delta.dot(f.basis.forward)) > along) continue;
      if (this.isShell(i * this.spacing) && !this.isWithin(f, pos)) continue;
      lowest = height;
      found = i * this.spacing;
    }
    if (found < 0) return false;
    this.locate(pos, found, out);
    if (this.isShell(out.s) && !this.isWithin(this.sample(out.s, this.frameB), pos)) return false;
    return !this.isGap(out.s) && !this.isHole(out.s, out.lateral) && Math.abs(out.lateral) <= out.halfWidth + (out.height < low ? (this.isOpen(out.s) ? bare : margin) : 0);
  }

  /** Altura del asfalto más bajo que hay alrededor de un punto; infinita si no hay ninguno. */
  lowestAround(pos: Vec3, radius: number): number {
    let lowest = Infinity;
    for (let i = 0; i < this.frames.length; i += SEARCH_STRIDE) {
      const { x, y, z } = this.frames[i].pos;
      if (y < lowest && !this.isGap(i * this.spacing) && exact.hypot(pos.x - x, pos.z - z) < radius) lowest = y;
    }
    return lowest;
  }

  /** Un tubo transparente entero. */
  isGlass(s: number): boolean {
    const { glass } = this.zones;
    return glass !== undefined && glass.some((t) => this.wrap(s - t.start) < t.length);
  }

  /** ¿Se está retorciendo ahí la carretera? */
  isTwisted(s: number): boolean {
    const { twists } = this.zones;
    return twists !== undefined && twists.some((t) => this.wrap(s - t.start) < t.length);
  }

  /** Un tubo macizo visto desde el aire. */
  isShell(s: number): boolean {
    const { shells } = this.zones;
    return shells !== undefined && shells.some((t) => this.wrap(s - t.start) < t.length);
  }

  /** ¿Está el punto dentro del tubo, y no por fuera ni por encima? */
  private isWithin(f: TrackFrame, pos: Vec3): boolean {
    // Donde aún se está abriendo o cerrando, casi plana, no hay techo por el que confundirse.
    if (f.bend < 0.5) return true;
    const radius = (2 * f.halfWidth) / f.bend, { delta } = this;
    delta.subVectors(pos, f.pos);
    return exact.hypot(delta.dot(f.basis.left), delta.dot(f.basis.up) - radius) < radius + MOUTH;
  }

  /** Indica si en `s` la pista no tiene muros. @param side si solo importa un lado: 1 el izquierdo, -1 el derecho */
  isOpen(s: number, side = 0): boolean {
    return this.zones.open.some((o) => (side === 0 || o.side === undefined || o.side === side) && this.wrap(s - o.start) < o.length);
  }

  /** Indica si ahí falta un trozo de calzada. */
  isHole(s: number, lateral: number): boolean {
    const { holes } = this.zones;
    return holes !== undefined && holes.some((z) => covers(z, this.wrap(s - z.start), lateral));
  }

  /** Indica si en `s` no hay pista, sino un hueco. */
  isGap(s: number): boolean {
    return this.zones.gaps.some((g) => this.wrap(s - g.start) < g.length);
  }

  /** El hueco en el que se está o, si no, el primero que haya a menos de `sight` por delante. */
  gapAhead(s: number, sight: number): TrackSpan | null {
    return this.zones.gaps.find((g) => this.wrap(g.start + g.length - s) < g.length + sight) ?? null;
  }

  /** Dónde conviene caer del salto que se está dando en `s`; nada si no se está en ninguno que lo diga. */
  aimAt(s: number): number | null {
    return this.zones.jumps.find(({ lip, aim }) => aim !== undefined && this.wrap(s - lip + AIM_BEFORE) < aim - lip + AIM_BEFORE)?.aim ?? null;
  }

  /** Altura a la que sigue la pista al otro lado del hueco que hay en `s`; infinita si no hay ninguno. */
  farSide(s: number): number {
    const gap = this.gapAhead(s, 0);
    return gap ? this.frames[Math.ceil(this.wrap(gap.start + gap.length) / this.spacing) % this.frames.length].pos.y : Infinity;
  }

  /** Altura desde la que se vuela por encima de los muros en `s`; infinita si no se puede. */
  wallTop(s: number): number {
    return this.zones.rails.find((r) => this.wrap(s - r.start) < r.length)?.top ?? Infinity;
  }

  /** Indica si en `s` la pista forma parte de un looping. */
  isLoop(s: number): boolean {
    return this.zones.loops.some((l) => this.wrap(s - l.start) < l.length);
  }

  /** Indica si en `s` se corre dentro de un túnel. */
  isCovered(s: number): boolean {
    return this.zones.tunnels.some((t) => this.wrap(s - t.start) < t.length);
  }

  /** La próxima banda de salto, si queda a menos de `sight` por delante. */
  leapAhead(s: number, sight: number): LeapPad | null {
    return this.zones.leaps.find((l) => this.wrap(l.start + l.length - s) < sight) ?? null;
  }

  /** Qué suelo especial hay en ese punto. */
  groundAt(s: number, lateral: number): GroundKind | null {
    const { grounds } = this.zones;
    return grounds.length === 0 ? null : grounds.find((z) => covers(z, this.wrap(s - z.start), lateral))?.kind ?? null;
  }

  /** Indica si el punto está sobre alguna de las zonas dadas. */
  isInside(zones: readonly TrackZone[], s: number, lateral: number): boolean {
    return zones.some((z) => covers(z, this.wrap(s - z.start), lateral));
  }
}
