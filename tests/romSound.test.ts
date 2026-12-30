import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MOMENTS, ROM_SHOTS } from '../src/audio/moments';
import type { OriginalSet, OriginalState } from '../src/audio/originalShip';
import { HELD, OriginalShip, QUIET, layerOf } from '../src/audio/originalShip';
import type { Opener, RomClip } from '../src/audio/romSound';
import { RomSound } from '../src/audio/romSound';
import { RomTune } from '../src/audio/romTune';
import type { SoundState } from '../src/audio/shipSound';
import { decode } from '../src/original/sound/adpcm';
import { refined } from '../src/original/sound/doubled';
import type { Rendered } from '../src/original/sound/score';
import { SoundBox } from '../src/original/sound/soundBox';
import type { Chunk } from '../src/original/sound/soundRom';
import { CHUNKS, SoundRom, chunkBytes, cutChunk } from '../src/original/sound/soundRom';

/** Todo inventado: de un cartucho de verdad no hay nada aquí. */
const START = 0x524d60, SCORE = 0x2d90, EFFECTS = 0x39d0, TUNES = 0x2e460, ALL = 0xf57a90;
const BOOK = 0x100, LOOPS = 0x200, SAMPLES = 0x300, SETTINGS = 0x2400;
/** Bloques de una grabación inventada: sin predicción, cada muestra es lo que va escrito, por 2048. */
const frames = (count: number): Uint8Array => Uint8Array.from({ length: count * 9 }, (_, i) => (i % 9 === 0 ? 0xb0 : ((i * 37) % 7) << 4 | ((i * 11) % 7)));

function cartridge(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(ALL + 64), view = new DataView(bytes.buffer), at = (offset: number): number => START + offset;
  bytes.set([0x80, 0x37, 0x12, 0x40]);
  bytes.set([...'CFZE'].map((letter) => letter.charCodeAt(0)), 0x3b);
  view.setUint32(at(BOOK), 2);
  view.setUint32(at(BOOK + 4), 1);
  /** Un instrumento: su grabación, de 160 muestras, y desde dónde se repite. */
  const instrument = (index: number, tunes: boolean, address: number, loopFrom: number | null): void => {
    const entry = SETTINGS + index * 32, about = SAMPLES + index * 16, loop = LOOPS + index * 16;
    view.setUint32(at(4 + 4 * index), entry);
    view.setUint32(at(entry + 16), about);
    view.setFloat32(at(entry + 20), 0.5);
    view.setUint32(at(about), tunes ? 1 << 26 : 0);
    view.setUint32(at(about + 4), address);
    view.setUint32(at(about + 8), loop);
    view.setUint32(at(about + 12), BOOK);
    view.setUint32(at(loop), loopFrom ?? 0);
    view.setUint32(at(loop + 4), 160);
    view.setUint32(at(loop + 8), loopFrom === null ? 0 : 0xffffffff);
    bytes.set(frames(10), at((tunes ? TUNES : EFFECTS) + address));
  };
  instrument(0, false, 0, null);
  instrument(1, true, 0x1000, 40);
  // El guion: un efecto suelto de dos notas, y un tema que se repite.
  const score = at(SCORE), channel = (offset: number, layer: number, sound: number): void => { bytes.set([0xc1, sound, 0x88, layer >> 8, layer & 255, 0xff], score + offset); };
  bytes[score] = 0xdb;
  view.setUint16(score + 0x5e, 0x900);
  channel(0x900, 0x910, 1);
  bytes.set([0x40 | 0x27, 0xff, 0xff, 127, 0xfb, 0x09, 0x10], score + 0x910);
  view.setUint16(score + 0x22c + 2, 0xa00);
  channel(0xa00, 0xa10, 0);
  bytes.set([0x40 | 0x27, 1, 127, 0x40 | 0x33, 1, 90, 0xff], score + 0xa10);
  return bytes;
}
const shuffled = (bytes: Uint8Array, order: readonly number[]): Uint8Array<ArrayBuffer> => new Uint8Array(bytes.map((_, i) => bytes[(i & ~3) + order[i & 3]]));
const raw = async (file: Uint8Array<ArrayBuffer>, chunk: Chunk): Promise<ArrayBuffer> => (await cutChunk(new Blob([file]), chunk))!.arrayBuffer();

