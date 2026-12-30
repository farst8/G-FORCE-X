import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { Pack, SOUND_FILES, isCartridge, isExtract, isSoundFile, packFile, placeOf } from '../src/pack/pack';
import { readZip } from '../src/pack/zip';

describe('el pack del jugador', () => {
  it('encuentra cada cosa se elija la carpeta que se elija', () => {
    for (const above of ['FZeroX 2027/', 'mi pack/FZeroX 2027/', '']) {
      expect(placeOf(`${above}Audio/Music/01. Title.mp3`)).toBe('audio/music/01. title.mp3');
      expect(placeOf(`${above}Rotulos/Inicio menu.jpeg`)).toBe('rotulos/inicio menu.jpeg');
      expect(placeOf(`${above}Rotulos/cifras/0.png`)).toBe('rotulos/cifras/0.png');
    }
    expect(placeOf('Music/01. Title.mp3')).toBe('audio/music/01. title.mp3');
    expect(placeOf('Rótulos/Final Lap.png'.normalize('NFD'))).toBe('rotulos/final lap.png');
  });

  it('deja fuera todo lo demás', () => {
    for (const path of ['FZeroX 2027/otra cosa', 'FZeroX 2027/juego/index.html', 'FZeroX 2027/Audio/leeme.txt', 'FZeroX 2027/Audio/Music/01. Title.exe', 'FZeroX 2027/Rotulos/otra/cosa.png', 'FZeroX 2027/juego/_anterior/viejo/Audio/Music/01. Title.mp3', 'Rotulos', 'foto.png']) expect(placeOf(path)).toBeNull();
  });

  it('reconoce el cartucho suelto en la carpeta, no más adentro', () => {
    expect(['F/baserom.us.rev0.z64', 'F/juego.N64', 'F/pistas-originales.js', 'pistas-originales.js'].map(isCartridge)).toEqual([true, true, true, true]);
    expect(['F/a/b/c.z64', 'F/index.js', 'F/otras-pistas-originales.js.txt'].map(isCartridge)).toEqual([false, false, false]);
    expect([isExtract('F/pistas-originales.js'), isExtract('F/baserom.z64')]).toEqual([true, false]);
  });

  it('reconoce el sonido sacado del cartucho, que ni es música suelta ni es un cartucho', () => {
    const { sounds, music } = SOUND_FILES;
    expect([isSoundFile(`F/${sounds.file}`, sounds.file), isSoundFile(`F/${music.file}`, sounds.file), isSoundFile(`F/a/b/${music.file}`, music.file)]).toEqual([true, false, false]);
    for (const { file } of [sounds, music]) expect([placeOf(`F/${file}`), isCartridge(`F/${file}`)]).toEqual([null, false]);
    expect(new Pack(true).describe(24, true)).toBe('24 original courses, cartridge sound');
  });

  it('desde el disco pide los archivos a la carpeta pack, si está; desde una web, solo lo guardado', async () => {
    const there = new Pack(false), missing = new Pack(false), web = new Pack(true);
    await there.open(() => Promise.resolve(true));
    await missing.open(() => Promise.resolve(false));
    await web.open(() => Promise.reject(new Error('no debe mirar')));
    expect(there.url("Audio/Music/07. Devil's Forest.mp3")).toBe("pack/Audio/Music/07.%20Devil's%20Forest.mp3");
    expect(there.describe(24)).toBe('The pack folder, 24 original courses');
    expect([missing.url('Audio/Music/01. Title.mp3'), missing.describe(0)]).toEqual([null, '']);
    expect(web.folder).toBe(false);
    expect(new Pack(true).url('Audio/Music/01. Title.mp3')).toBeNull();
    expect(new Pack(true).describe(24)).toBe('24 original courses');
    expect(new Pack(true).describe(0)).toBe('');
  });

  it('si en la carpeta no hay nada suyo, lo dice y no guarda nada', async () => {
    const pack = new Pack(true);
    expect(await pack.take([packFile('fotos/playa.png', new File(['x'], 'playa.png'))], () => Promise.resolve(false), () => undefined)).toBe(false);
    expect(pack.news).toMatch(/no Audio or Rotulos/);
    expect(pack.busy).toBe(false);
  });
});

