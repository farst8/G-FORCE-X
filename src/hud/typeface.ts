import black from './letras/g-force-900.woff2?inline';
import bold from './letras/g-force-700.woff2?inline';
import medium from './letras/g-force-500.woff2?inline';

/**
 * La letra del juego, dibujada para él: trazo recto, esquinas en chaflán y remates al bies, como la de una recreativa, con todas las cifras igual de
 * anchas. Sale de letras/letra.py. Los rótulos grandes llevan la suya (lettering.ts).
 */
const FAMILY = 'G-Force';
/** Para los lienzos; las hojas de estilo la nombran igual. */
export const TYPEFACE = `${FAMILY}, system-ui, sans-serif`;

/** Hay que esperarla antes de dibujar nada: un lienzo no se vuelve a dibujar cuando llega la letra. */
export async function loadTypeface(): Promise<void> {
  const faces = ([[medium, '500'], [bold, '700'], [black, '900']] as const).map(([data, weight]) => new FontFace(FAMILY, `url(${data})`, { weight }));
  for (const face of faces) document.fonts.add(await face.load());
}