describe('el sonido del cartucho', () => {
  it('se descomprime muestra a muestra, y cada una cuenta con las anteriores', () => {
    const plain = decode({ frames: Uint8Array.from([0xb0, 0x12, 0x3f, 0, 0, 0, 0, 0, 0]), book: new Int16Array(16), length: 6, loopStart: null, tuning: 1 });
    expect([...plain]).toEqual([2048, 4096, 6144, -2048, 0, 0].map((v) => v / 32768));
    // Con un libro que repite la muestra anterior, un solo golpe se queda para siempre.
    const book = new Int16Array(16).fill(2048, 8), held = decode({ frames: Uint8Array.from([0xb0, 0x10, 0, 0, 0, 0, 0, 0, 0]), book, length: 16, loopStart: null, tuning: 1 });
    expect(held[0]).toBe(2048 / 32768);
    expect(held[15]).toBe(held[8]);
    expect(held[8]).toBe(held[7]);
  });

  it('se corta igual con los bytes en cualquiera de los tres órdenes, y sale el mismo sonido', async () => {
    const file = cartridge(), heard: Array<Rendered | null> = [];
    for (const one of [file, shuffled(file, [1, 0, 3, 2]), shuffled(file, [3, 2, 1, 0])]) {
      const box = new SoundBox();
      for (const chunk of CHUNKS) {
        const data = await raw(one, chunk);
        expect(data.byteLength).toBe(chunkBytes(chunk));
        expect(box.add(chunk, data)).toBe(true);
      }
      heard.push(box.render('tune', 0));
    }
    expect(heard[0]?.loop).not.toBeNull();
    expect(heard[1]).toEqual(heard[0]);
    expect(heard[2]).toEqual(heard[0]);
  });

  it('sin la música, los efectos valen igual, y un tema no', async () => {
    const box = new SoundBox(), text = Buffer.from(await raw(cartridge(), 'sounds')).toString('base64');
    expect(box.add('sounds', text)).toBe(true);
    expect(box.render('shot', 1)?.samples.some((v) => v !== 0)).toBe(true);
    expect(box.render('tune', 0)).toBeNull();
    expect(box.render('shot', 60)).toBeNull();
  });

  it('no acepta lo que no es suyo o está cortado', async () => {
    const rom = new SoundRom(), good = new Uint8Array(await raw(cartridge(), 'sounds')), other = good.slice();
    other[0x3b] = 0x58;
    expect([rom.add('sounds', good.slice(0, 5000)), rom.add('sounds', other), rom.add('music', good)]).toEqual([false, false, false]);
    expect(new SoundBox().add('sounds', '***')).toBe(false);
    expect(await cutChunk(new Blob([cartridge().slice(0, START + 9000)]), 'sounds')).toBeNull();
    expect(await cutChunk(new Blob(['x']), 'music')).toBeNull();
    const broken = good.slice().fill(0, 64);
    expect(rom.add('sounds', broken)).toBe(false);
    expect(rom.add('sounds', good)).toBe(true);
  });

  it('al llevarlo a más muestras no cambia lo que suena, y la repetición sigue sin costura', () => {
    const period = 100, samples = Float32Array.from({ length: 500 }, (_, i) => Math.sin((2 * Math.PI * i) / period)), { samples: out, rate, loop } = refined({ samples, rate: 22_050, loop: [100, 500] });
    expect(rate).toBe(44_100);
    const [start, end] = loop!;
    expect(end - start).toBe(800);
    expect(out.length).toBe(end);
    for (let i = 40; i < end; i++) expect(out[i]).toBeCloseTo(Math.sin((2 * Math.PI * i) / (2 * period)), 3);
    const wrapped = (i: number): number => out[i < end ? i : i - end + start];
    for (let i = end - 20; i < end + 20; i++) expect(Math.abs(wrapped(i + 1) - wrapped(i))).toBeLessThan(0.04);
    expect(refined({ samples, rate: 44_100, loop: null }).samples).toBe(samples);
    expect(refined({ samples, rate: 16_000, loop: null })).toMatchObject({ rate: 64_000, loop: null });
  });
});

