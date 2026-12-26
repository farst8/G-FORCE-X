export interface Spot { readonly x: number; readonly y: number; readonly z: number }

/**
 * Distancia desde un punto hasta la más cercana de varias cámaras. Se pregunta miles de veces por fotograma: con la raíz a mano,
 * porque `Math.hypot` es varias veces más lento y deja basura en memoria.
 */
export function nearest({ x, y, z }: Spot, eyes: readonly Spot[]): number {
  let best = Infinity;
  for (let i = 0; i < eyes.length; i++) {
    const eye = eyes[i], dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, square = dx * dx + dy * dy + dz * dz;
    if (square < best) best = square;
  }
  return Math.sqrt(best);
}
