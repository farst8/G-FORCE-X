import type { RaceTheme } from '../audio/localAudio';
import type { Place } from '../generator/traits';
import { LEAP_PAD_LENGTH } from '../physics/constants';
import * as exact from '../math/exact';
import { sweepsOf } from '../track/circuitBuilder';
import type { GroundKind } from '../track/track';

/**
 * Sitio de la vuelta: de la esquina `corner` a la siguiente, de 0 a 1, contando desde la mitad de sus curvas. Así, al mover una
 * esquina, lo que hay en el resto de la pista se queda donde estaba.
 */
export interface Spot { corner: number; along: number }

/** Peralte de una curva que se alarga por la recta: lo que se mantiene entero desde el final de su arco, y en cuánto se endereza después. */
export interface Lean { hold: number; /** Nulo si es lo que pida lo inclinada que vaya. */ ease: number | null }
/** Los dos lados de una curva por los que se puede alargar su peralte: la recta por la que se llega y la que viene detrás. */
export const LEANS = ['before', 'after'] as const;
export type LeanSide = (typeof LEANS)[number];

/** Esquina del trazado, en planta. `radius` es el que se le quiere dar; si no cabe, se queda en lo que quepa. */
export interface Bend extends Partial<Record<LeanSide, Lean>> { x: number; z: number; radius: number; /** Peralte máximo, en radianes; nulo si es el de toda la pista. */ bank: number | null; /** Se inclina todo eso aunque sea una curva muy abierta. Las pistas de antes no lo llevan: en ellas se queda en lo que pida su radio. */ firm?: true }
/** Altura de la calzada en un sitio, y ancho a cada lado. Entre dos puntos se pasa de uno a otro con suavidad. */
export interface Rise extends Spot { y: number }
export interface Breadth extends Spot { half: number }

/** Lo que cambia la forma de la pista. En un salto, el sitio es el filo; en lo demás, el principio. En un salto al vacío, el largo es el del hueco: ahí no hay pista. */
export type Piece =
  | (Spot & { kind: 'loop'; radius: number; /** Cuánto se aparta la salida, a la izquierda de la entrada. */ shift: number })
  | (Spot & { kind: 'jump'; rise: number; drop: number })
  | (Spot & { kind: 'gap'; rise: number; drop: number; length: number })
  | (Spot & { kind: 'tube' | 'cylinder' | 'half pipe'; length: number; half: number })
  | (Spot & { kind: 'twist'; length: number; /** Hasta dónde gira la calzada sobre sí misma, en grados y a la izquierda. */ turn: number; /** Lo que se queda así. */ hold: number; /** Se endereza sin dejar de girar, hasta completar la vuelta, en vez de volver atrás. */ on: boolean })
  | (Spot & { kind: 'tunnel' | 'open'; length: number });
export type PieceKind = Piece['kind'];

/** Lo que va pintado en la calzada. En la recarga, el sitio y el largo son los de la franja. */
export interface Item extends Spot { kind: 'boost' | 'leap' | 'energy' | GroundKind; length: number; lateral: number; half: number }
export type ItemKind = Item['kind'];

/** Una pista mientras se edita: pocos datos, fáciles de cambiar y de guardar. compile.ts la convierte en un circuito. */
export interface Sketch {
  name: string;
  place: Place;
  music: RaceTheme;
  neon: number;
  /** Peralte máximo de las curvas, en radianes. */
  bank: number;
  /** Línea de salida. */
  start: Spot;
  corners: Bend[];
  heights: Rise[];
  widths: Breadth[];
  pieces: Piece[];
  items: Item[];
}

export const PIECE_KINDS: readonly PieceKind[] = ['jump', 'gap', 'loop', 'twist', 'tube', 'cylinder', 'half pipe', 'tunnel', 'open'];
export const ITEM_KINDS: readonly ItemKind[] = ['boost', 'leap', 'energy', 'ice', 'mud'];