const settle = (): Promise<void> => new Promise((done) => { setTimeout(done, 5); });
class FakeBuffer {
  readonly duration: number;
  constructor(readonly options: { length: number; sampleRate: number }) { this.duration = options.length / options.sampleRate; }
  copyToChannel(): void { /* No hace falta oírlo. */ }
}

describe('el cartucho mientras se juega', () => {
  const before = globalThis.AudioBuffer;
  beforeEach(() => { globalThis.AudioBuffer = FakeBuffer as unknown as typeof AudioBuffer; });
  afterEach(() => { globalThis.AudioBuffer = before; });
  const opener = (): Opener => ({ add: () => Promise.resolve(true), render: (_, number) => Promise.resolve(number === 50 ? null : { samples: new Float32Array(100), rate: 100, loop: number === 1 ? [50, 100] : null }) });
  const rom = (has: readonly Chunk[] = CHUNKS): { sound: RomSound; asked: Chunk[] } => {
    const asked: Chunk[] = [];
    return { asked, sound: new RomSound((chunk) => { asked.push(chunk); return Promise.resolve(has.includes(chunk) ? '' : null); }, () => Promise.resolve(opener())) };
  };

  it('sin abrirlo no hay nada, y no se busca', async () => {
    const { sound, asked } = rom();
    expect([sound.ready, sound.lacks('shot', 1), sound.get('shot', 1)]).toEqual([false, true, null]);
    await settle();
    expect(asked).toEqual([]);
  });

  it('la música, que ocupa mucho, no se lee hasta que hace falta', async () => {
    const { sound, asked } = rom();
    sound.open();
    expect(sound.lacks('tune', 0)).toBe(false);
    await settle();
    expect(asked).toEqual(['sounds']);
    expect(sound.ready).toBe(true);
    expect(sound.get('tune', 0)).toBeNull();
    await settle();
    expect(asked).toEqual(['sounds', 'music']);
    expect(sound.get('tune', 0)?.loop).toBeNull();
    expect(sound.get('tune', 0)).toBe(sound.get('tune', 0));
  });

  it('dice lo que falta: un trozo que no está, o un sonido que no trae; y al cerrarlo, todo', async () => {
    const { sound } = rom(['sounds']);
    sound.open();
    sound.get('tune', 0);
    sound.get('shot', 50);
    sound.get('shot', 1);
    await settle();
    expect([sound.lacks('tune', 0), sound.lacks('tune', 15), sound.lacks('shot', 50), sound.lacks('shot', 1)]).toEqual([true, false, true, false]);
    sound.close();
    expect([sound.ready, sound.lacks('shot', 1), sound.get('shot', 1)]).toEqual([false, true, null]);
  });

  it('solo guarda los últimos temas', async () => {
    const { sound } = rom();
    sound.open();
    for (const number of [0, 2, 3, 4]) { sound.get('tune', number); await settle(); }
    const held = (sound as unknown as { clips: Map<string, unknown> }).clips;
    expect([...held.keys()]).toEqual(['tune 2', 'tune 3', 'tune 4']);
  });

  it('un tema sigue por donde iba tras una pausa, y acaba si no se repite', async () => {
    const { sound } = rom(), starts: number[] = [], param = { value: 0, setTargetAtTime: () => undefined };
    const context = { state: 'running', currentTime: 10, destination: {}, createGain: () => ({ gain: param, connect: (to: unknown) => to, disconnect: () => undefined }), createBufferSource: () => ({ connect: (to: unknown) => to, start: (_: number, at: number) => starts.push(at), stop: () => undefined }) };
    sound.open();
    const round = new RomTune(sound, 1, 1, 30), once = new RomTune(sound, 2, 1);
    for (const tune of [round, once]) { tune.connect(context as unknown as AudioContext); tune.prepare(); }
    await settle();
    round.update(1);
    context.currentTime += 5.3;
    expect(round.heard).toBeCloseTo(5.3);
    round.pause();
    context.currentTime += 9;
    expect(round.heard).toBeCloseTo(5.3);
    round.update(1);
    expect(starts[0]).toBe(0);
    // Dura un segundo y vuelve a la mitad: tras 5,3 va por 0,8.
    expect(starts[1]).toBeCloseTo(0.8);
    context.currentTime += 24;
    expect(round.done).toBe(false);
    context.currentTime += 1;
    expect(round.done).toBe(true);
    once.update(1);
    expect(once.done).toBe(false);
    context.currentTime += 1.1;
    expect(once.done).toBe(true);
    once.rewind();
    expect(once.heard).toBe(0);
  });
});

