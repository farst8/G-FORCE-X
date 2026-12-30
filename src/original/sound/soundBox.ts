import type { Rendered, Shelf } from './score';
import { Jukebox } from './score';
import { refined } from './doubled';
import type { Chunk } from './soundRom';
import { SoundRom } from './soundRom';

/** El cartucho abierto: se le dan los trozos que haya y devuelve sonidos listos para sonar. */
export class SoundBox {
  private readonly rom = new SoundRom();
  private readonly jukebox = new Jukebox(this.rom);

  /** @param data el trozo tal cual, o en base64, que es como llega de un guion. @returns falso si no vale */
  add(chunk: Chunk, data: ArrayBuffer | string): boolean {
    try {
      return this.rom.add(chunk, typeof data === 'string' ? Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)) : new Uint8Array(data));
    } catch { return false; }
  }

  render(shelf: Shelf, id: number): Rendered | null {
    const sound = this.jukebox.render(shelf, id);
    this.jukebox.rest();
    return sound && refined(sound);
  }
}

export type Ask = { readonly id: number } & ({ readonly chunk: Chunk; readonly data: ArrayBuffer | string } | { readonly shelf: Shelf; readonly number: number });
export type Answer = { readonly id: number; readonly added: boolean } | { readonly id: number; readonly sound: Rendered | null };
