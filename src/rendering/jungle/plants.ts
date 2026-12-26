import * as THREE from 'three';
import { isHandheld } from '../../input/touch';
import { valueNoise } from '../../math/noise';
import { seededRandom } from '../../math/random';
import { clamp } from '../../math/vec3';
import type { Living } from '../cityLife';
import { packGeometry } from '../packGeometry';
import { PALETTE } from '../palette';
import type { Plant } from './flora';
import { growPlant, sizeBetween } from './flora';
import type { Headroom } from './headroom';
import type { JungleLand, Species } from './land';
import { leafTexture } from './leafTexture';
import type { Strip } from './sowing';
import { Seeds, Sowing } from './sowing';
import type { Passage, Terrain } from './terrain';

/** Parcelas en que se reparte la selva, y las de lejos, que van de cuatro en cuatro. */
const PLOT = 2600;
const MASS = PLOT * 2;
/**
 * Entre estas distancias, cada planta pasa de tener todo el detalle a ser solo su bulto. No salta de una cosa a la otra: las dos se
 * dibujan a la vez, punto sí y punto no, y una va ganando a la otra.
 */
const BLEND = { from: 5600, to: 8800 } as const;
/** En un teléfono, antes: la pantalla es pequeña y no se distingue. */
const BLEND_HANDHELD = 0.6;
/** Más lejos no se dibujan: la bruma los ha tapado. */
const HIDDEN = 17500;
/** Lo más inclinado en lo que agarra cada cosa, y lo que hay que alejarse del agua. */
const STEEP: Record<Species, number> = { giant: 1.1, broad: 1.7, dome: 3.4, bush: 2.4, palm: 1.4, fern: 1.9, mushroom: 1.6, boulder: 1.6 };
const SHORE = 24;
/** Lo que se adelanta un trozo a entrar en la vista, y lo que tarda en irse: así la lista no se rehace en cada fotograma. */
const EARLY = 60;
const LATE = 420;
/** Partes en que se reparte la pantalla, como mucho. */
const VIEWS = 2;
/** Lo que el viento saca una rama de su sitio. */
const SWAY = 20;
/** Encogido por debajo de esto, mejor no plantarlo. */
const LEAST = 0.55;
/** Hasta dónde llega la luz de los bordes de la pista. */
const SPILL_REACH = 760;

interface Rooted { readonly species: Species; readonly x: number; readonly y: number; readonly z: number; readonly turn: number; readonly size: number; readonly tint: THREE.Color; readonly spill: THREE.Color }
/** Las plantas de una especie que hay en una parcela, y lo que las envuelve con lo que las mece el viento. */
interface Patch extends Strip { readonly id: number; readonly hull: THREE.Sphere }
/** Una parcela, con un trozo de la lista de cada especie. */
interface Plot { readonly center: THREE.Vector3; readonly radius: number; readonly patches: readonly (Patch | null)[]; away: number }
/** Lo mismo de lejos, en una malla. */
interface Mass { readonly center: THREE.Vector3; readonly radius: number; readonly mesh: THREE.Mesh }
/** Lo que ve una cámara: de cada trozo, nada, sus plantas enteras porque están cerca, o deshaciéndose. */
enum Stage { unseen, whole, leaving }
interface Eye { readonly stages: Uint8Array; readonly sowings: ReadonlyArray<readonly [Sowing, Sowing]> }

/** Lo que comparten los materiales que mueve el viento. */
export const windOf = (): { value: number } => ({ value: 0 });

/** Lo que mide el dibujo de las hojas sobre una copa, y lo que oscurece de media: de lejos ya no se dibuja, pero el tono es el mismo. */
const LEAF_TILE = 150;
const LEAF_MEAN = 0.92;

/**
 * Añade a un material el paso de un detalle a otro. Los dos comparten el mismo dibujo de puntos, uno al revés que el otro: entre ambos
 * tapan siempre todo, sin huecos y sin repetir.
 * @param away dónde está el vértice, en el mundo; @param arriving si es el que aparece al alejarse
 */
function dissolve(shader: { vertexShader: string; fragmentShader: string }, away: string, arriving: boolean, scale: number): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vAway;')
    .replace('#include <fog_vertex>', `#include <fog_vertex>\n  vAway = distance( ( ${away} ).xyz, cameraPosition );`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vAway;')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float gone = smoothstep( ${(BLEND.from * scale).toFixed(1)}, ${(BLEND.to * scale).toFixed(1)}, vAway ), speck = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( speck ${arriving ? '>=' : '<'} gone ) discard;`);
}

