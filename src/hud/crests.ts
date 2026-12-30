import type { CupKind } from '../game/cups';
import { isOriginal } from '../game/cups';
import { baseArt } from './baseArt';
import { lettering } from './lettering';
import { find } from './signs';

/**
 * Escudos de las copas y rótulo de la elección de pista. Los de nuestras copas son siempre los de G-Force (baseArt.ts). Los de las del original, que
 * solo salen con sus pistas cargadas, son los de F-Zero de la carpeta del jugador (signs.ts); quien tiene cartucho y no los dibujos ve uno con solo el nombre.
 * Los escudos comparten plantilla: mismas proporciones de imagen y el marco en el mismo sitio.
 */
const CRESTS: Readonly<Record<CupKind, string>> = {
  titan: 'titan-cup', spade: 'spade-cup', jade: 'jade-cup', fourth: 'fourth-cup', jack: 'jack-cup', queen: 'queen-cup', king: 'king-cup', joker: 'joker-cup', wild: 'x-cup', own: 'maker-cup',
};

/** Anchura de la imagen de la que salen las medidas, y su marco en ella, en píxeles: izquierda, arriba, derecha y abajo. */
const FULL = 1728;
const FRAME = [146, 110, 1582, 2209] as const;
/** Anchura de un escudo respecto a su altura. */
export const CREST_SHAPE = (FRAME[2] - FRAME[0]) / (FRAME[3] - FRAME[1]);
/** Altura a la que se guardan: la del elegido en una pantalla de 1440 líneas. */
const HEIGHT = 640;
const WIDTH = Math.round(HEIGHT * CREST_SHAPE);

const HEADING = { file: 'select-course', full: 2986, box: [60, 403, 2937, 886], width: 1100, margin: 30, glow: '#ff9a14' } as const;

type Paint = CanvasRenderingContext2D;
function sheet(width: number, height: number): Paint | null {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const paint = canvas.getContext('2d');
  if (paint) paint.imageSmoothingQuality = 'high';
  return paint;
}

/** Los que ya se han leído. */
const art = new Map<CupKind, HTMLCanvasElement>();
/** Se cumple al acabar de leerlos, con el rótulo si está. */
let finish: (heading: HTMLCanvasElement | null) => void = () => undefined, started = false;
const loaded = new Promise<HTMLCanvasElement | null>((resolve) => { finish = resolve; });

/** Lee los dibujos la primera vez que se pide, uno detrás de otro para no frenar la portada. La letra de los rótulos ya tiene que estar cargada. */
export async function loadCrests(): Promise<void> {
  if (started) return;
  started = true;
  for (const kind of Object.keys(CRESTS) as CupKind[]) {
    const image = await (isOriginal(kind) ? find : baseArt)(CRESTS[kind]), c = image && sheet(WIDTH, HEIGHT);
    if (!image || !c) continue;
    const [x0, y0, x1, y1] = FRAME, k = image.naturalWidth / FULL;
    c.drawImage(image, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, WIDTH, HEIGHT);
    art.set(kind, c.canvas);
  }
  const title = await find(HEADING.file), [x0, y0, x1, y1] = HEADING.box, { width, margin } = HEADING, height = (width * (y1 - y0)) / (x1 - x0);
  const c = title && sheet(width + margin * 2, Math.round(height) + margin * 2);
  if (title && c) {
    c.shadowColor = HEADING.glow;
    c.shadowBlur = margin * 0.7;
    const k = title.naturalWidth / HEADING.full;
    c.drawImage(title, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, margin, margin, width, height);
  }
  finish(c ? c.canvas : null);
}

/** Copia un dibujo en el lienzo de una pantalla. */
function put(to: HTMLCanvasElement, from: HTMLCanvasElement): void {
  Object.assign(to, { width: from.width, height: from.height });
  to.getContext('2d')?.drawImage(from, 0, 0);
}

/** Pone en un lienzo el escudo de una copa, en cuanto esté leído. */
export function paintCrest(canvas: HTMLCanvasElement, kind: CupKind): void {
  canvas.dataset.kind = kind;
  canvas.classList.add('crest');
  const ready = art.get(kind);
  if (ready) { put(canvas, ready); return; }
  // Mientras tanto, el hueco que va a ocupar.
  Object.assign(canvas, { width: WIDTH, height: HEIGHT });
  void loaded.then(() => {
    const late = art.get(kind);
    if (late && canvas.dataset.kind === kind) put(canvas, late);
  });
}

/** El rótulo «Select course», para ponerlo encima de una lista de pistas o de copas. */
export function courseHeading(): HTMLElement {
  const holder = Object.assign(document.createElement('div'), { className: 'heading', role: 'heading', ariaLabel: 'Select course' });
  void loaded.then((title) => {
    const canvas = document.createElement('canvas');
    put(canvas, title ?? lettering('Select course', 'gold'));
    holder.append(canvas);
    holder.classList.toggle('drawn', title !== null);
  });
  return holder;
}
