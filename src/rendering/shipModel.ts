import type * as THREE from 'three';
import { designOfShip, planOf } from '../shipyard/fleet';
import type { Paint } from './palette';
import { LIVERIES } from './palette';
import { AGUIJON } from './ships/aguijon';
import { AJOLOTE } from './ships/ajolote_mk2';
import { ALCOTAN } from './ships/alcotan';
import { ARMADILLO } from './ships/armadillo_mk2';
import { ARMINO } from './ships/armino_mk2';
import { BARRACUDA } from './ships/barracuda_mk2';
import { BOGAVANTE } from './ships/bogavante_mk2';
import { BUNKER } from './ships/bunker_mk2';
import { CAMALEON } from './ships/camaleon_mk2';
import { CARDENAL } from './ships/cardenal_mk2';
import { CAREY } from './ships/carey_mk2';
import { CHACAL } from './ships/chacal_mk2';
import { CIERVO } from './ships/ciervo_mk2';
import { CLASSICS } from './ships/classics';
import { CORALILLO } from './ships/coralillo_mk2';
import { CUERVO } from './ships/cuervo_mk2';
import { CUANTICA } from './ships/cuantica';
import { DESFASE } from './ships/desfase';
import { ERMITANO } from './ships/ermitano';
import { ESCARABAJO } from './ships/escarabajo_mk2';
import { GALLO } from './ships/gallo_mk2';
import { GARZA } from './ships/garza_mk2';
import { GEMINIS } from './ships/geminis_mk2';
import { GUACAMAYA } from './ships/guacamaya';
import { HAMSTER } from './ships/hamster';
import { HIPOPOTAMO } from './ships/hipopotamo_mk2';
import { IBICE } from './ships/ibice_mk2';
import { LECHUZA } from './ships/lechuza';
import { MANTA } from './ships/manta';
import { MANTIS } from './ships/mantis';
import { MARLIN } from './ships/marlin_mk2';
import { MARSOPA } from './ships/marsopa';
import { MARTILLO } from './ships/martillo_mk2';
import { MARTIN_PESCADOR } from './ships/martin_pescador_mk2';
import { MASTIN } from './ships/mastin';
import { NARVAL } from './ships/narval_mk2';
import { NOCTULA } from './ships/noctula';
import { OCELOTE } from './ships/ocelote_mk2';
import { PANTERA } from './ships/pantera_mk2';
import { PESCADORA } from './ships/pescadora_mk2';
import { PEZ_GLOBO } from './ships/pezglobo';
import { PRISMA } from './ships/prisma';
import { ROTOR } from './ships/rotor';
import { SALAMANDRA } from './ships/salamandra_mk2';
import type { ShipDesign } from './ships/shipBuilder';
import { withDetail } from './ships/shipBuilder';
import { TEJON } from './ships/tejon_mk2';
import { TINTORERA } from './ships/tintorera';
import { TORMENTA } from './ships/tormenta';
import { VERBENA } from './ships/verbena';
import { VIBORA } from './ships/vibora';
import { ZAPATERO } from './ships/zapatero_mk2';
import { ZORRO } from './ships/zorro_mk2';
import { designFrom } from './shipyard/assembly';

/**
 * Las naves se modelaron de unas 66 unidades de largo y 52 de ancho; las del original miden unas 37 de ancho. Aquí se
 * quedan en 43: lo bastante pequeñas para que la pista se vea ancha y la velocidad se note, sin perder su detalle. Con las
 * físicas del original encogen hasta la medida de allí (physics/rules.ts, shipSize).
 */
export const SHIP_SCALE = 0.82;

const resize = <T extends object>(part: T, scale: number): T =>
  Object.fromEntries(Object.entries(part).map(([key, value]) => [key, (value as number) * scale])) as T;

const toScale = (d: ShipDesign, scale: number): ShipDesign => ({
  nozzles: d.nozzles.map((n) => resize(n, scale)),
  bar: d.bar && resize(d.bar, scale),
  arc: d.arc && resize(d.arc, scale),
  flame: d.flame,
  under: d.under,
  paint: d.paint,
  build: (livery) => d.build(livery).scale(scale, scale, scale),
});

