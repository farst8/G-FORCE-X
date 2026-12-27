/**
 * Acabado fino de una nave vista de cerca. Los diseños se escriben con pocas planchas, y así se ven de lejos; aquí se reconoce qué
 * planchas son vecinas, se redondean los cantos con un bisel de verdad y se da a cada esquina la normal que le toca: las planchas grandes
 * siguen planas, los cantos cogen el brillo y las vueltas suaves se leen como una curva, no como facetas.
 *
 * Nada se aparta de su sitio más que DEPTH, así que lo que va pintado o apoyado encima sigue encajando.
 */

/** Cuadriláteros sueltos, seis vértices cada uno (a, b, c, a, c, d), como los guarda MeshBuilder. */
export interface QuadSoup { readonly positions: ArrayLike<number>; readonly colors: ArrayLike<number> }

/** Recibe cada triángulo terminado: nueve coordenadas, nueve componentes de normal, de qué cuadrilátero sale su color y cuánto se aclara. */
export type Emit = (points: Float64Array, normals: Float64Array, quad: number, bright: number) => void;

/** Una plancha de cuatro esquinas ya reconocida: sus coordenadas, en el orden en que se ven desde fuera, y la normal de cada una. */
export interface Panel {
  readonly quad: number;
  readonly corners: Float64Array;
  readonly normals: Float64Array;
  /** Lo clara que es su pintura, de 0 a 1. */
  readonly light: number;
}

const DEGREE = Math.PI / 180;
/** Hasta este ángulo entre dos planchas, la luz pasa de una a otra sin canto. */
const SMOOTH = Math.cos(26 * DEGREE);
/** Más cerradas que esto, son las dos caras de una misma chapa: su filo se deja vivo. */
const KNIFE = Math.cos(152 * DEGREE);
/** Lo que se rebaja la esquina con el bisel, en unidades de casco, y su ancho máximo y mínimo sobre cada plancha. */
const DEPTH = 0.22;
const WIDEST = 1.3;
const NARROWEST = 0.1;
/** Parte de una plancha, y de una arista, que se puede comer un bisel. */
const SHARE = 0.27;
const ALONG = 0.36;
/** Desde este ancho el bisel lleva dos tramos, para que la silueta también se vea redonda. */
const ROUND = 0.42;
/** Los cantos vivos se aclaran un poco, como la pintura gastada. */
const WORN = 1.16;
const WORN_FROM = Math.cos(48 * DEGREE);

/** Qué se hace con una arista: nada, unir la luz de sus dos caras o biselarla. */
const Edge = { hard: 0, smooth: 1, bevel: 2 } as const;

/** Junta los vértices que coinciden: devuelve el número de cada uno y sus coordenadas. */
function weld(positions: ArrayLike<number>): { readonly ids: Int32Array; readonly at: Float64Array } {
  const total = positions.length / 3, ids = new Int32Array(total), at: number[] = [], seen = new Map<number, number>();
  const grid = (value: number): number => Math.round(value * 400) + 65536;
  for (let i = 0; i < total; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2], key = (grid(x) * 131072 + grid(y)) * 131072 + grid(z);
    let id = seen.get(key);
    if (id === undefined) {
      id = at.length / 3;
      seen.set(key, id);
      at.push(x, y, z);
    }
    ids[i] = id;
  }
  return { ids, at: Float64Array.from(at) };
}

