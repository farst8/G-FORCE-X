import type { PackFile } from './pack';

/**
 * Lector de archivos .zip para el pack. Solo se mira el índice, que va al final, y cada archivo se saca cuando se pide: así un pack de cientos de
 * megas no pasa entero por la memoria. Descomprimir lo hace el propio navegador.
 */
const END = 0x06054b50, ENTRY = 0x02014b50, LOCAL = 0x04034b50;
const END_BYTES = 22, ENTRY_BYTES = 46, LOCAL_BYTES = 30, LONGEST_COMMENT = 0xffff;
/** Lo que se pone en un campo cuando el valor no cabe y va aparte: los zip de más de cuatro gigas. */
const TOO_BIG = 0xffffffff;
const STORED = 0, DEFLATED = 8;
const ENCRYPTED = 1, UTF8 = 1 << 11;

/** Por qué no vale un zip, en una frase para la pantalla. */
export class ZipProblem extends Error {}

const view = async (blob: Blob): Promise<DataView> => new DataView(await blob.arrayBuffer());

/** Los programas antiguos no escriben los nombres en UTF-8, sino con la tabla de MS-DOS. De ella solo hacen falta dos letras griegas, las de «Sector α, Sector β». */
function nameOf(bytes: Uint8Array, marked: boolean): string {
  try { return new TextDecoder('utf-8', { fatal: !marked }).decode(bytes); } catch {
    return Array.from(bytes, (byte) => (byte === 0xe0 ? 'α' : byte === 0xe1 ? 'β' : String.fromCharCode(byte))).join('');
  }
}

interface Entry { readonly path: string; readonly method: number; readonly packed: number; readonly size: number; readonly at: number }

async function open(zip: Blob, { path, method, packed, size, at }: Entry): Promise<File> {
  const head = await view(zip.slice(at, at + LOCAL_BYTES));
  if (head.byteLength < LOCAL_BYTES || head.getUint32(0, true) !== LOCAL) throw new ZipProblem('That zip is damaged');
  const from = at + LOCAL_BYTES + head.getUint16(26, true) + head.getUint16(28, true), body = zip.slice(from, from + packed), name = path.split('/').pop() ?? path;
  let content = body;
  if (method === DEFLATED) {
    if (typeof DecompressionStream === 'undefined') throw new ZipProblem('This browser cannot open zips: unzip it and choose the folder');
    try { content = await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); } catch { throw new ZipProblem('That zip is damaged'); }
  }
  if (content.size !== size) throw new ZipProblem('That zip is damaged');
  return new File([content], name);
}

/** Lo que hay dentro de un zip. @throws ZipProblem si no se puede leer */
export async function readZip(zip: Blob): Promise<PackFile[]> {
  const tail = await view(zip.slice(Math.max(0, zip.size - END_BYTES - LONGEST_COMMENT)));
  let end = tail.byteLength - END_BYTES;
  while (end >= 0 && tail.getUint32(end, true) !== END) end--;
  if (end < 0) throw new ZipProblem('That is not a zip, or it is incomplete');
  const count = tail.getUint16(end + 10, true), length = tail.getUint32(end + 12, true), from = tail.getUint32(end + 16, true);
  if (from === TOO_BIG || length === TOO_BIG) throw new ZipProblem('That zip is too big: unzip it and choose the folder');
  const index = await view(zip.slice(from, from + length)), files: PackFile[] = [];
  for (let i = 0, at = 0; i < count; i++) {
    if (at + ENTRY_BYTES > index.byteLength || index.getUint32(at, true) !== ENTRY) throw new ZipProblem('That zip is damaged');
    const flags = index.getUint16(at + 8, true), named = index.getUint16(at + 28, true);
    const path = nameOf(new Uint8Array(index.buffer, at + ENTRY_BYTES, named), (flags & UTF8) !== 0).replaceAll('\\', '/');
    const entry: Entry = { path, method: index.getUint16(at + 10, true), packed: index.getUint32(at + 20, true), size: index.getUint32(at + 24, true), at: index.getUint32(at + 42, true) };
    at += ENTRY_BYTES + named + index.getUint16(at + 30, true) + index.getUint16(at + 32, true);
    if (path.endsWith('/')) continue;
    if (flags & ENCRYPTED) throw new ZipProblem('That zip has a password: unzip it and choose the folder');
    if (entry.method !== STORED && entry.method !== DEFLATED) throw new ZipProblem('That zip is packed in a way browsers cannot open: make it again as a normal zip');
    files.push({ path, size: entry.size, open: () => open(zip, entry) });
  }
  return files;
}