/** Por su número, el de SHIPS (race/roster.ts). Las 30 del original van en su versión Mk II; las de antes, en ships/classics.ts. Las otras 20 están guardadas (FLEET). */
const DESIGNS: Readonly<Record<number, ShipDesign>> = {
  0: ALCOTAN, 1: MASTIN, 5: MANTA, 7: AGUIJON, 9: MARLIN, 10: CAREY, 11: ARMINO, 12: GARZA,
  13: IBICE, 14: MANTIS, 15: GEMINIS, 16: ARMADILLO, 17: BOGAVANTE, 18: VERBENA, 19: BUNKER, 20: NOCTULA,
  21: GUACAMAYA, 22: TINTORERA, 23: MARSOPA, 24: ESCARABAJO, 25: SALAMANDRA, 26: LECHUZA, 27: OCELOTE, 28: CORALILLO,
  29: HIPOPOTAMO, 30: CARDENAL, 31: AJOLOTE, 32: BARRACUDA, 33: TEJON, 34: CIERVO, 35: MARTILLO, 36: CAMALEON,
  37: PESCADORA, 38: NARVAL, 39: ZORRO, 40: CHACAL, 41: PANTERA, 42: HAMSTER, 43: VIBORA, 44: GALLO,
  45: ZAPATERO, 46: MARTIN_PESCADOR, 47: PEZ_GLOBO, 48: ERMITANO, 49: CUERVO, 50: TORMENTA, 51: CUANTICA, 52: ROTOR,
  53: DESFASE, 54: PRISMA,
};

/**
 * Aspecto de una nave: diseño, pintura y, si no es el nuestro, tamaño en proporción a él. La pintura 0 es la de fábrica y las demás, las
 * de LIVERIES.
 */
export interface ShipLook {
  readonly ship: number;
  readonly livery: number;
  readonly size?: number;
  /** Si es de las 30 del original, como en él (sí) o en Mk II (no). Sin decirlo, como se haya elegido en las opciones. */
  readonly classic?: boolean;
}

const geometries = new Map<string, THREE.BufferGeometry>();

/** Las naves del astillero que se han montado: cambian a cada pieza que se prueba, y se olvidan las que llevan más tiempo sin verse. */
const built = new Map<string, ShipDesign>();
const MOST_BUILT = 48;

/** Si las 30 naves del original salen como en él o en su versión Mk II. Lo decide quien monta el juego, y se pregunta cada vez que se viste una. */
let asked: () => boolean = () => false;
export const dressClassics = (wanted: () => boolean): void => { asked = wanted; };
export const classicShips = (): boolean => asked();

/** Con qué se distingue una nave de otra: las del astillero, por cómo son y no por su número, que puede pasar a ser de otra. */
export const keyOf = (ship: number, classic = classicShips()): string => {
  const own = designOfShip(ship);
  return own ? `${own.code}/${own.name}` : ship in CLASSICS && classic ? `${ship}-classic` : String(ship);
};

function sourceOf({ ship, classic = classicShips() }: Pick<ShipLook, 'ship' | 'classic'>): ShipDesign {
  const plan = planOf(ship);
  if (!plan) return (classic ? CLASSICS[ship] : undefined) ?? DESIGNS[ship];
  const key = keyOf(ship), design = built.get(key) ?? designFrom(plan);
  built.delete(key);
  built.set(key, design);
  for (const old of built.keys()) {
    if (built.size <= MOST_BUILT) break;
    built.delete(old);
    for (const [name, geometry] of geometries) {
      if (!name.startsWith(`${old}.`)) continue;
      // Si aún se está viendo en algún sitio, la tarjeta gráfica la vuelve a cargar sola.
      geometry.dispose();
      geometries.delete(name);
    }
  }
  return design;
}

/** De las unidades en que se modeló una nave a las de la pista. */
export const scaleOf = ({ size = 1 }: ShipLook): number => SHIP_SCALE * size;
export const designOf = (look: ShipLook): ShipDesign => toScale(sourceOf(look), scaleOf(look));
export const LIVERY_NAMES: readonly string[] = ['Factory', ...LIVERIES.map((l) => l.name)];
export const liveryOf = ({ livery, ...look }: ShipLook): Paint => (livery === 0 ? sourceOf(look).paint : LIVERIES[livery - 1]);

/**
 * Malla de una nave pintada; se construye una vez y se comparte entre las que coinciden.
 * @param fine con todo el detalle, para verla de cerca; sin él, con las planchas justas
 */
export function shipGeometry(look: ShipLook, fine = false): THREE.BufferGeometry {
  const key = `${keyOf(look.ship, look.classic)}.${look.livery}.${look.size ?? 1}${fine ? '.fine' : ''}`;
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = withDetail(fine, () => designOf(look).build(liveryOf(look)));
    geometries.set(key, geometry);
  }
  return geometry;
}
