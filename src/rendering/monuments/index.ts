import { ANCHOR } from './anchor';
import { BROKEN_SPANS } from './brokenSpans';
import { CIRCUS } from './circus';
import { CRATER } from './crater';
import { DAM_WORKS } from './dam';
import { DRAGON_GATE } from './dragonGate';
import { HELIX_AXIS } from './helixAxis';
import { HOURGLASS } from './hourglass';
import { LEVIATHAN } from './leviathan';
import { FALLEN_GIANTS } from './logs';
import { MAINFRAME_CORE } from './mainframeCore';
import type { MonumentPlan } from './monument';
import { SPIRE } from './spire';
import { STARWHEEL } from './starwheel';
import { SUNS_CORE } from './suns';
import { TEMPLE_RUINS } from './temple';
import { WATERFALLS } from './waterfalls';
import { WORLD_TREE } from './worldTree';
import { WRECK } from './wreck';

/**
 * Los que hay: el procesador, el reloj de arena, el eje de la hélice, el puente partido y el volcán; y en la selva, la nave perdida, las
 * cataratas, el árbol del mundo, la pirámide, los troncos caídos y la presa. Aparte, el esqueleto del leviatán, la estación, la aguja del ciclón,
 * la columna del abismo, los dos soles, la puerta del dragón y la feria de medianoche.
 */
export type MonumentKind = 'core' | 'hourglass' | 'axis' | 'spans' | 'crater' | 'wreck' | 'falls' | 'tree' | 'temple' | 'logs' | 'dam' | 'leviathan' | 'starwheel' | 'spire' | 'anchor' | 'suns' | 'gate' | 'circus';

export const MONUMENTS: Record<MonumentKind, MonumentPlan> = {
  core: MAINFRAME_CORE, hourglass: HOURGLASS, axis: HELIX_AXIS, spans: BROKEN_SPANS, crater: CRATER,
  wreck: WRECK, falls: WATERFALLS, tree: WORLD_TREE, temple: TEMPLE_RUINS, logs: FALLEN_GIANTS, dam: DAM_WORKS, leviathan: LEVIATHAN, starwheel: STARWHEEL, spire: SPIRE, anchor: ANCHOR, suns: SUNS_CORE, gate: DRAGON_GATE, circus: CIRCUS,
};