/** Un zip hecho a mano. */
function zipOf(files: readonly { name: string | Uint8Array; text: string; packed?: boolean; flags?: number; method?: number }[]): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [], index: Uint8Array[] = [];
  let at = 0;
  for (const { name, text, packed = false, flags = 1 << 11, method = packed ? 8 : 0 } of files) {
    const label = typeof name === 'string' ? new TextEncoder().encode(name) : name, raw = new TextEncoder().encode(text), body = packed ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, label.length, true);
    local.setUint16(28, 3, true);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(8, flags, true);
    entry.setUint16(10, method, true);
    entry.setUint32(20, body.length, true);
    entry.setUint32(24, raw.length, true);
    entry.setUint16(28, label.length, true);
    entry.setUint32(42, at, true);
    const file = [new Uint8Array(local.buffer), label, new Uint8Array(3), body];
    parts.push(...file);
    index.push(new Uint8Array(entry.buffer), label);
    at += file.reduce((n, { length }) => n + length, 0);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, index.reduce((n, { length }) => n + length, 0), true);
  end.setUint32(16, at, true);
  return Uint8Array.from([...parts, ...index, new Uint8Array(end.buffer), new TextEncoder().encode('comentario')].flatMap((part) => [...part]));
}

describe('el zip del pack', () => {
  it('saca los archivos, comprimidos o no, con sus carpetas y sus acentos', async () => {
    const files = await readZip(new Blob([zipOf([{ name: 'pack/', text: '' }, { name: 'pack/Rotulos/GO.png', text: 'dibujo' }, { name: 'pack/Audio/Music/12. Sector α.mp3', text: 'la '.repeat(500), packed: true }])]));
    expect(files.map(({ path, size }) => [placeOf(path), size])).toEqual([['rotulos/go.png', 6], ['audio/music/12. sector α.mp3', 1500]]);
    expect(await Promise.all(files.map(async ({ open }) => (await open()).text()))).toEqual(['dibujo', 'la '.repeat(500)]);
  });

  it('entiende los nombres de los programas antiguos', async () => {
    const [file] = await readZip(new Blob([zipOf([{ name: Uint8Array.from([0x53, 0x20, 0xe0, 0x2c, 0x20, 0xe1]), text: '', flags: 0 }])]));
    expect(file.path).toBe('S α, β');
  });

  it('dice por qué no vale uno', async () => {
    const good = zipOf([{ name: 'a.png', text: 'abc' }]);
    await expect(readZip(new Blob(['hola']))).rejects.toThrow(/not a zip/);
    await expect(readZip(new Blob([good.slice(0, 40)]))).rejects.toThrow(/not a zip/);
    await expect(readZip(new Blob([zipOf([{ name: 'a.png', text: 'abc', flags: 1 }])]))).rejects.toThrow(/password/);
    await expect(readZip(new Blob([zipOf([{ name: 'a.png', text: 'abc', method: 14 }])]))).rejects.toThrow(/normal zip/);
    const [broken] = await readZip(new Blob([zipOf([{ name: 'a.png', text: 'esto no va comprimido', method: 8 }])]));
    await expect(broken.open()).rejects.toThrow(/damaged/);
  });

  it('uno sin nada suyo se dice y no toca lo que hubiera', async () => {
    const pack = new Pack(true), said: string[] = [];
    expect(await pack.takeZip(new Blob([zipOf([{ name: 'fotos/playa.png', text: 'x' }])]), () => Promise.resolve(false), () => said.push(pack.news))).toBe(false);
    expect(said).toEqual(['Opening the zip…', expect.stringMatching(/no Audio or Rotulos/)]);
    expect(await pack.takeZip(new Blob(['x']), () => Promise.resolve(false), () => undefined)).toBe(false);
    expect([pack.news, pack.busy]).toEqual([expect.stringMatching(/not a zip/), false]);
  });
});