/** 1 si la normal de una cara mira hacia fuera de su pieza y -1 si mira hacia dentro. Todas las caras de una pieza vienen ya giradas igual. */
function facesOut(faces: number, first: Int32Array, corner: readonly number[], owner: readonly number[], twin: Int32Array, at: Float64Array, normal: Float64Array, area: Float64Array): Int8Array {
  const out = new Int8Array(faces), middle = new Float64Array(faces * 3), pile: number[] = [], piece: number[] = [];
  for (let f = 0; f < faces; f++) {
    const n = first[f + 1] - first[f];
    for (let c = first[f]; c < first[f + 1]; c++) for (let k = 0; k < 3; k++) middle[f * 3 + k] += at[corner[c] * 3 + k] / n;
  }
  for (let f = 0; f < faces; f++) {
    if (out[f] !== 0) continue;
    piece.length = 0;
    out[f] = 1;
    pile.push(f);
    let x = 0, y = 0, z = 0, whole = 0;
    while (pile.length > 0) {
      const g = pile.pop() as number, i = g * 3;
      piece.push(g);
      x += middle[i] * area[g]; y += middle[i + 1] * area[g]; z += middle[i + 2] * area[g];
      whole += area[g];
      for (let c = first[g]; c < first[g + 1]; c++) {
        const h = twin[c] < 0 ? -1 : owner[twin[c]];
        if (h >= 0 && out[h] === 0) { out[h] = 1; pile.push(h); }
      }
    }
    if (whole === 0) continue;
    x /= whole; y /= whole; z /= whole;
    // Una pieza cerrada tiene las caras mirando hacia fuera de su propio centro; una lámina suelta, hacia fuera de la nave.
    let own = 0, spread = 0, ship = 0;
    for (const g of piece) {
      const i = g * 3, dx = middle[i] - x, dy = middle[i + 1] - y, dz = middle[i + 2] - z;
      own += (dx * normal[i] + dy * normal[i + 1] + dz * normal[i + 2]) * area[g];
      spread += Math.sqrt(dx * dx + dy * dy + dz * dz) * area[g];
      ship += (middle[i] * normal[i] + (middle[i + 1] - 3) * normal[i + 1] + middle[i + 2] * normal[i + 2] * 0.12) * area[g];
    }
    if ((Math.abs(own) > spread * 0.06 ? own : ship) < 0) for (const g of piece) out[g] = -1;
  }
  return out;
}

