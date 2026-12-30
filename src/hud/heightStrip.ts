import type { LeanGrip, Workbench } from '../editor/workbench';
import { fitCanvas } from './courseArt';
import type { Tool } from './planView';
import { FINGER_REACH, HELD, LEANING, WRONG, drawHandle } from './planView';
import { TYPEFACE } from './typeface';

/** Lo que se ve en la tira de abajo: las alturas de la vuelta o, con esas herramientas, sus anchuras o lo que se inclina la calzada en cada sitio. */
export type Reading = 'heights' | 'widths' | 'tilt';

const DEGREE = Math.PI / 180;
const PAD = { left: 62, right: 18, top: 22, bottom: 20 } as const;
/** Diferencia de alturas, de anchuras y de inclinaciones que ocupa la tira entera, como poco. */
const LEAST = { heights: 1200, widths: 400, tilt: 40 * DEGREE } as const;
const REACH = 16;
/** Lo que tiene que inclinarse la calzada, en radianes, para que se señale en las alturas, y con lo que se señala del todo. */
const SHADED = [4 * DEGREE, 35 * DEGREE] as const;
/** Por debajo de las alturas, la cinta que dice dónde va inclinada. */
const RIBBON = { gap: 5, tall: 7 } as const;
const TITLES: Readonly<Record<Reading, string>> = { heights: 'Height along the lap', widths: 'Width along the lap', tilt: 'Banking along the lap' };
type Pixel = readonly [x: number, y: number];

/** Perfil de la vuelta desplegada, de la salida a la meta. Sus puntos se arrastran: a los lados, por la pista; arriba y abajo, su valor. */
export class HeightStrip {
  readonly canvas = document.createElement('canvas');
  /** Valores que quedan abajo y arriba. */
  private low = 0;
  private high = 1;

  constructor() { this.canvas.className = 'strip'; }

  readingOf(tool: Tool): Reading { return tool === 'widths' ? 'widths' : tool === 'corners' ? 'tilt' : 'heights'; }

  private across(d: number, total: number): number { return PAD.left + (d / total) * (this.canvas.clientWidth - PAD.left - PAD.right); }
  private up(value: number): number { const tall = this.canvas.clientHeight - PAD.top - PAD.bottom; return PAD.top + tall * (1 - (value - this.low) / (this.high - this.low)); }

  /** A qué distancia de la salida, y a qué valor, corresponde un punto de la página. */
  read({ compiled: { route: { total } } }: Workbench, [px, py]: Pixel): { readonly d: number; readonly value: number } {
    const wide = this.canvas.clientWidth - PAD.left - PAD.right, tall = this.canvas.clientHeight - PAD.top - PAD.bottom;
    return { d: Math.max(0, Math.min(0.9999, (px - PAD.left) / wide)) * total, value: this.low + (1 - (py - PAD.top) / tall) * (this.high - this.low) };
  }
  private valueOf(bench: Workbench, tool: Tool, index: number): number { return tool === 'heights' ? bench.sketch.heights[index].y : tool === 'widths' ? bench.sketch.widths[index].half : bench.nearest(bench.placeOf('corners', index)).tilt; }

  /** El tirador del peralte de la curva cogida que hay en un punto de la página. */
  leanAt(bench: Workbench, tool: Tool, [px, py]: Pixel, finger = false): LeanGrip | null {
    if (tool !== 'corners' || bench.index < 0) return null;
    let best: LeanGrip | null = null, least = finger ? FINGER_REACH : REACH;
    for (const grip of bench.leanGrips(bench.index)) {
      const away = Math.hypot(this.across(grip.d, bench.compiled.route.total) - px, this.up(bench.nearest(grip.d).tilt) - py);
      if (away < least) { best = grip; least = away; }
    }
    return best;
  }

  gripAt(bench: Workbench, tool: Tool, [px, py]: Pixel, finger = false): number {
    if (tool !== 'heights' && tool !== 'widths' && tool !== 'corners') return -1;
    let best = -1, least = finger ? FINGER_REACH : REACH;
    bench.list(tool).forEach((_, i) => {
      const away = Math.hypot(this.across(bench.placeOf(tool, i), bench.compiled.route.total) - px, this.up(this.valueOf(bench, tool, i)) - py);
      if (away < least) { best = i; least = away; }
    });
    return best;
  }

