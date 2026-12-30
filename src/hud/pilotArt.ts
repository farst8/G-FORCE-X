/**
 * Dibujos de tebeo hechos con trazos: contorno negro, dos tonos planos y trama de puntos en las sombras.
 * Los personajes son propios: mecánicos y pilotos con el casco puesto, que se distinguen por sus colores.
 */
export interface Livery {
  /** Casco, su franja y el traje. */
  readonly shell: string;
  readonly stripe: string;
  readonly suit: string;
  /** Lo que brilla en la visera. */
  readonly visor: string;
}

const INK = '#07060d';

/** Casco visto de frente, centrado en el origen: unas 64 unidades de ancho por 74 de alto. */
export function helmet({ shell, stripe, visor }: Livery): string {
  const dome = 'M-31 6C-34 -27 -19 -41 0 -41C19 -41 34 -27 31 6C30 20 25 29 17 33L-17 33C-25 29 -30 20 -31 6Z';
  const glass = 'M-25 -9C-20 -17 20 -17 25 -9L23 8C13 14 -13 14 -23 8Z';
  return `<g stroke-linejoin="round" stroke-linecap="round">
    <path d="M-36 -4h72v13h-72z" fill="#2b3040" stroke="${INK}" stroke-width="4"/>
    <path d="${dome}" fill="${shell}" stroke="${INK}" stroke-width="4.5"/>
    <path d="M9 -40C27 -36 33 -22 31 6C30 20 25 29 17 33L6 33C20 22 24 -12 9 -40Z" fill="${INK}" opacity="0.34"/>
    <path d="M-7 -41C-3 -42 3 -42 7 -41L5 -13L-5 -13Z" fill="${stripe}" stroke="${INK}" stroke-width="2"/>
    <path d="M-22 -26C-18 -33 -13 -36 -9 -37" fill="none" stroke="#ffffff" stroke-width="3.4" opacity="0.85"/>
    <path d="${glass}" fill="#0c1020" stroke="${INK}" stroke-width="4"/>
    <path d="M-21 -8C-17 -13 17 -13 21 -8L20 -3C10 -7 -12 -6 -20 1Z" fill="${visor}" opacity="0.9"/>
    <path d="M-15 -8L-9 -11L-13 6L-19 5Z" fill="#ffffff" opacity="0.8"/>
    <path d="M-14 20L-9 28M-5 21L-3 29M5 21L3 29M14 20L9 28" fill="none" stroke="${INK}" stroke-width="3.6"/>
  </g>`;
}
