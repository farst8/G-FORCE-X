import { romSound } from '../audio/romSound';
import type { Source } from '../original/cartridge';
import type { Chunk } from '../original/sound/soundRom';
import { CHUNKS, chunkBytes, cutChunk } from '../original/sound/soundRom';
import type { PackFile } from '../pack/pack';
import { SOUND_FILES, isCartridge, isExtract, isSoundFile, pack } from '../pack/pack';
import { hasOriginals } from './originalOptions';

/** El sonido del cartucho va ligado a sus pistas, como lo demás que tiene suyo: con ellas se carga, y al olvidarlas se borra. */
export function openSound(): void { if (hasOriginals()) romSound.open(); }

/** Está cargado y se puede elegir. */
export const hasSound = (): boolean => hasOriginals() && romSound.ready;

/** Un guion de los que hace el lanzador, leído como texto: no se ejecuta. */
function readScript(text: string, box: string, bytes: number): Blob | null {
  const [, data] = new RegExp(`${box}="([A-Za-z0-9+/=]+)"`).exec(text) ?? [];
  if (!data) return null;
  const raw = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
  return raw.length === bytes ? new Blob([raw]) : null;
}

async function store(chunk: Chunk, blob: Blob | null): Promise<boolean> {
  if (blob) await pack.keep(SOUND_FILES[chunk].place, blob);
  return blob !== null;
}

/** Guarda en el navegador el sonido de un cartucho. Si no cabe o no está entero, se juega sin él: las pistas no dependen de esto. */
export async function keepSound(file: Source): Promise<void> {
  try { for (const chunk of CHUNKS) await store(chunk, await cutChunk(file, chunk)); } catch (error) { console.warn('The sound of the cartridge could not be kept:', error); }
}

/** El sonido del cartucho que haya entre lo elegido, o de lo que se haya sacado de él. @returns falso si no hay nada */
export async function importSound(files: readonly PackFile[]): Promise<boolean> {
  let some = false;
  for (const chunk of CHUNKS) {
    try {
      const { file: name, box } = SOUND_FILES[chunk], script = files.find(({ path }) => isSoundFile(path, name));
      if (script && await store(chunk, readScript(await (await script.open()).text(), box, chunkBytes(chunk)))) { some = true; continue; }
      for (const { path, open } of files) {
        if (!isCartridge(path) || isExtract(path) || !await store(chunk, await cutChunk(await open(), chunk))) continue;
        some = true;
        break;
      }
    } catch (error) { console.warn('The sound of the cartridge could not be kept:', error); }
  }
  return some;
}

export function forgetSound(): void {
  romSound.close();
  for (const { place } of Object.values(SOUND_FILES)) pack.keep(place, null).catch((error: unknown) => console.warn('The sound of the cartridge could not be deleted:', error));
}