  /** @param steady se está arrastrando un punto: la escala no se toca, o se iría de debajo del ratón */
  draw(bench: Workbench, tool: Tool, neon: string, steady: boolean): void {
    fitCanvas(this.canvas);
    const c = this.canvas.getContext('2d'), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!c || w === 0) return;
    const reading = this.readingOf(tool), { marks, compiled: { route: { total } } } = bench, values = marks.map(({ d, pos, tilt }) => (reading === 'widths' ? bench.compiled.halfAt(d) : reading === 'tilt' ? tilt : pos.y));
    if (reading === 'tilt') {
      // Lo llano queda en medio. Lo que se retuerce no cuenta para la escala: la calzada se pone de canto, y el resto no se vería.
      if (!steady) this.high = Math.max(LEAST.tilt / 2, ...values.filter((_, i) => !bench.track.isTwisted(marks[i].s)).map((tilt) => Math.abs(tilt) * 1.15));
      this.low = -this.high;
      values.forEach((tilt, i) => { values[i] = Math.max(this.low, Math.min(this.high, tilt)); });
    } else if (!steady) {
      const least = Math.min(...values), most = Math.max(...values), room = Math.max(0, LEAST[reading] - (most - least)) / 2 + (most - least) * 0.08;
      this.low = Math.max(0, least - room);
      this.high = Math.max(most + room, this.low + LEAST[reading]);
    }
    const ratio = this.canvas.width / w, floor = h - PAD.bottom;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    c.font = `600 12px ${TYPEFACE}`;
    c.textBaseline = 'middle';
    const said = (value: number): string => (reading === 'tilt' ? (Math.abs(value) < DEGREE ? 'Level' : `${Math.round(Math.abs(value) / DEGREE)}° ${value > 0 ? 'left' : 'right'}`) : `${Math.round((value * (reading === 'widths' ? 2 : 1)) / 10)} m`), base = reading === 'tilt' ? this.up(0) : floor;
    // Tres rayas con su valor.
    for (const t of [0, 0.5, 1]) {
      const value = this.low + (this.high - this.low) * t, y = this.up(value);
      c.beginPath();
      c.moveTo(PAD.left, y);
      c.lineTo(w - PAD.right, y);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(160, 190, 255, 0.16)';
      c.stroke();
      c.textAlign = 'right';
      c.fillStyle = '#aab3ce';
      c.fillText(said(value), PAD.left - 8, y);
    }
    // En una calzada inclinada, una cuesta también es una curva: conviene saber dónde está.
    if (reading === 'heights') marks.forEach(({ d, tilt }, i) => {
      const strength = Math.min(1, (Math.abs(tilt) - SHADED[0]) / (SHADED[1] - SHADED[0])), x = Math.round(this.across(d, total));
      if (strength <= 0) return;
      c.globalAlpha = 0.3 + 0.7 * strength;
      c.fillStyle = LEANING;
      c.fillRect(x, floor + RIBBON.gap, Math.round(this.across(marks[i + 1]?.d ?? total, total)) - x, RIBBON.tall);
      c.globalAlpha = 1;
    });
    c.beginPath();
    c.moveTo(PAD.left, base);
    values.forEach((value, i) => c.lineTo(this.across(marks[i].d, total), this.up(value)));
    c.lineTo(w - PAD.right, this.up(values[0]));
    c.lineTo(w - PAD.right, base);
    c.closePath();
    c.globalAlpha = 0.2;
    c.fillStyle = neon;
    c.fill();
    c.globalAlpha = 1;
    c.beginPath();
    values.forEach((value, i) => c[i === 0 ? 'moveTo' : 'lineTo'](this.across(marks[i].d, total), this.up(value)));
    c.lineTo(w - PAD.right, this.up(values[0]));
    c.lineWidth = 2.2;
    c.strokeStyle = neon;
    c.stroke();
    // Donde falta la pista, la tira se corta.
    for (const { start, length } of bench.track.zones.gaps) {
      const from = this.across(bench.markAt(start).d, total), to = Math.max(from + 3, this.across(bench.markAt(bench.track.wrap(start + length)).d, total));
      c.clearRect(from, PAD.top - 6, to - from, floor - PAD.top + 7);
      c.fillStyle = 'rgba(255, 158, 158, 0.16)';
      c.fillRect(from, PAD.top - 6, to - from, floor - PAD.top + 6);
    }
    for (const { s } of bench.warnings) {
      const x = this.across(bench.markAt(s).d, total);
      c.fillStyle = WRONG;
      c.fillRect(x - 2, PAD.top - 6, 4, floor - PAD.top + 6);
    }
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = '#dfe4f2';
    c.fillText(TITLES[reading], PAD.left, 4);
    if (reading === 'heights' && marks.some(({ tilt }) => Math.abs(tilt) > SHADED[0])) {
      const x = PAD.left + c.measureText(TITLES.heights).width + 18;
      c.fillStyle = LEANING;
      c.fillRect(x, 5, 10, 10);
      c.fillText('the road leans here', x + 15, 4);
    }
    if (tool !== 'course' && bench.index >= 0) {
      const x = this.across(bench.place, total);
      c.beginPath();
      c.moveTo(x, PAD.top - 4);
      c.lineTo(x, floor);
      c.lineWidth = 1.5;
      c.strokeStyle = HELD;
      c.stroke();
    }
    if (tool !== 'heights' && tool !== 'widths' && tool !== 'corners') return;
    bench.list(tool).forEach((_, i) => {
      const lit = i === bench.index;
      c.beginPath();
      c.arc(this.across(bench.placeOf(tool, i), total), this.up(this.valueOf(bench, tool, i)), lit ? 8 : 5.5, 0, Math.PI * 2);
      c.fillStyle = lit ? HELD : '#dfe8ff';
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#04050f';
      c.stroke();
    });
    if (tool === 'corners' && bench.index >= 0) for (const { d, part } of bench.leanGrips(bench.index)) drawHandle(c, this.across(d, total), this.up(bench.nearest(d).tilt), part);
  }
}
