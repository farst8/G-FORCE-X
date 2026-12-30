/**
 * Los dibujos que trae el juego: los rótulos de carrera, los carteles del menú, los escudos de las copas y el nombre de la portada.
 * Son los del autor (`rotulos/`), sin nada del juego original, y se ven cuando el jugador no tiene los suyos en la carpeta `Rotulos`
 * de su pack. Guardan el encuadre de las imágenes grandes de las que salen, así que las medidas valen para unas y otras a escala.
 */
const FILES = import.meta.glob<string>('./rotulos/**/*.webp', { eager: true, query: '?inline', import: 'default' });

/** Un dibujo del juego, o nada si no lo trae. @param name como `final-lap` o `cifras/3` */
export async function baseArt(name: string): Promise<HTMLImageElement | null> {
  const url = FILES[`./rotulos/${name}.webp`];
  if (!url) return null;
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { return null; }
  return image;
}

/** Nombres de todos los que trae. */
export const BASE_ART: readonly string[] = Object.keys(FILES).map((path) => path.replace(/^\.\/rotulos\/|\.webp$/g, ''));