describe('los efectos del original', () => {
  const state: SoundState = {
    lit: 1, kmh: 900, throttle: true, boosting: false, slide: 0, slideSide: 0, tension: 0, strafe: 0, turn: 0, onPit: false, energy: 0.5, ground: null,
    flight: 0, dive: 0, bank: 0, skew: 0, enclosure: 0, falls: 0, fallsSide: 0, silent: false,
  };
  interface Heard { volume: number; rate: number }
  /** Una nave con grabaciones de mentira: lo último que se le ha pedido a cada una, por su número. */
  function ship(): { sound: OriginalShip; heard: Map<number, Heard>; shots: Array<{ number: number; volume: number }> } {
    const heard = new Map<number, Heard>(), shots: Array<{ number: number; volume: number }> = [];
    const clip = (number: number): RomClip => ({ buffer: { number } as unknown as AudioBuffer, loop: [0, 1] }), of = (numbers: readonly number[]): Map<number, RomClip> => new Map(numbers.map((number) => [number, clip(number)]));
    const set: OriginalSet = { held: of(Object.values(HELD)), shots: of(ROM_SHOTS) };
    const context = {
      createBufferSource: () => {
        const mine: Heard = { volume: 0, rate: 1 }, source = {
          buffer: null as unknown as { number: number }, loop: false, mine, playbackRate: { setTargetAtTime: (value: number) => { mine.rate = value; } }, stop: () => undefined,
          connect: (to: { mine?: Heard; value?: () => number }) => { to.mine = mine; return to; },
          start(this: { loop: boolean; buffer: { number: number }; out?: number }) { if (source.loop) heard.set(source.buffer.number, mine); else shots.push({ number: source.buffer.number, volume: mine.volume }); },
        };
        return source;
      },
      createGain: () => {
        const node = { mine: undefined as Heard | undefined, gain: { set value(v: number) { node.first = v; }, setTargetAtTime: (value: number) => { if (node.mine) node.mine.volume = value; } }, first: 0, connect: (to: unknown) => { if (node.mine) node.mine.volume = node.first; return to; } };
        return node;
      },
      createStereoPanner: () => ({ pan: { value: 0, setTargetAtTime: () => undefined }, connect: (to: unknown) => to, disconnect: () => undefined }),
    };
    return { sound: new OriginalShip(context as unknown as BaseAudioContext, { engineBus: {} as GainNode, effectsBus: {} as GainNode }, set), heard, shots };
  }

  it('el motor sube de tono con la velocidad y calla en la pausa', () => {
    const { sound, heard } = ship(), engine = heard.get(HELD.engine)!;
    sound.update({ ...state, kmh: 300 }, QUIET, 0, 1 / 60);
    const slow = { ...engine };
    sound.update(state, QUIET, 0, 1 / 60);
    expect(slow.volume).toBeGreaterThan(0);
    expect(engine.rate).toBeGreaterThan(slow.rate * 2);
    sound.update({ ...state, throttle: false }, QUIET, 0, 1 / 60);
    expect(engine.volume).toBeCloseTo(slow.volume * 0.75);
    sound.update({ ...state, silent: true }, QUIET, 0, 1 / 60);
    expect(engine.volume).toBe(0);
  });

  const playing = (heard: Map<number, Heard>): number[] => [...heard].filter(([number, { volume }]) => volume > 0 && number !== HELD.engine).map(([number]) => number);

  it('derrapar suena a derrapar, y mantener L o R, a lo suyo', () => {
    const { sound, heard } = ship(), hear = (more: Partial<OriginalState>, now: Partial<SoundState> = {}): number[] => { sound.update({ ...state, ...now }, { ...QUIET, ...more }, 0, 1 / 60); return playing(heard); };
    expect(hear({ lateral: 12 }, { slide: 1 })).toEqual([HELD.side]);
    expect(hear({ lateral: 5 }, { slide: 0.4 })).toEqual([]);
    expect(hear({ holding: true })).toEqual([HELD.hold]);
    expect(hear({ holding: true, airborne: true, lateral: 12 })).toEqual([HELD.flight]);
    expect(hear({ lateral: 12, airborne: true })).toEqual([HELD.flight]);
    expect(hear({ lateral: 12 }, { ground: 'ice' })).toEqual([HELD.ice]);
    expect(hear({})).toEqual([]);
  });

  it('la recarga suena siempre que se pasa por la zona, también llena y con otra cosa a la vez', () => {
    const { sound, heard } = ship();
    sound.update({ ...state, onPit: true, energy: 1 }, QUIET, 0, 1 / 60);
    expect(playing(heard)).toEqual([HELD.pit]);
    sound.update({ ...state, onPit: true, energy: 0.5 }, { ...QUIET, holding: true }, 0, 1 / 60);
    expect(playing(heard).sort()).toEqual([HELD.hold, HELD.pit].sort());
    // Al salir se queda un momento.
    sound.update(state, QUIET, 0, 1 / 60);
    expect(playing(heard)).toEqual([HELD.pit]);
    for (let i = 0; i < 12; i++) sound.update(state, QUIET, 0, 1 / 60);
    expect(playing(heard)).toEqual([]);
    sound.update({ ...state, silent: true, onPit: true }, QUIET, 0, 1 / 60);
    expect(playing(heard)).toEqual([]);
  });

  it('por encima del motor va una sola cosa: la última que empieza, desde su principio, y al acabar vuelve la de antes', () => {
    const { sound, heard } = ship(), step = (more: Partial<OriginalState>): number[] => { sound.update(state, { ...QUIET, ...more }, 0, 1 / 60); return playing(heard); };
    expect(step({ lateral: 12 })).toEqual([HELD.side]);
    const first = heard.get(HELD.side);
    expect(step({ lateral: 12, holding: true })).toEqual([HELD.hold]);
    expect(step({ lateral: 12 })).toEqual([HELD.side]);
    expect(heard.get(HELD.side)).not.toBe(first);
    expect(layerOf('flight', state, { ...QUIET, airborne: true }, 1)?.rate).toBe(0.3);
    sound.close();
  });

  it('se oye al rival más cercano, y solo de cerca', () => {
    const { sound, heard } = ship(), rival = heard.get(HELD.rival)!, at = (distance: number): number => { sound.update(state, { ...QUIET, rival: { distance, kmh: 900, pan: 0 } }, 0, 1 / 60); return rival.volume; };
    expect(at(900)).toBe(0);
    const far = at(700);
    expect(far).toBeGreaterThan(0);
    expect(at(100)).toBeGreaterThan(far * 2);
  });

  it('los sueltos no pasan de su volumen, y hay uno para cada cosa que el original distingue', () => {
    const { sound, shots } = ship();
    sound.play(MOMENTS.wall.rom as number, 0, 5, 0);
    sound.play(MOMENTS.wall.rom as number, 0, 0.5, 0);
    expect(shots[0].volume).toBeCloseTo(shots[1].volume * 2);
    sound.play(999, 0, 1, 0);
    expect(shots).toHaveLength(2);
    const { low, lower, lowest, screamHim, screamHer, wall, contact, sideAttack, spinAttack, boost, spring, mine, blast, explosion } = MOMENTS;
    const numbers = [low, lower, lowest, screamHim, screamHer, wall, contact, sideAttack, spinAttack, boost, spring, mine, blast, explosion].map(({ rom }) => rom);
    expect(new Set(numbers).size).toBe(numbers.length);
    // Nadie se queda sin sonido con los nuestros, salvo lo que solo tiene el original.
    for (const { own, rom } of Object.values(MOMENTS)) expect(own.length > 0 || typeof rom === 'number').toBe(true);
  });
});