/**
 * Hojas al viento, con luz propia donde la tienen y la que les llega de los bordes de la pista.
 * @param leaving si se va deshaciendo al alejarse, a qué escala de BLEND
 */
function leafMaterial(time: { value: number }, leaves: { value: THREE.Texture }, leaving: number | null): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.uniforms.leaves = leaves;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time;\nattribute vec3 spill;\nvarying vec3 vSpill;\nvarying vec4 vLeaf;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vSpill = spill;
  vLeaf = vec4( position, uv.y );
  float gust = time * 1.7 + instanceMatrix[ 3 ].x * 0.0021 + instanceMatrix[ 3 ].z * 0.0017;
  transformed.x += uv.x * ( 13.0 * sin( gust ) + 5.0 * sin( gust * 2.7 + position.z * 0.02 ) );
  transformed.z += uv.x * ( 8.0 * cos( gust * 0.8 ) + 4.0 * sin( gust * 2.3 + position.x * 0.02 ) );
  transformed.y += uv.x * 4.0 * sin( gust * 1.9 + position.x * 0.03 );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D leaves;\nvarying vec3 vSpill;\nvarying vec4 vLeaf;')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb * vColor.a;
  // El dibujo de las hojas se proyecta por el eje al que más mira cada cara.
  vec3 side = abs( cross( dFdx( vLeaf.xyz ), dFdy( vLeaf.xyz ) ) );
  vec2 leafAt = side.y > max( side.x, side.z ) ? vLeaf.xz : side.x > side.z ? vLeaf.zy : vLeaf.xy;
  diffuseColor.rgb *= mix( 1.0, 0.18 + 1.75 * texture2D( leaves, leafAt / ${LEAF_TILE.toFixed(1)} ).r, step( 0.5, vLeaf.w ) );`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * ( 1.0 - vColor.a ) + ( vColor.rgb * 0.8 + 0.03 ) * vSpill * vColor.a;');
    if (leaving !== null) dissolve(shader, 'modelMatrix * instanceMatrix * vec4( transformed, 1.0 )', false, leaving);
  };
  // Cada variante es otro programa: sin esto three.js las tomaría por la misma.
  material.customProgramCacheKey = () => `hojas${leaving ?? ''}`;
  return material;
}

/** El mismo aspecto sin viento, para las parcelas lejanas ya fundidas en una malla. @param arriving si va apareciendo al alejarse, a qué escala de BLEND */
function farMaterial(arriving: number | null): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * vColor.a;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * ( 1.0 - vColor.a );');
    if (arriving !== null) dissolve(shader, 'modelMatrix * vec4( transformed, 1.0 )', true, arriving);
  };
  material.customProgramCacheKey = () => `bulto${arriving ?? ''}`;
  return material;
}

/** Elige dónde crece cada cosa. */
function plant(terrain: Terrain, headroom: Headroom, land: JungleLand, plants: ReadonlyMap<Species, Plant>, level: number): Rooted[] {
  const random = seededRandom(land.seed + 900), out: Rooted[] = [], groves = valueNoise(land.seed + 7), { passages } = terrain;
  const light = new THREE.Color(land.foliage.light), other = new THREE.Color(land.foliage.other), sides = [new THREE.Color(PALETTE.edgeLeft), new THREE.Color(PALETTE.edgeRight)];
  /** Lo que ocupan los troncos grandes, para no meter uno dentro de otro. */
  const taken = new Map<string, Array<readonly [number, number, number]>>(), key = (x: number, z: number): string => `${Math.floor(x / 700)},${Math.floor(z / 700)}`;
  const crowded = (x: number, z: number, r: number): boolean => {
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) if (taken.get(key(x + i * 700, z + k * 700))?.some(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 < (tr + r) ** 2)) return true;
    return false;
  };
  for (const { species, spacing, fill, near, far, scale } of land.flora) {
    const { tall, crown } = plants.get(species)!;
    const x0 = Math.min(...passages.map((p) => p.x)) - far, x1 = Math.max(...passages.map((p) => p.x)) + far, z0 = Math.min(...passages.map((p) => p.z)) - far, z1 = Math.max(...passages.map((p) => p.z)) + far;
    for (let gx = x0; gx < x1; gx += spacing) for (let gz = z0; gz < z1; gz += spacing) {
      const x = gx + random() * spacing, z = gz + random() * spacing, turn = random() * Math.PI * 2, wish = sizeBetween(scale, random), mix = random(), dim = random();
      if (random() > fill * (0.55 + 0.9 * groves(x / 1500, z / 1500))) continue;
      const room = terrain.roomAt(x, z);
      if (room > far || room < near) continue;
      const y = terrain.heightAt(x, z);
      if (y < level + SHORE || terrain.slopeAt(x, z) > STEEP[species]) continue;
      // Si no cabe entero, más pequeño; y si ni así, nada.
      let size = wish;
      for (; size > wish * LEAST; size *= 0.82) if (y + tall * size < headroom.topAt(x, z, crown * size)) break;
      if (size <= wish * LEAST || (land.clear && !land.clear(x, z, crown * size))) continue;
      const trunk = crown * size * (species === 'giant' ? 0.4 : species === 'fern' ? 0.3 : 0.55);
      if (crowded(x, z, trunk)) continue;
      const cell = key(x, z);
      taken.get(cell)?.push([x, z, trunk]) ?? taken.set(cell, [[x, z, trunk]]);
      const tint = new THREE.Color(1, 1, 1).lerp(new THREE.Color(other.r / Math.max(0.02, light.r), other.g / Math.max(0.02, light.g), other.b / Math.max(0.02, light.b)), mix ** 2.2).multiplyScalar(0.74 + 0.46 * dim), spill = new THREE.Color(0, 0, 0);
      if (room < SPILL_REACH) {
        const p = closest(passages, x, z), side = (x - p.x) * p.leftX + (z - p.z) * p.leftZ;
        // Solo alumbra lo que está a la altura de la calzada.
        const level_ = clamp(1 - Math.max(0, p.y - (y + tall * size)) / 260, 0, 1);
        spill.copy(sides[side > 0 ? 0 : 1]).multiplyScalar(0.5 * (1 - room / SPILL_REACH) ** 2 * level_);
      }
      out.push({ species, x, y, z, turn, size, tint, spill });
    }
  }
  return out;
}

/** Reparte las plantas en cuadros de un lado dado. */
function lotsOf(planted: readonly Rooted[], side: number): Rooted[][] {
  const lots = new Map<string, Rooted[]>();
  for (const one of planted) {
    const key = `${Math.floor(one.x / side)},${Math.floor(one.z / side)}`, lot = lots.get(key);
    if (lot) lot.push(one); else lots.set(key, [one]);
  }
  return [...lots.values()];
}

function closest(passages: readonly Passage[], x: number, z: number): Passage {
  let best = passages[0], least = Infinity;
  for (const p of passages) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < least) { least = d; best = p; } }
  return best;
}

/**
 * La selva: cerca, cada planta con todo su detalle y al viento; lejos, parcelas enteras en un solo dibujo.
 * @param level altura del agua
 */
export function createPlants(terrain: Terrain, headroom: Headroom, land: JungleLand, level: number): Living {
  const group = new THREE.Group(), time = windOf(), pattern = { value: leafTexture() as THREE.Texture }, reach = isHandheld() ? BLEND_HANDHELD : 1;
  const leaves = leafMaterial(time, pattern, null), leaving = leafMaterial(time, pattern, reach), distant = farMaterial(null), arriving = farMaterial(reach), from = BLEND.from * reach, to = BLEND.to * reach;
  const plants = new Map<Species, Plant>();
  for (const { species } of land.flora) if (!plants.has(species)) plants.set(species, growPlant(species, land.foliage));
  const planted = plant(terrain, headroom, land, plants, level), species = [...plants.keys()], seeds = species.map((kind) => new Seeds(planted.filter((one) => one.species === kind).length));
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), scale = new THREE.Vector3();
  /** Dónde está el centro de unas plantas, y hasta dónde llegan sus copas. */
  const extent = (lot: readonly Rooted[]): { center: THREE.Vector3; radius: number } => {
    const center = lot.reduce((sum, { x, y, z }) => sum.add(at.set(x, y, z)), new THREE.Vector3()).divideScalar(lot.length);
    return { center, radius: lot.reduce((most, { species: kind, x, y, z, size }) => Math.max(most, at.set(x, y, z).distanceTo(center) + plants.get(kind)!.crown * size), 0) };
  };

  let patchCount = 0;
  const plots = lotsOf(planted, PLOT).map((lot): Plot => ({
    ...extent(lot), away: 0,
    patches: species.map((kind, k) => {
      const some = lot.filter((one) => one.species === kind), body = plants.get(kind)!.near.boundingSphere!, from = seeds[k].length, hull = new THREE.Sphere().makeEmpty();
      for (const { x, y, z, turn: a, size, tint, spill } of some) {
        matrix.compose(at.set(x, y, z), turn.setFromAxisAngle(up, a), scale.set(size, size, size));
        seeds[k].add(matrix, tint, spill);
        hull.union(new THREE.Sphere(at.copy(body.center).applyMatrix4(matrix), body.radius * size + SWAY));
      }
      return some.length > 0 ? { id: patchCount++, from, count: some.length, hull } : null;
    }),
  }));
  /** A dos, cada mitad de la pantalla lleva sus listas: con una sola habría que rehacerlas dos veces por fotograma. */
  const eyes: Eye[] = [];
  const open = (): Eye => {
    const sow = (k: number, material: THREE.Material): Sowing => {
      const sowing = new Sowing(plants.get(species[k])!.near, material, seeds[k]);
      // El sitio en la cola de dibujo se reparte al montar la pista, y las listas del segundo llegan después.
      sowing.mesh.renderOrder = eyes[0]?.sowings[k][0].mesh.renderOrder ?? 0;
      group.add(sowing.mesh);
      return sowing;
    };
    const eye = { stages: new Uint8Array(patchCount), sowings: species.map((_, k) => [sow(k, leaves), sow(k, leaving)] as const) };
    eyes.push(eye);
    return eye;
  };
  open();

  const masses = lotsOf(planted, MASS).flatMap((lot): Mass[] => {
    const positions: number[] = [], colors: number[] = [];
    for (const { species: kind, x, y, z, turn: a, size, tint, spill } of lot) {
      // Lo que no levanta del suelo no se distingue de lejos.
      if (kind === 'fern' || kind === 'mushroom') continue;
      const { positions: p, colors: c, uvs } = plants.get(kind)!.far, cos = Math.cos(a) * size, sin = Math.sin(a) * size;
      for (let k = 0; k < p.length; k += 3) positions.push(x + p[k] * cos + p[k + 2] * sin, y + p[k + 1] * size, z - p[k] * sin + p[k + 2] * cos);
      for (let k = 0, n = 0; k < c.length; k += 4, n += 2) {
        const leafy = uvs && uvs[n + 1] > 0.5 ? LEAF_MEAN : 1;
        colors.push(c[k] * tint.r * leafy * (1 + spill.r), c[k + 1] * tint.g * leafy * (1 + spill.g), c[k + 2] * tint.b * leafy * (1 + spill.b), c[k + 3]);
      }
    }
    if (positions.length === 0) return [];
    const mesh = new THREE.Mesh(packGeometry({ positions, colors }), distant);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return [{ ...extent(lot), mesh }];
  });

  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), reached = new THREE.Sphere();
  let moment = -1, turnOf = 0;
  return {
    group,
    animate(seconds, camera) {
      time.value = seconds % 3600;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { center, radius, mesh } of masses) {
        const d = center.distanceTo(camera.position);
        mesh.visible = d + radius >= from && d - radius < HIDDEN;
        mesh.material = d - radius > to ? distant : arriving;
      }
      // Dos veces en el mismo instante: es la otra mitad de la pantalla.
      turnOf = seconds === moment ? (turnOf + 1) % VIEWS : 0;
      moment = seconds;
      const { stages, sowings } = eyes[turnOf] ?? open();
      eyes.forEach((eye, i) => { for (const pair of eye.sowings) for (const sowing of pair) sowing.shown = i === turnOf; });
      let changed = false;
      for (const plot of plots) {
        // Solo se tamizan las parcelas que están cambiando: las demás se dibujan enteras, que cuesta menos.
        const d = plot.away = plot.center.distanceTo(camera.position), gone = d - plot.radius > to, near = d + plot.radius < from ? Stage.whole : Stage.leaving;
        for (const patch of plot.patches) {
          if (!patch) continue;
          const before = stages[patch.id];
          reached.center.copy(patch.hull.center);
          reached.radius = patch.hull.radius + (before === Stage.unseen ? EARLY : LATE);
          const now = !gone && frustum.intersectsSphere(reached) ? near : Stage.unseen;
          if (now !== before) changed = true;
          stages[patch.id] = now;
        }
      }
      if (!changed) return;
      // De la más cercana a la más lejana: lo que tapa se dibuja antes que lo tapado.
      plots.sort((a, b) => a.away - b.away);
      sowings.forEach(([whole, fading], k) => {
        whole.clear();
        fading.clear();
        for (const { patches } of plots) {
          const patch = patches[k];
          if (patch && stages[patch.id] !== Stage.unseen) (stages[patch.id] === Stage.whole ? whole : fading).add(patch);
        }
        whole.finish();
        fading.finish();
      });
    },
  };
}
