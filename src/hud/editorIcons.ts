import type { ItemKind, PieceKind } from '../editor/sketch';

/** Dibujos de lo que se puede poner en la pista, de 32 × 20 y con el color de cada cosa (INKS, en planView.ts). */
const ROAD = 'M2 16H30';
const PATHS: Readonly<Record<PieceKind | ItemKind, string>> = {
  jump: 'M2 17H9L19 9V17H30 M21 5C25 4 28 7 29 11 M29 11L30 7 M29 11L25.5 9',
  gap: 'M2 17H6L13 10V18 M25 14V18 M25 14H30 M15 7C18 5 21 7 23 11 M23 11L24 7 M23 11L19.5 10',
  loop: 'M2 17H14C24 17 23 3 16 3S8 17 18 17H30',
  twist: 'M2 5C13 5 19 15 30 15 M2 15C13 15 19 5 30 5 M5 5.3V14.7 M9.5 7V13 M22.5 7V13 M27 5.3V14.7',
  tube: 'M7 4H25 M7 16H25 M7 4C3.5 4 3.5 16 7 16S10.5 4 7 4 M25 4C28.5 4 28.5 16 25 16',
  cylinder: 'M8 4H25 M8 16H25 M8 4C5 4 5 16 8 16S11 4 8 4 M25 4C28 4 28 16 25 16 M12 8H24 M12 12H24',
  'half pipe': 'M5 4C5 20 27 20 27 4 M5 4H2 M27 4H30',
  tunnel: 'M4 17V11C4 1 28 1 28 11V17 M10 17V12C10 6 22 6 22 12V17 M2 17H30',
  open: 'M10 3L4 17 M22 3L28 17 M16 4V7 M16 10V13 M16 15V17',
  boost: 'M6 4L13 10L6 16 M13 4L20 10L13 16 M20 4L27 10L20 16',
  leap: `${ROAD} M7 16V11 M12 16V9 M17 16V7 M22 16V5`,
  energy: 'M18 2L10 11H16L13 18L22 8H16Z',
  ice: 'M16 2V18 M8 6L24 14 M24 6L8 14',
  mud: 'M4 14C4 9 9 11 11 7S19 4 21 8S29 9 28 14S6 19 4 14Z',
};

export const iconOf = (kind: PieceKind | ItemKind, ink: string): string => `<svg viewBox="0 0 32 20" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[kind]}"/></svg>`;
