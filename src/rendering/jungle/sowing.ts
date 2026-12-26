import * as THREE from 'three';

/** Matriz, tono y luz de cada ejemplar. */
const FIELDS = { matrix: 16, tint: 3, spill: 3 } as const;

/** Trozo de la lista que ocupa una parcela. */
export interface Strip { readonly from: number; readonly count: number }

/** Todos los ejemplares de una planta, parcela tras parcela. */
export class Seeds {
  readonly matrix: Float32Array;
  readonly tint: Float32Array;
  readonly spill: Float32Array;
  private used = 0;

  constructor(readonly total: number) {
    this.matrix = new Float32Array(total * FIELDS.matrix);
    this.tint = new Float32Array(total * FIELDS.tint);
    this.spill = new Float32Array(total * FIELDS.spill);
  }

  /** Por dónde va la lista. */
  get length(): number { return this.used; }

  add(matrix: THREE.Matrix4, tint: THREE.Color, spill: THREE.Color): void {
    const i = this.used++;
    matrix.toArray(this.matrix, i * FIELDS.matrix);
    tint.toArray(this.tint, i * FIELDS.tint);
    spill.toArray(this.spill, i * FIELDS.spill);
  }
}

/** Otra malla con los mismos vértices, para colgarle lo propio de cada lista sin copiarlos. */
function share(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const twin = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) twin.setAttribute(name, attribute);
  twin.setIndex(geometry.index);
  return twin;
}

/**
 * Los ejemplares de una planta que se ven ahora, en un solo dibujo. Un dibujo por parcela y planta eran más de cien por fotograma, y cada
 * uno le cuesta al procesador casi lo mismo tenga un ejemplar o cuarenta. La lista solo se rehace cuando cambian las parcelas a la vista.
 */
export class Sowing {
  readonly mesh: THREE.InstancedMesh;
  private readonly parts: ReadonlyArray<readonly [THREE.BufferAttribute, Float32Array, number]>;
  private count = 0;
  private wanted = true;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, { matrix, tint, spill, total }: Seeds) {
    const own = share(geometry), mesh = this.mesh = new THREE.InstancedMesh(own, material, total);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(total * FIELDS.tint), FIELDS.tint);
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(total * FIELDS.spill), FIELDS.spill);
    own.setAttribute('spill', glow);
    this.parts = [[mesh.instanceMatrix, matrix, FIELDS.matrix], [mesh.instanceColor, tint, FIELDS.tint], [glow, spill, FIELDS.spill]];
    for (const [attribute] of this.parts) attribute.setUsage(THREE.DynamicDrawUsage);
    // Lo que no se ve ya no entra en la lista.
    mesh.frustumCulled = false;
    mesh.boundingSphere = new THREE.Sphere();
    mesh.matrixAutoUpdate = false;
    this.clear();
    this.finish();
  }

  clear(): void { this.count = 0; }

  add({ from, count }: Strip): void {
    for (const [attribute, source, size] of this.parts) (attribute.array as Float32Array).set(source.subarray(from * size, (from + count) * size), this.count * size);
    this.count += count;
  }

  /** Si toca dibujarla en esta vista. */
  set shown(shown: boolean) {
    this.wanted = shown;
    this.mesh.visible = shown && this.mesh.count > 0;
  }

  finish(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.wanted && this.count > 0;
    if (this.count === 0) return;
    for (const [attribute, , size] of this.parts) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * size);
      attribute.needsUpdate = true;
    }
  }
}
