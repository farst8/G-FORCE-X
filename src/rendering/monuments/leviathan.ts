import * as THREE from 'three';
import { seededRandom } from '../../math/random';
import { Vec3, clamp, lerp } from '../../math/vec3';
import { BODY, alongPlan } from '../../track/leviathanCircuit';
import type { TrackFrame } from '../../track/track';
import { createFrame } from '../../track/track';
import { BoneBuilder, boneMaterial } from '../bones/boneBuilder';
import type { Stance } from '../bones/skeleton';
import { flipper, rib, seat, vertebraAround, vertebraUnder } from '../bones/skeleton';
import { EYE, skull } from '../bones/skull';
import { glowTexture } from '../textures';
import { BONE_ECLIPSE } from '../palette';
import type { Monument, MonumentPlan } from './monument';

/** De una vértebra a la siguiente. */
const PITCH = 620;
/** Lo que cabe de costillar entre la cadera y el cuello, y el hueco que se deja al final para que se vea la calavera. */
const CHEST = { from: BODY.chest, to: BODY.neck - 700 } as const;
/** Costillas partidas: cuál, de qué lado y por dónde. */
const SNAPPED: Readonly<Record<string, number>> = { '1,1': 0.66, '4,-1': 0.8, '5,-1': 0.52, '9,1': 0.74, '12,-1': 0.6 };
/** Arcos de vértebra por los que se pasa, en planta desde la salida, y lo que mide su hueco. */
const ARCHES = [{ at: 78100, canal: [640, 760], size: 1 }, { at: 89900, canal: [650, 800], size: 1.12 }] as const;
/** Vértebras sueltas, medio hundidas: sitio, tamaño, y hacia dónde y cuánto están vencidas. */
const LOOSE = [
  [-11700, 2900, 1.15, 0.4, 0.5], [-14700, 6500, 1.3, 2.2, -0.35], [-14850, 3000, 0.95, 1.1, 0.8], [-17600, 7900, 1.05, 4.2, 0.3], [-17700, 4100, 1.35, 5.4, -0.5],
  [-21300, 4600, 1.25, 0.9, 0.42], [-17200, 700, 1.1, 2.9, -0.6], [-21400, -2100, 1.4, 1.7, 0.3], [-16900, -2600, 0.9, 3.6, 0.7], [18400, 3800, 1.3, 2.4, 0.4], [9200, -2600, 1.1, 0.6, -0.5],
] as const;
/** Otros que vararon antes, a lo lejos: sitio, rumbo y tamaño. */
const OTHERS = [[-3000, 21000, 0.5, 1.5], [24500, -12500, 2.3, 1.7], [-33500, -14000, 1.2, 1.35], [9500, -19500, -0.5, 1.2]] as const;

/** Postura de la calzada en un punto, sin la inclinación del peralte. */
const stanceOf = (f: TrackFrame): Stance => ({ at: new Vec3().copy(f.pos), ahead: new Vec3().copy(f.basis.forward), left: new Vec3().copy(f.basis.left), up: new Vec3().copy(f.basis.up) });
/** Postura a nivel, con ese rumbo en planta. */
function level(at: Vec3, heading: number, roll = 0): Stance {
  const ahead = new Vec3(Math.cos(heading), 0, Math.sin(heading)), flat = new Vec3(Math.sin(heading), 0, -Math.cos(heading));
  const left = new Vec3().addScaled(flat, Math.cos(roll)).addScaled(new Vec3(0, 1, 0), Math.sin(roll)), up = new Vec3().crossVectors(ahead, left).scale(-1);
  return { at, ahead, left, up: up.y < 0 ? up.scale(-1) : up };
}

/**
 * El leviatán: un esqueleto de más de dos kilómetros varado en aguas someras. La pista sube por el rabo, corre por lo alto del espinazo, sale
 * por la boca y vuelve por dentro de las costillas. Todo queda por fuera de las calzadas y del vuelo del salto.
 */