export type Range = readonly [least: number, most: number];
/** Entre qué valores se puede mover cada cosa. Lo leen el editor y quien abre un archivo de fuera. */
export const LIMITS = {
  /** Vértices a esta distancia del centro, como mucho: 9 km. */
  reach: [-90000, 90000], corners: [3, 60], radius: [860, 9000], bank: [0, 0.8], lean: [0, 60000], ease: [300, 12000], y: [-3000, 9000], half: [150, 800],
  loop: [900, 2400], shift: [-1700, 1700], rise: [40, 420], drop: [0, 1500], gap: [600, 4200],
  twist: [1200, 30000], turn: [-720, 720], hold: [0, 12000], tube: [6200, 16000], tunnel: [800, 14000], open: [600, 14000],
  boost: [170, 170], leap: [LEAP_PAD_LENGTH, LEAP_PAD_LENGTH], energy: [900, 7000], ground: [400, 5000], lateral: [-800, 800], spot: [40, 800],
  points: [0, 200], things: [0, 200],
} as const satisfies Record<string, Range>;
/** Semiancho de una sección redonda: lo que mide su arco. */
export const ROUND_HALF = { tube: [700, 1100], cylinder: [600, 1100], 'half pipe': [420, 800] } as const satisfies Record<string, Range>;

type RoundKind = keyof typeof ROUND_HALF;
export const roundRange = (kind: RoundKind): Range => ROUND_HALF[kind];
export const isRound = (piece: Piece): piece is Extract<Piece, { kind: 'tube' | 'cylinder' | 'half pipe' }> => piece.kind in ROUND_HALF;
/** Un salto, con pista detrás de la rampa o sin ella. */
export const isRamp = (piece: Piece): piece is Extract<Piece, { kind: 'jump' | 'gap' }> => piece.kind === 'jump' || piece.kind === 'gap';

export type Twist = Extract<Piece, { kind: 'twist' }>;
/** Tras una vuelta entera ya está derecha: no hay postura en la que quedarse. */
export const holdOf = ({ turn, on, hold }: Pick<Twist, 'turn' | 'on' | 'hold'>): number => (on && turn % 360 === 0 ? 0 : hold);
/** Lo que se puede doblar la calzada en sus bordes, hacia arriba o hacia abajo, sin que quien va por ellos a 1.300 km/h se quede en el aire: el inverso de un radio. */
const EDGE_BEND = 1 / 5000;
/** Lo que tiene que medir para que no pase, según el semiancho de la calzada. Con las entradas y salidas suaves de circuitBuilder.ts, lo que más se dobla un giro de `a` radianes en `l` unidades es π²·a / 2l². */
export const smoothTwist = (twist: Pick<Twist, 'turn' | 'on' | 'hold'>, half: number): number =>
  holdOf(twist) + sweepsOf({ turn: twist.turn / 360, on: twist.on }).reduce((long, turns) => long + Math.sqrt((turns * Math.PI * Math.PI * Math.PI * half) / EDGE_BEND), 0);
/** Lo que necesita una calzada con ese peralte, en radianes, para enderezarse sin que pase. */
export const smoothLean = (bank: number, half: number): number => Math.sqrt((bank * exact.square(Math.PI) * half) / 2 / EDGE_BEND);
export const isSharp = (twist: Twist, half: number): boolean => twist.length < smoothTwist(twist, half);
/** Lo menos que puede medir, de lo que haría falta en una calzada corriente: aún más cerrada no hay quien la corra. */
const SHARPEST = 0.5, USUAL = 350;
export const leastTwist = (twist: Pick<Twist, 'turn' | 'on' | 'hold'>): number => Math.max(LIMITS.twist[0], holdOf(twist) + Math.ceil((smoothTwist(twist, USUAL) - holdOf(twist)) * SHARPEST));

/** Entre qué largos puede ir una pieza que se estira; las demás no tienen. */
export function lengthRange(kind: PieceKind | ItemKind): Range | null {
  if (kind === 'loop' || kind === 'jump') return null;
  if (kind === 'ice' || kind === 'mud') return LIMITS.ground;
  return kind === 'tube' || kind === 'cylinder' || kind === 'half pipe' ? LIMITS.tube : LIMITS[kind];
}
