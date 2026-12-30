import { AJOLOTE } from './ajolote';
import { ARMADILLO } from './armadillo';
import { ARMINO } from './armino';
import { BARRACUDA } from './barracuda';
import { BOGAVANTE } from './bogavante';
import { BUNKER } from './bunker';
import { CAMALEON } from './camaleon';
import { CARDENAL } from './cardenal';
import { CAREY } from './carey';
import { CHACAL } from './chacal';
import { CIERVO } from './ciervo';
import { CORALILLO } from './coralillo';
import { CUERVO } from './cuervo';
import { ESCARABAJO } from './escarabajo';
import { GALLO } from './gallo';
import { GARZA } from './garza';
import { GEMINIS } from './geminis';
import { HIPOPOTAMO } from './hipopotamo';
import { IBICE } from './ibice';
import { MARLIN } from './marlin';
import { MARTILLO } from './martillo';
import { MARTIN_PESCADOR } from './martinpescador';
import { NARVAL } from './narval';
import { OCELOTE } from './ocelote';
import { PANTERA } from './pantera';
import { PESCADORA } from './pescadora';
import { SALAMANDRA } from './salamandra';
import { TEJON } from './tejon';
import { ZAPATERO } from './zapatero';
import { ZORRO } from './zorro';
import type { ShipDesign } from './shipBuilder';

/**
 * Las 30 naves del original tal como las remasterizamos antes de tener sus Mk II, por su número, el de SHIPS (race/roster.ts). Solo se
 * pueden elegir con el cartucho cargado, igual que sus pistas.
 */
export const CLASSICS: Readonly<Record<number, ShipDesign>> = {
  9: MARLIN, 10: CAREY, 11: ARMINO, 12: GARZA, 13: IBICE, 15: GEMINIS, 16: ARMADILLO, 17: BOGAVANTE,
  19: BUNKER, 24: ESCARABAJO, 25: SALAMANDRA, 27: OCELOTE, 28: CORALILLO, 29: HIPOPOTAMO, 30: CARDENAL, 31: AJOLOTE,
  32: BARRACUDA, 33: TEJON, 34: CIERVO, 35: MARTILLO, 36: CAMALEON, 37: PESCADORA, 38: NARVAL, 39: ZORRO,
  40: CHACAL, 41: PANTERA, 44: GALLO, 45: ZAPATERO, 46: MARTIN_PESCADOR, 49: CUERVO,
};
