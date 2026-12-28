/** Solo se atiende al juego: su página, una copia abierta desde el disco (su origen es «null») y el propio equipo de quien lo desarrolla. */
export function isWelcome(origin, pages) {
  if (origin === null || origin === 'null') return true;
  return pages.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