/** Devuelve las planchas, para poder montar piezas encima (dress.ts). */
export function refine(soup: QuadSoup, emit: Emit): Panel[] {
  const { positions } = soup, { ids, at } = weld(positions), quads = positions.length / 18;

  // Caras de tres o cuatro esquinas. Una esquina es también la arista que sale de ella hacia la siguiente.
  const first = new Int32Array(quads + 1), corner: number[] = [], owner: number[] = [], source: number[] = [];
  let faces = 0;
  for (let q = 0; q < quads; q++) {
    const four = [ids[q * 6], ids[q * 6 + 1], ids[q * 6 + 2], ids[q * 6 + 5]], ring = four.filter((id, i) => id !== four[(i + 3) % 4]);
    if (new Set(ring).size < 3 || ring.length < 3) continue;
    for (const id of ring) { corner.push(id); owner.push(faces); }
    source.push(q);
    first[++faces] = corner.length;
  }
  const corners = corner.length;
  const after = (c: number): number => (c + 1 === first[owner[c] + 1] ? first[owner[c]] : c + 1);
  const before = (c: number): number => (c === first[owner[c]] ? first[owner[c] + 1] - 1 : c - 1);

  // Vecinas: las dos caras que comparten una arista. Con más de dos, la arista se deja como está.
  const twin = new Int32Array(corners).fill(-1), edges = new Map<number, number>(), count = new Int32Array(corners);
  const span = at.length / 3 + 1;
  for (let c = 0; c < corners; c++) {
    const a = corner[c], b = corner[after(c)], key = Math.min(a, b) * span + Math.max(a, b), other = edges.get(key);
    if (other === undefined) edges.set(key, c);
    else if (++count[other] === 1) { twin[c] = other; twin[other] = c; }
    else if (twin[other] >= 0) { twin[twin[other]] = -1; twin[other] = -1; }
  }

  // Todas las caras de una pieza, orientadas igual: las que van al revés se dan la vuelta.
  const seen = new Uint8Array(faces), stack: number[] = [];
  const reverse = (f: number): void => {
    // Al invertir la cara cada arista cambia de esquina: las parejas se mudan con ella.
    const from = first[f], n = first[f + 1] - from, ring = Array.from({ length: n }, (_, i) => corner[from + i]), pairs = Array.from({ length: n }, (_, i) => twin[from + i]);
    for (let i = 0; i < n; i++) corner[from + i] = ring[(n - i) % n];
    for (let i = 0; i < n; i++) {
      const pair = pairs[(n - 1 - i + n) % n];
      twin[from + i] = pair;
      if (pair >= 0) twin[pair] = from + i;
    }
  };
  for (let f = 0; f < faces; f++) {
    if (seen[f]) continue;
    seen[f] = 1;
    stack.push(f);
    while (stack.length > 0) {
      const g = stack.pop() as number;
      for (let c = first[g]; c < first[g + 1]; c++) {
        const t = twin[c];
        if (t < 0) continue;
        const h = owner[t], agree = corner[t] !== corner[c];
        if (!seen[h]) {
          if (!agree) reverse(h);
          seen[h] = 1;
          stack.push(h);
        } else if (!agree) twin[c] = twin[t] = -1;
      }
    }
  }

  // Normal y superficie de cada cara.
  const normal = new Float64Array(faces * 3), area = new Float64Array(faces);
  for (let f = 0; f < faces; f++) {
    let x = 0, y = 0, z = 0;
    for (let c = first[f]; c < first[f + 1]; c++) {
      const a = corner[c] * 3, b = corner[after(c)] * 3;
      x += (at[a + 1] - at[b + 1]) * (at[a + 2] + at[b + 2]);
      y += (at[a + 2] - at[b + 2]) * (at[a] + at[b]);
      z += (at[a] - at[b]) * (at[a + 1] + at[b + 1]);
    }
    const size = Math.sqrt(x * x + y * y + z * z);
    area[f] = size / 2;
    if (size > 0) { normal[f * 3] = x / size; normal[f * 3 + 1] = y / size; normal[f * 3 + 2] = z / size; }
  }

  // Hacia dónde queda el exterior de cada pieza: solo se biselan los cantos que sobresalen. En un rincón, el bisel taparía lo que haya pintado al lado.
  const outward = facesOut(faces, first, corner, owner, twin, at, normal, area);

  const long = new Float64Array(corners);
  for (let c = 0; c < corners; c++) {
    const a = corner[c] * 3, b = corner[after(c)] * 3, dx = at[b] - at[a], dy = at[b + 1] - at[a + 1], dz = at[b + 2] - at[a + 2];
    long[c] = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  /** Lo que mide la cara de esa arista hacia dentro. */
  const depthOf = (c: number): number => (2 * area[owner[c]]) / long[c] / (first[owner[c] + 1] - first[owner[c]] === 4 ? 1.6 : 1);

  // Qué se hace en cada arista, y el ancho del bisel sobre cada plancha.
  const kind = new Uint8Array(corners), width = new Float64Array(corners), worn = new Uint8Array(corners);
  for (let c = 0; c < corners; c++) {
    const t = twin[c];
    if (t < c) continue;
    const f = owner[c] * 3, g = owner[t] * 3, cos = normal[f] * normal[g] + normal[f + 1] * normal[g + 1] + normal[f + 2] * normal[g + 2];
    if (cos > SMOOTH) { kind[c] = kind[t] = Edge.smooth; continue; }
    if (cos < KNIFE) continue;
    const v = corner[c] * 3, far = corner[before(before(t))] * 3;
    if (((at[far] - at[v]) * normal[f] + (at[far + 1] - at[v + 1]) * normal[f + 1] + (at[far + 2] - at[v + 2]) * normal[f + 2]) * outward[owner[c]] > 0) continue;
    // El bisel, tan ancho como haga falta para rebajar siempre lo mismo: ancho en las vueltas abiertas y fino en los cantos vivos.
    const w = Math.min(DEPTH / Math.sqrt((1 - cos) / 2), WIDEST, SHARE * depthOf(c), SHARE * depthOf(t));
    if (w < NARROWEST) continue;
    kind[c] = kind[t] = Edge.bevel;
    width[c] = width[t] = w;
    worn[c] = worn[t] = cos < WORN_FROM ? 1 : 0;
  }

  // Sectores: las esquinas de un mismo vértice unidas por aristas suaves. Se mueven juntas y comparten normal.
  const sector = Int32Array.from({ length: corners }, (_, c) => c);
  const root = (c: number): number => { while (sector[c] !== c) c = sector[c] = sector[sector[c]]; return c; };
  for (let c = 0; c < corners; c++) {
    const t = twin[c];
    if (t < c || kind[c] !== Edge.smooth) continue;
    sector[root(c)] = root(after(t));
    sector[root(after(c))] = root(t);
  }
  const shade = new Float64Array(corners * 3), move = new Float64Array(corners * 3), pushes = new Int32Array(corners), lean = new Float64Array(corners * 3);
  for (let c = 0; c < corners; c++) {
    const r = root(c) * 3, f = owner[c], p = before(c), v = corner[c] * 3, n = corner[after(c)] * 3, u = corner[p] * 3;
    for (let k = 0; k < 3; k++) shade[r + k] += normal[f * 3 + k] * area[f];
    // Un canto que se acaba en este vértice no lo aparta: el bisel muere en punta.
    const wide = (e: number, mate: number): number => (kind[e] === Edge.bevel && root(mate) * 3 !== r ? width[e] : 0);
    const wp = kind[p] === Edge.bevel ? wide(p, twin[p]) : 0, wn = kind[c] === Edge.bevel ? wide(c, after(twin[c])) : 0;
    if (wp === 0 && wn === 0) continue;
    const ox = (at[n] - at[v]) / long[c], oy = (at[n + 1] - at[v + 1]) / long[c], oz = (at[n + 2] - at[v + 2]) / long[c];
    const ix = (at[u] - at[v]) / long[p], iy = (at[u + 1] - at[v + 1]) / long[p], iz = (at[u + 2] - at[v + 2]) / long[p];
    const cos = ox * ix + oy * iy + oz * iz, sin = Math.max(0.35, Math.sqrt(Math.max(0, 1 - cos * cos)));
    const a = Math.min(wp / sin, ALONG * long[c]), b = Math.min(wn / sin, ALONG * long[p]);
    const mx = ox * a + ix * b, my = oy * a + iy * b, mz = oz * a + iz * b;
    if (pushes[r / 3]++ === 0) { lean[r] = mx; lean[r + 1] = my; lean[r + 2] = mz; }
    move[r] += mx; move[r + 1] += my; move[r + 2] += mz;
  }
  /** Sitio y normal de cada sector, ya apartado de sus cantos. */
  const spot = new Float64Array(corners * 3);
  for (let r = 0; r < corners; r++) {
    if (sector[r] !== r) continue;
    const i = r * 3, v = corner[r] * 3, size = Math.sqrt(shade[i] ** 2 + shade[i + 1] ** 2 + shade[i + 2] ** 2) || 1;
    for (let k = 0; k < 3; k++) shade[i + k] /= size;
    let share = 1;
    if (pushes[r] > 1) {
      // Dos empujones en la misma dirección son el mismo, contado dos veces; de través, se suman.
      const rx = move[i] - lean[i], ry = move[i + 1] - lean[i + 1], rz = move[i + 2] - lean[i + 2];
      const one = Math.sqrt(lean[i] ** 2 + lean[i + 1] ** 2 + lean[i + 2] ** 2), two = Math.sqrt(rx * rx + ry * ry + rz * rz);
      share = 1 / (1 + Math.max(0, (rx * lean[i] + ry * lean[i + 1] + rz * lean[i + 2]) / Math.max(1e-9, one * two)));
    }
    for (let k = 0; k < 3; k++) spot[i + k] = at[v + k] + move[i + k] * share;
  }
  // Al apartarse, un sector de varias caras puede asomar por encima de alguna: se baja hasta quedar bajo todas, o taparía lo pintado en ellas.
  const rise = new Float64Array(corners);
  for (let c = 0; c < corners; c++) {
    const r = root(c);
    if (pushes[r] === 0) continue;
    const i = r * 3, v = corner[c] * 3, f = owner[c] * 3;
    rise[r] = Math.max(rise[r], ((spot[i] - at[v]) * normal[f] + (spot[i + 1] - at[v + 1]) * normal[f + 1] + (spot[i + 2] - at[v + 2]) * normal[f + 2]) * outward[owner[c]]);
  }
  for (let r = 0; r < corners; r++) if (rise[r] > 0) for (let k = 0; k < 3; k++) spot[r * 3 + k] -= shade[r * 3 + k] * outward[owner[r]] * rise[r];

  const points = new Float64Array(9), normals = new Float64Array(9);
  /** Vértices de trabajo: tres coordenadas y tres de normal. */
  type Node = readonly [x: number, y: number, z: number, nx: number, ny: number, nz: number];
  const nodeOf = (c: number): Node => { const i = root(c) * 3; return [spot[i], spot[i + 1], spot[i + 2], shade[i], shade[i + 1], shade[i + 2]]; };
  const triangle = (a: Node, b: Node, c: Node, quad: number, bright: number): void => {
    for (let k = 0; k < 3; k++) {
      points[k] = a[k]; points[k + 3] = b[k]; points[k + 6] = c[k];
      normals[k] = a[k + 3]; normals[k + 3] = b[k + 3]; normals[k + 6] = c[k + 3];
    }
    emit(points, normals, quad, bright);
  };
  /** Mitad de un canto redondeado entre dos puntos, tirando hacia la esquina viva que había. */
  const middle = (a: Node, b: Node, id: number): Node => {
    const i = id * 3, x = a[3] + b[3], y = a[4] + b[4], z = a[5] + b[5], size = Math.sqrt(x * x + y * y + z * z) || 1;
    return [(a[0] + b[0]) / 4 + at[i] / 2, (a[1] + b[1]) / 4 + at[i + 1] / 2, (a[2] + b[2]) / 4 + at[i + 2] / 2, x / size, y / size, z / size];
  };
  const sameColor = (p: number, q: number): boolean => {
    const { colors } = soup;
    return colors[p * 24] === colors[q * 24] && colors[p * 24 + 1] === colors[q * 24 + 1] && colors[p * 24 + 2] === colors[q * 24 + 2];
  };
  const split = (c: number): boolean => width[c] > ROUND || !sameColor(source[owner[c]], source[owner[twin[c]]]);

  for (let f = 0; f < faces; f++) {
    const from = first[f], a = nodeOf(from), b = nodeOf(from + 1), c = nodeOf(from + 2);
    triangle(a, b, c, source[f], 1);
    if (first[f + 1] - from === 4) triangle(a, c, nodeOf(from + 3), source[f], 1);
  }
  for (let c = 0; c < corners; c++) {
    const t = twin[c];
    if (t < c || kind[c] !== Edge.bevel) continue;
    const [p, q] = [source[owner[c]], source[owner[t]]], bright = worn[c] ? WORN : 1;
    const near = nodeOf(after(c)), far = nodeOf(c), other = nodeOf(after(t)), last = nodeOf(t);
    if (split(c)) {
      const m = middle(far, other, corner[c]), n = middle(near, last, corner[after(c)]);
      triangle(near, far, m, p, bright); triangle(near, m, n, p, bright);
      triangle(n, m, other, q, bright); triangle(n, other, last, q, bright);
    } else { triangle(near, far, other, p, bright); triangle(near, other, last, p, bright); }
  }

  const panels: Panel[] = [];
  for (let f = 0; f < faces; f++) {
    if (first[f + 1] - first[f] !== 4) continue;
    const corners4 = new Float64Array(12), slopes = new Float64Array(12), out = outward[f], tone = source[f] * 24;
    for (let i = 0; i < 4; i++) {
      const c = first[f] + (out < 0 ? (4 - i) % 4 : i), r = root(c) * 3;
      for (let k = 0; k < 3; k++) { corners4[i * 3 + k] = at[corner[c] * 3 + k]; slopes[i * 3 + k] = shade[r + k] * out; }
    }
    panels.push({ quad: source[f], corners: corners4, normals: slopes, light: soup.colors[tone] * 0.3 + soup.colors[tone + 1] * 0.59 + soup.colors[tone + 2] * 0.11 });
  }

  // Esquinas donde se juntan tres biseles o más: se cierran con un remate.
  const done = new Uint8Array(corners);
  for (let c = 0; c < corners; c++) {
    if (done[c]) continue;
    // Hacia atrás hasta un borde, o hasta dar la vuelta entera.
    let start = c;
    for (let guard = 0; guard < 64; guard++) {
      if (twin[start] < 0) break;
      const back = after(twin[start]);
      if (back === c) break;
      start = back;
    }
    const ring: Node[] = [nodeOf(start)];
    let spots = 1, sharp = false, now = start, closed = false;
    for (let guard = 0; guard < 64; guard++) {
      done[now] = 1;
      const across = before(now), t = twin[across];
      if (t < 0) break;
      if (!closed && kind[across] === Edge.bevel && root(t) !== root(now)) {
        const next = nodeOf(t);
        if (split(across)) ring.push(middle(ring[ring.length - 1], next, corner[c]));
        sharp ||= worn[across] === 1;
        // De vuelta en el primero; lo que falta es solo por dar por hechas sus demás esquinas.
        closed = root(t) === root(start);
        if (!closed) { ring.push(next); spots++; }
      }
      if (t === start) break;
      now = t;
    }
    if (spots < 3) continue;
    const quad = source[owner[start]], bright = sharp ? WORN : 1;
    if (ring.length === 3) triangle(ring[0], ring[1], ring[2], quad, bright);
    else {
      const sum = [0, 0, 0, 0, 0, 0];
      for (const node of ring) for (let k = 0; k < 6; k++) sum[k] += node[k];
      const size = Math.sqrt(sum[3] ** 2 + sum[4] ** 2 + sum[5] ** 2) || 1, i = corner[c] * 3, n = ring.length;
      const center: Node = [sum[0] / n * 0.75 + at[i] * 0.25, sum[1] / n * 0.75 + at[i + 1] * 0.25, sum[2] / n * 0.75 + at[i + 2] * 0.25, sum[3] / size, sum[4] / size, sum[5] / size];
      ring.forEach((node, k) => triangle(center, node, ring[(k + 1) % n], quad, bright));
    }
  }
  return panels;
}
