import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COURSE_BYTES, COURSE_COUNT, GHOST_BYTES, readExtract } from '../src/original/cartridge';
import { CHUNKS, cutChunk } from '../src/original/sound/soundRom';
import { SOUND_FILES } from '../src/pack/pack';

const SCRIPT = 'jugar-con-nvidia.sh', OUT = 'pistas-originales.js', ALL = GHOST_BYTES + COURSE_BYTES * COURSE_COUNT;
/** Dónde empiezan los fantasmas, que van justo antes de las pistas. */
const EDITIONS = { E: 0x27f200, P: 0x291e50, J: 0x27f680 } as const;
/** Dónde acaba el sonido en cada una. */
const SOUND_END = { E: 0xf57a90, P: 0xf6a6c0, J: 0xf525c0 } as const;
const ORDERS = { z64: [0, 1, 2, 3], v64: [1, 0, 3, 2], n64: [3, 2, 1, 0] } as const;
/** Lo que hay donde los fantasmas y las pistas: cualquier cosa, con tal de que no se repita. */
const blocks = Uint8Array.from({ length: ALL }, (_, i) => (i * 31 + (i >> 8) * 7) & 255);

/** Un cartucho de mentira, con los bytes en el orden de su extensión. */
function cartridge(code: string, region: keyof typeof EDITIONS, order: keyof typeof ORDERS): Uint8Array {
  const bytes = new Uint8Array(SOUND_END[region] + 64).fill(0x20, 0, 64);
  for (let i = EDITIONS[region] + ALL; i < bytes.length; i++) bytes[i] = (i * 13 + (i >> 9)) & 255;
  bytes.set([0x80, 0x37, 0x12, 0x40]);
  bytes.set([...code + region].map((letter) => letter.charCodeAt(0)), 0x3b);
  bytes[0x3f] = 0;
  bytes.set(blocks, EDITIONS[region]);
  return bytes.map((_, i) => bytes[(i & ~3) + ORDERS[order][i & 3]]);
}

let folder = '';
const run = (): string => execFileSync('sh', [join(folder, 'juego', SCRIPT), 'pistas'], { env: { ...process.env, XDG_DATA_HOME: join(folder, 'datos') }, encoding: 'utf8' });
const extracted = (file = OUT, box = 'pistasOriginales'): Uint8Array => {
  const text = readFileSync(join(folder, 'juego', 'pack', file), 'utf8'), head = `window.${box}="`, tail = '";\n';
  return text.startsWith(head) && text.endsWith(tail) ? Uint8Array.from(Buffer.from(text.slice(head.length, -tail.length), 'base64')) : new Uint8Array();
};

beforeEach(() => {
  // Con un espacio, como la carpeta de verdad.
  folder = mkdtempSync(join(tmpdir(), 'carpeta del juego '));
  mkdirSync(join(folder, 'juego', 'pack'), { recursive: true });
  copyFileSync(SCRIPT, join(folder, 'juego', SCRIPT));
});
afterEach(() => rmSync(folder, { recursive: true }));

describe('jugar-con-nvidia.sh', () => {
  it('se puede ejecutar', () => expect(statSync(SCRIPT).mode & 0o111).toBe(0o111));

  it.each((['E', 'P', 'J'] as const).flatMap((region) => (['z64', 'v64', 'n64'] as const).map((order) => [region, order] as const)))('saca las pistas y el sonido de la edición %s en .%s', async (region, order) => {
    writeFileSync(join(folder, 'juego', 'pack', `mi copia.${order}`), cartridge('CFZ', region, order));
    expect(run()).toContain(`mi copia.${order}`);
    const reading = readExtract(extracted());
    expect('bytes' in reading && Buffer.concat([reading.ghosts!, reading.bytes]).equals(Buffer.from(blocks))).toBe(true);
    const file = new Blob([readFileSync(join(folder, 'juego', 'pack', `mi copia.${order}`))]);
    for (const chunk of CHUNKS) {
      const { file: name, box } = SOUND_FILES[chunk], cut = await cutChunk(file, chunk);
      expect(cut && Buffer.from(extracted(name, box)).equals(Buffer.from(await cut.arrayBuffer()))).toBe(true);
    }
    expect(readdirSync(join(folder, 'juego'))).toEqual([SCRIPT, 'pack']);
    expect(existsSync(join(folder, 'juego', 'pack', `${OUT}.nuevo`))).toBe(false);
  });

  it('vuelve a sacarlo si es de cuando no se sacaban los fantasmas', () => {
    writeFileSync(join(folder, 'juego', 'pack', 'a.z64'), cartridge('CFZ', 'E', 'z64'));
    writeFileSync(join(folder, 'juego', 'pack', OUT), `window.pistasOriginales="${'A'.repeat(64600)}";\n`);
    expect(run()).toContain('a.z64');
    expect(extracted()).toHaveLength(64 + ALL);
    expect(run()).toBe('');
  });

  it('no toca otros cartuchos, y no repite lo que ya está hecho', () => {
    expect(run()).toBe('');
    writeFileSync(join(folder, 'juego', 'pack', 'a.z64'), cartridge('NSM', 'E', 'z64'));
    writeFileSync(join(folder, 'juego', 'pack', 'b.z64'), 'nada');
    expect(run()).toBe('');
    expect(existsSync(join(folder, 'juego', 'pack', OUT))).toBe(false);
    writeFileSync(join(folder, 'juego', 'pack', 'c.Z64'), cartridge('CFZ', 'E', 'z64'));
    expect(run()).toContain('c.Z64');
    expect(run()).toBe('');
  });
});