export const LEVIATHAN: MonumentPlan = {
  raise(track, sea): Monument {
    const group = new THREE.Group(), random = seededRandom(2027), f = createFrame(), { dusk, sun, ambientTop, ambientGround } = BONE_ECLIPSE;
    const skin = boneMaterial({ from: dusk?.sun ?? [1, 0.2, 1], key: sun, sky: ambientTop, glow: ambientGround, sea });
    const place = (d: number): number => track.wrap(track.fromPlan(alongPlan(d)));
    const add = (b: BoneBuilder): void => { group.add(new THREE.Mesh(b.build(), skin)); };

    // El espinazo, del rabo a la nuca, en trozos para que solo se dibuje lo que se ve.
    const count = Math.round((BODY.neck + 1700 - BODY.tail) / PITCH);
    for (let first = 0; first < count; first += 7) {
      const spine = new BoneBuilder(), cage = new BoneBuilder();
      for (let i = first; i < Math.min(count, first + 7); i++) {
        const d = BODY.tail + i * PITCH, body = clamp((d - BODY.tail) / (BODY.hips - BODY.tail), 0, 1), neck = clamp((d - CHEST.to) / 1800, 0, 1);
        track.sample(place(d), f);
        const s = stanceOf(f), k = lerp(0.5, 1, body) - 0.22 * neck, turn = Math.abs(f.bend) / 2, dip = turn > 0.02 ? (f.halfWidth / turn) * (1 - Math.cos(turn)) : 0, half = turn > 0.02 ? (f.halfWidth / turn) * Math.sin(turn) : f.halfWidth;
        // Las espinas crecen hacia el pecho y se turnan, una alta y otra baja.
        const chest = Math.exp(-(((d - 27000) / 6500) ** 2)), tall = d < BODY.tail + 1500 ? 0 : (190 + 420 * chest) * (i % 2 ? 0.45 : 1) * (0.86 + 0.28 * random());
        vertebraUnder(spine, s, k, PITCH, half, dip, tall, d < BODY.hips - 700);
        if (d < CHEST.from || d > CHEST.to) continue;
        const n = Math.round((d - CHEST.from) / PITCH), t = (d - CHEST.from) / (CHEST.to - CHEST.from), wide = lerp(0.8, 1, Math.sin(Math.min(1, t * 1.5) * (Math.PI / 2))) * lerp(1, 0.84, clamp((t - 0.75) / 0.25, 0, 1));
        for (const side of [1, -1]) rib(cage, s, side, wide, f.pos.y - sea, 1.05 + 0.25 * Math.sin(t * Math.PI), SNAPPED[`${n},${side}`]);
      }
      add(spine);
      if (!cage.isEmpty) add(cage);
    }

    // La cadera: dos palas abiertas arriba y, por debajo, un arco para la calzada que vuelve.
    const hips = new BoneBuilder();
    track.sample(place(BODY.hips), f);
    const pelvis = stanceOf(f), high = f.pos.y - sea;
    for (const side of [1, -1]) {
      hips.shaft([seat(pelvis, 0, side * 260, -420), seat(pelvis, -120, side * 760, -330), seat(pelvis, -260, side * 1350, 60), seat(pelvis, -400, side * 1830, 560), seat(pelvis, -560, side * 2130, 980), seat(pelvis, -660, side * 2230, 1240)], [[300, 170], [420, 120], [660, 86], [820, 64], [620, 42], [180, 22]], { broad: pelvis.ahead, sides: 14, between: 6 });
      hips.shaft([seat(pelvis, 0, side * 620, -430), seat(pelvis, 160, side * 1250, -high * 0.38), seat(pelvis, 240, side * 1330, -high * 0.66), seat(pelvis, 160, side * 1050, -high * 1.04)], [[260, 180], [230, 130], [280, 130], [210, 130]], { broad: pelvis.ahead, sides: 12, between: 6 });
    }
    add(hips);

    // La calavera, a nivel, con el filo de la calzada por lengua.
    const head = new BoneBuilder();
    track.sample(place(BODY.lip - 1400), f);
    const heading = Math.atan2(f.basis.forward.z, f.basis.forward.x), tongue = f.pos.y;
    track.sample(track.zones.jumps[0]?.lip ?? place(BODY.lip), f);
    const face = level(new Vec3(f.pos.x, tongue, f.pos.z), heading);
    skull(head, face);
    add(head);
    // Algo sigue alumbrando dentro de las cuencas.
    const ember = new THREE.SpriteMaterial({ map: glowTexture(), color: 0x59d8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), eyes = [1, -1].map((side) => {
      const eye = new THREE.Sprite(ember), p = seat(face, EYE.a, side * (EYE.l - 130), EYE.h);
      eye.position.set(p.x, p.y, p.z);
      eye.scale.setScalar(820);
      group.add(eye);
      return eye;
    });

    // Aletas tendidas en el agua, una a cada lado del pecho.
    track.sample(place(CHEST.to - 1500), f);
    for (const side of [1, -1]) {
      const fin = new BoneBuilder(), out = new Vec3().copy(f.basis.left).scale(side);
      flipper(fin, seat(level(new Vec3(f.pos.x, sea, f.pos.z), Math.atan2(f.basis.forward.z, f.basis.forward.x)), 0, side * 2350, 0), out, new Vec3().copy(f.basis.forward).scale(-1), sea, 1.1, random);
      add(fin);
    }

    // Lo que se le soltó del rabo: dos arcos por los que pasa la pista y el resto, a los lados.
    for (const { at, canal, size } of ARCHES) {
      const arch = new BoneBuilder();
      track.sample(place(at), f);
      vertebraAround(arch, stanceOf(f), canal, size);
      add(arch);
    }
    for (const [x, z, size, turn, lean] of LOOSE) {
      const bone = new BoneBuilder();
      vertebraAround(bone, level(new Vec3(x, sea + 210 * size, z), turn, lean), [250 * size, 330 * size], size * 0.86);
      add(bone);
    }

    // Más allá, lo que queda de los que vararon antes.
    for (const [x, z, turn, size] of OTHERS) {
      const bones = new BoneBuilder(), axis = level(new Vec3(x, sea + 1500 * size, z), turn);
      for (let i = 0; i < 9; i++) {
        const s = { ...axis, at: seat(axis, (i - 4) * 760 * size, 0, 190 * size * Math.sin((i / 8) * Math.PI)) }, arc = 0.6 + 0.4 * Math.sin(((i + 1) / 10) * Math.PI);
        vertebraUnder(bones, s, size * 0.8, 760 * size, 120 * size, 0, 420 * size * arc, false);
        for (const side of [1, -1]) rib(bones, s, side, arc * size * 0.72, s.at.y - sea, size * 1.1, random() < 0.3 ? 0.5 + 0.35 * random() : 1);
      }
      add(bones);
    }
    return { group, animate: (seconds) => { ember.opacity = 0.5 + 0.14 * Math.sin(seconds * 1.3) + 0.06 * Math.sin(seconds * 4.7); for (const eye of eyes) eye.scale.setScalar(800 + 60 * Math.sin(seconds * 0.9)); } };
  },
};
