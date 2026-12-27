import type { CircuitSpec, Corner, LeapSpec, ZoneSpec } from './circuitBuilder';
import { measureCorners } from './circuitBuilder';

/** Todas las esquinas son de noventa grados justos: solo cambia lo que se redondean. */
const square = (x: number, z: number, radius = 500): Corner => ({ x, z, radius });

/** Ancho de cada diente del cierre y del trozo de pista que queda entre uno y otro: de ellos sale a qué velocidad se salta cada cosa. */
const TOOTH = 1700, ISLAND = 1700;
/** Lo que se vuela para cruzar la puerta. */
const GATE = 2400;

const CORNERS: readonly Corner[] = [
  // Recta de meta hacia el este, y primer quiebro: ancho y con muros, para ir aprendiendo.
  square(9600, 0, 700), square(9600, -4000), square(10900, -4000), square(10900, -9800, 1000),
  // Las tres almenas, la de en medio más honda. En línea recta por encima de ellas sigue la pista.
  square(6200, -9800), square(6200, -11300), square(6200 - TOOTH, -11300), square(6200 - TOOTH, -9800),
  square(6200 - TOOTH - ISLAND, -9800), square(6200 - TOOTH - ISLAND, -12300), square(6200 - 2 * TOOTH - ISLAND, -12300), square(6200 - 2 * TOOTH - ISLAND, -9800),
  square(6200 - 2 * (TOOTH + ISLAND), -9800), square(6200 - 2 * (TOOTH + ISLAND), -11300), square(6200 - 3 * TOOTH - 2 * ISLAND, -11300), square(6200 - 3 * TOOTH - 2 * ISLAND, -9800),
  // La greca: hacia dentro y otra vez hacia fuera, con el segundo quiebro en la vuelta.
  square(-6900, -9800, 900), square(-6900, -6900, 900), square(4000, -6900, 1200), square(4000, -3700, 1200),
  square(-2400, -3700), square(-2400, -5000), square(-9800, -5000, 800), square(-9800, 0, 700),
  // La calzada larga y estrecha, la puerta y el rodeo por la recarga.
  square(-1300, 0), square(-1300, 3000, 520), square(-1300 + GATE, 3000, 520), square(-1300 + GATE, 0),
];
const START_AT = 0.42;
/** Altura de la calzada, la misma en toda la vuelta. */
const LEVEL = 600;
/** Para quien construye alrededor: dónde está la puerta y por dónde van las almenas. */
export const DRAGON_PLACES = { level: LEVEL, gate: { x: -1300 + GATE / 2, z: 0 }, scales: { z: -9800, east: 6200, west: 6200 - 3 * TOOTH - 2 * ISLAND, step: TOOTH + ISLAND } } as const;

/** Vértices por su nombre, para situar las cosas en la recta que sale de cada uno. */
const LEG = { step: 0, across: 1, climb: 2, scales: 3, first: 7, second: 11, third: 15, west: 16, alley: 17, turn: 18, back: 19, notch: 20, pool: 21, fall: 22, causeway: 23, dive: 24, spring: 25, rise: 26, home: 27 } as const;
type Leg = keyof typeof LEG;

/** Fracción de vuelta a tantas unidades del vértice del que sale una recta. */
const along = ((): ((leg: Leg, from: number) => number) => {
  const stretches = measureCorners(CORNERS), last = CORNERS.length - 1, total = stretches.reduce((sum, { arc, straight }) => sum + arc + straight, 0);
  return (leg, from) => {
    const k = LEG[leg];
    let way = stretches[last].straight * (1 - START_AT);
    for (let i = 0; i < k; i++) way += stretches[i].arc + stretches[i].straight;
    return ((way + stretches[k].arc + from - CORNERS[k].radius) / total) % 1;
  };
})();

const pad = (leg: Leg, from: number, lateral: number, halfWidth = 66): ZoneSpec => ({ at: along(leg, from), length: 170, lateral, halfWidth });
/** Banda de media calzada. Si es un atajo, a dónde lleva: recta, distancia, carril y a cuánto hay que ir como poco. */
const band = (leg: Leg, from: number, lateral: number, halfWidth: number, to?: readonly [Leg, number, number, number]): LeapSpec => ({ at: along(leg, from), lateral, halfWidth, ...(to ? { to: [along(to[0], to[1]), to[2], to[3]] as const } : {}) });

