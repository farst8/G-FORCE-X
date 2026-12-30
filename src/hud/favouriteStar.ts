import type { MenuSound } from '../audio/moments';
import { isFavourite, toggleFavourite } from '../game/favourites';
import type { CourseSpec } from '../game/courses';

/** Cómo se dice en la ayuda de abajo de las pantallas de pistas. */
export const STAR_HINT = '<kbd class="y">Y</kbd><kbd class="key">F</kbd> Favourite';

/** Pone una estrella encendida o apagada, y lo dice también a quien no la ve. */
export function lightStar(star: HTMLElement, on: boolean): void {
  star.classList.toggle('on', on);
  star.textContent = on ? '★' : '☆';
  star.ariaPressed = String(on);
}

export function makeStar(press: () => void): HTMLElement {
  const star = Object.assign(document.createElement('span'), { className: 'star', role: 'button', ariaLabel: 'Favourite' });
  // Lo que tiene debajo no se entera: la fila de una lista se elegiría.
  star.addEventListener('click', (event) => {
    event.stopPropagation();
    press();
  });
  return star;
}

/** La estrella que va detrás del nombre de la pista que se mira: dice si es de las favoritas y, al pulsarla, la marca o la quita. */
export class FavouriteStar {
  private readonly element = makeStar(() => this.toggle());
  private course: CourseSpec | null = null;

  /** @param title donde va el nombre; @param changed se ha marcado o se ha quitado */
  constructor(private readonly title: HTMLElement, private readonly sound: (sound: MenuSound) => void, private readonly changed: () => void = () => undefined) {}

  /** Pone el nombre de lo que se mira. @param course la pista, o nulo si no es una */
  show(name: string, course: CourseSpec | null): void {
    this.course = course;
    this.title.textContent = name;
    if (!course) return;
    lightStar(this.element, isFavourite(course.id));
    this.title.append(this.element);
  }

  toggle(): void {
    const { course, element } = this;
    if (!course) return;
    const on = toggleFavourite(course);
    lightStar(element, on);
    this.sound(on ? 'accept' : 'move');
    this.changed();
  }
}
