import type { Pilot } from '../game/settings';
import { pack, runScript } from '../pack/pack';
import { FLEET, callPilots, rivalsBeside } from '../race/roster';
import type { Livery } from './pilotArt';
import { helmet } from './pilotArt';
import type { Paint, Paints } from './shipCard';
import { hex } from './shipCard';

/**
 * Caras de los pilotos. Son dibujos del jugador, que los tiene en su pack: `Rotulos/pilotos/1.webp` a `30.webp`, en el orden de FLEET, y sus nombres en `pilotos.js`. Cada
 * piloto va con su nave, así que la cara la da la nave que lleve cada uno. Sin pack, o en una nave de otra procedencia, se ve un casco con los
 * colores de la nave.
 */
const FOLDER = 'Rotulos/pilotos', NAMES_FILE = `${FOLDER}/pilotos.js`, NAMES = 'pilotosOriginales';
const BOX = '-40 -44 80 88';

/** Por el número de la nave. */
const faces = new Map<number, string>();
const names = new Map<number, string>();

async function loadFace(ship: number, i: number): Promise<void> {
  const url = pack.url(`${FOLDER}/${i + 1}.webp`);
  if (!url) return;
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { return; }
  faces.set(ship, url);
}

/** Los nombres que haya en el texto de `pilotos.js`. */
export function namesIn(text: string): readonly string[] {
  try {
    const list: unknown = JSON.parse(new RegExp(`${NAMES}\\s*=\\s*(\\[[^\\]]*\\])`).exec(text)?.[1] ?? '[]');
    return Array.isArray(list) && list.length === FLEET.length && list.every((name) => typeof name === 'string') ? list : [];
  } catch { return []; }
}

const runNames = async (url: string): Promise<readonly string[]> => namesIn(`${NAMES}=${JSON.stringify(await runScript(url, NAMES) ?? [])}`);

/** Busca en el pack las caras y los nombres. */
export async function loadPilots(): Promise<void> {
  const kept = pack.kept(NAMES_FILE), url = pack.url(NAMES_FILE);
  await Promise.all([
    ...FLEET.map(loadFace),
    (async () => {
      if (!url) return;
      const list = kept ? namesIn(await kept.text()) : await runNames(url);
      list.forEach((name, i) => names.set(FLEET[i], name));
      callPilots(names);
    })(),
  ]);
}

const liveryOf = ({ hull, hullLight, accent }: Paint): Livery => ({ shell: hex(hull), stripe: hex(accent), suit: hex(hullLight), visor: hex(accent) });

/** Quién pilota una nave, si se sabe. */
export function pilotOf(ship: number): { readonly face: string; readonly name: string } | null {
  const face = faces.get(ship);
  return face ? { face, name: names.get(ship) ?? '' } : null;
}

/** Cara de un participante: la del piloto de su nave, o un casco con los colores de ella. @param id su puesto en la lista de la carrera */
export function portrait(id: number, pilots: readonly Pilot[], paints: Paints): string {
  const look = pilots[id] ?? rivalsBeside(pilots.map(({ ship }) => ship))[id - 1], face = faces.get(look.ship);
  if (face) return `<img class="portrait" src="${face}" alt="">`;
  return `<svg class="portrait" viewBox="${BOX}" aria-hidden="true"><g stroke-linejoin="round" stroke-linecap="round">${helmet(liveryOf(paints.of(look)))}</g></svg>`;
}