/**
 * La Puerta del Dragón. Lo que hace especial a Mute City 3, medido en el original: todo llano, sin peraltes y a escuadra; bandas que
 * ocupan media calzada, así que cada vuelta se elige; un turbo que lleva a una banda y esa banda, a otra; y una pista que empieza ancha y con muros
 * y acaba estrecha y sin ellos (fzx_course.h, JUMP_LEFT y JUMP_RIGHT; course_gadgets.c, Course_JumpsInit). El trazado, las medidas y lo
 * que hay al otro lado de cada salto son propios:
 * - un quiebro que se corta en diagonal;
 * - tres almenas que se saltan de una en una, encadenadas, o dos de golpe si se llega a más de 1.200;
 * - y la puerta, que cruza volando quien puede pasarse sin la recarga, que está en el rodeo.
 */
export const DRAGON_CIRCUIT: CircuitSpec = {
  corners: CORNERS,
  startAt: START_AT,
  heights: [[0, LEVEL], [1, LEVEL]],
  halfWidths: [
    [0, 430], [along('step', 1000), 430], [along('climb', 1600), 430], [along('climb', 3800), 360], [along('scales', 1200), 360], [along('scales', 3000), 340],
    [along('third', 600), 340], [along('third', 1800), 400], [along('west', 1000), 400], [along('alley', 1500), 430], [along('back', 1500), 430], [along('back', 4200), 350], [along('notch', 700), 420], [along('pool', 2400), 420],
    [along('pool', 4200), 300], [along('causeway', 800), 270], [along('causeway', 7600), 270], [along('dive', 700), 300], [along('rise', 2300), 300], [along('home', 600), 430], [1, 430],
  ],
  bends: [[0, 0], [1, 0]],
  maxBank: 0,
  tight: true,
  leaps: [
    band('step', 3250, -215, 200, ['climb', 1500, 0, 700]),
    band('scales', 4100, -205, 125, ['first', 600, -164, 700]), band('first', ISLAND - 640, -205, 125, ['second', 600, -164, 700]), band('second', ISLAND - 640, -205, 125, ['third', 700, -164, 700]),
    band('back', 5750, -170, 160, ['pool', 1500, 0, 700]),
    // En plena recta y sin muros: no ataja nada, pero con el morro abajo se cae más deprisa de lo que se salió.
    band('causeway', 2300, 140, 125),
    band('causeway', 7850, -140, 125, ['home', 420, 0, 900]),
  ],
  padsToScale: true,
  boostPads: [
    pad('step', 2000, -215), pad('climb', 3600, 200),
    // Hacia las almenas, en el carril de las bandas.
    pad('scales', 2900, -170), pad('third', 2600, 0),
    pad('alley', 5000, 200), pad('back', 3300, -170), pad('fall', 2300, 0),
    // En la recta sin muros. Los dos últimos, juntos, dan lo que hace falta para cruzar la puerta.
    pad('causeway', 1300, 130), pad('causeway', 5300, -130), pad('causeway', 6700, -130),
  ],
  // La grande, a los dos lados del rodeo de la puerta: quien la salta se queda sin ella. Y un sorbo para todos en la vuelta.
  pits: [
    { at: along('dive', 750), length: 1600, lateral: 215, halfWidth: 75 }, { at: along('dive', 750), length: 1600, lateral: -215, halfWidth: 75 },
    { at: along('spring', 650), length: 1300, lateral: 215, halfWidth: 75 }, { at: along('spring', 650), length: 1300, lateral: -215, halfWidth: 75 },
    { at: along('rise', 750), length: 1600, lateral: 215, halfWidth: 75 }, { at: along('rise', 750), length: 1600, lateral: -215, halfWidth: 75 },
    { at: along('pool', 3600), length: 1900, lateral: 230, halfWidth: 80 },
  ],
  open: [[along('causeway', 1700), along('causeway', 7900)]],
  // Debajo no hay más que el vacío entre las torres.
  clearance: 1900,
};
