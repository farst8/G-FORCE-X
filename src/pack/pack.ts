import { ZipProblem, readZip } from './zip';

/**
 * El pack del jugador: su música, sus voces, sus dibujos y su cartucho, que el juego no trae. Hay dos formas de tenerlo:
 * - Con el juego abierto desde el disco, una carpeta `pack` junto a su index.html, que se lee sola.
 * - En cualquier sitio, un zip o una carpeta que el jugador elige una vez: el navegador guarda una copia. Lo elegido manda sobre la carpeta.
 * Nada de eso sale de su equipo.
 */
export interface PackFile {
  /** Dónde estaba, desde la carpeta elegida incluida: `FZeroX/Audio/Music/01. Title.mp3`. */
  readonly path: string;
  readonly size: number;
  /** Lo saca de donde esté, que puede ser un zip. */
  readonly open: () => Promise<File>;
}
export const packFile = (path: string, file: File): PackFile => ({ path, size: file.size, open: () => Promise.resolve(file) });

/** Lo que vale de cada carpeta. */
const SOUND = /\.mp3$/, PICTURE = /\.(png|jpe?g|webp)$/, CARTRIDGE = /\.(z64|n64|v64)$/, EXTRACT = 'pistas-originales.js';
/** El sonido del cartucho, en dos trozos (original/sound/soundRom.ts): dónde se guarda en el navegador, y el guion en que lo deja `jugar-con-nvidia.sh`. */
export const SOUND_FILES = {
  sounds: { place: 'cartucho/sonido', file: 'sonido-original.js', box: 'sonidoOriginal' },
  music: { place: 'cartucho/musica', file: 'musica-original.js', box: 'musicaOriginal' },
} as const;
const FROM_CARTRIDGE = 'cartucho/';
/** Carpetas que puede haber por encima de las que se buscan. Más adentro ya son copias u otras cosas. */
const DEEPEST = 2;
/** Lo mayor que se guarda de un archivo: el tema más largo ronda los doce megas. */
const BIGGEST = 40 << 20;

/** Una ruta, siempre escrita igual: los discos no se ponen de acuerdo ni en las mayúsculas ni en los acentos. */
const plain = (path: string): string => path.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Dónde va un archivo dentro del pack, o nada si no es de los suyos. */
export function placeOf(path: string): string | null {
  const steps = plain(path).split('/'), name = steps[steps.length - 1];
  for (let i = 0; i <= DEEPEST && i < steps.length - 1; i++) {
    const inside = steps.slice(i), [first] = inside;
    // También vale elegir directamente la carpeta de la música o la de las voces.
    if (i === 0 && (first === 'music' || first === 'voice')) inside.unshift('audio');
    const [top, folder] = inside, depth = inside.length;
    if (top === 'audio') return depth === 3 && (folder === 'music' || folder === 'voice') && SOUND.test(name) ? inside.join('/') : null;
    if (top === 'rotulos') return (depth === 2 || (depth === 3 && (folder === 'cifras' || folder === 'pilotos'))) && (PICTURE.test(name) || (folder === 'pilotos' && name === 'pilotos.js')) ? inside.join('/') : null;
  }
  return null;
}

/** La carpeta del pack, vista desde el juego. */
export const FOLDER = 'pack';
/** Con qué se nota que la carpeta está: el navegador no deja mirar qué hay en ella, solo pedir archivos por su nombre. */
const SIGNS_OF_LIFE = ['Rotulos/cifras/0.png', 'Rotulos/pilotos/1.webp', 'Rotulos/GO.png', 'Rotulos/G-Force-X Main.jpeg', 'Rotulos/Inicio menu.jpeg', 'Audio/Music/01. Title.mp3', 'Audio/Music/02. Menu.mp3', 'Audio/Voice/03. Three.mp3', EXTRACT];
const addressOf = (path: string): string => `${FOLDER}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** Se cumple si el archivo está en la carpeta, y falla si no. */
const found = (path: string): Promise<void> => new Promise((resolve, reject) => {
  const address = addressOf(path), missing = (): void => reject(new Error(path));
  if (SOUND.test(path)) {
    const sound = new Audio();
    sound.preload = 'metadata';
    sound.onloadedmetadata = () => resolve();
    sound.onerror = missing;
    sound.src = address;
  } else if (PICTURE.test(path)) {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = missing;
    image.src = address;
  } else {
    const script = document.createElement('script');
    script.dataset.optional = '';
    script.onload = () => { script.remove(); resolve(); };
    script.onerror = () => { script.remove(); missing(); };
    script.src = address;
    document.head.append(script);
  }
});
/** Con el juego abierto desde el disco no se puede leer un archivo de texto, pero sí cargar un guion. @param box la variable en la que deja lo suyo */
export const runScript = (url: string, box: string): Promise<unknown> => new Promise((done) => {
  const script = document.createElement('script'), page = globalThis as unknown as Record<string, unknown>;
  script.dataset.optional = '';
  script.onload = script.onerror = () => {
    script.remove();
    done(page[box]);
    delete page[box];
  };
  script.src = url;
  document.head.append(script);
});

const lookForFolder = (): Promise<boolean> => Promise.any(SIGNS_OF_LIFE.map(found)).then(() => true, () => false);

/** Lo que saca del cartucho `jugar-con-nvidia.sh`. */
export const isExtract = (path: string): boolean => plain(path).split('/').pop() === EXTRACT;
/** El cartucho, o lo que se haya sacado de él, si está suelto en la carpeta. */
export const isCartridge = (path: string): boolean => path.split('/').length <= DEEPEST + 1 && (CARTRIDGE.test(plain(path)) || isExtract(path));

/** ¿Es ese guion con el sonido del cartucho? */
export const isSoundFile = (path: string, file: string): boolean => path.split('/').length <= DEEPEST + 1 && plain(path).split('/').pop() === file;
const isAnySound = (path: string): boolean => Object.values(SOUND_FILES).some(({ file }) => isSoundFile(path, file));

/** Carpetas en las que se entra al soltar una encima, además de las dos primeras: así no se recorre un disco entero. */
const WANTED: ReadonlySet<string> = new Set(['audio', 'music', 'voice', 'rotulos', 'cifras', 'pilotos']);

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

const BASE = 'pack', STORE = 'files';
/** Ya se ha pedido que el pack se quede. */
const ASKED = 'pack-fijo';
/** Se ha quitado el pack, y el de la carpeta no se puede borrar desde aquí: se deja sin leer. */
const OFF = 'pack-apagado';
const done = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error('The browser storage failed'));
});
/** Espera a que lo pedido esté escrito de verdad: que se acepte no basta, y si la página se vuelve a abrir antes, se pierde. */
const settled = (work: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  work.oncomplete = () => resolve();
  work.onerror = work.onabort = () => reject(work.error ?? new Error('The browser storage failed'));
});
function openBase(): Promise<IDBDatabase> {
  const request = indexedDB.open(BASE, 1);
  request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
  return done(request);
}

export class Pack {
  /** Cómo va la copia, o por qué no ha podido ser. */
  news = '';
  busy = false;
  /** Hay una carpeta junto al juego, y se está usando. */
  folder = false;
  /** Lo guardado: su sitio en el pack, y la dirección con la que lo pide el navegador. */
  private readonly held = new Map<string, { readonly blob: Blob; readonly url: string }>();

  /** @param served el juego viene de una web, y no del disco */
  constructor(readonly served = /^https?:$/.test(globalThis.location?.protocol ?? '')) {}

  /** Lo guardado en el navegador con ese nombre, si lo hay. */
  kept(path: string): Blob | null { return this.held.get(plain(path))?.blob ?? null; }

  /** La carpeta de al lado está quitada a propósito. */
  get off(): boolean {
    try { return !this.served && localStorage.getItem(OFF) !== null; } catch { return false; }
  }

  /** La dirección de un archivo, o nada si se sabe que no está. @param path como `Audio/Music/01. Title.mp3` */
  url(path: string): string | null {
    return this.held.get(plain(path))?.url ?? (this.folder ? addressOf(path) : null);
  }

  /** Busca lo guardado la otra vez y, en el disco, la carpeta. Hay que esperarlo antes de pedir nada. */
  async open(look = lookForFolder): Promise<void> {
    const [folder] = await Promise.all([this.served || this.off ? false : look(), this.recall()]);
    this.folder = folder;
  }

  private async recall(): Promise<void> {
    try {
      const base = await openBase(), files = base.transaction(STORE).objectStore(STORE), [keys, blobs] = await Promise.all([done(files.getAllKeys()), done<Blob[]>(files.getAll())]);
      keys.forEach((key, i) => this.held.set(String(key), { blob: blobs[i], url: URL.createObjectURL(blobs[i]) }));
      base.close();
      if (keys.length > 0) this.settle();
    } catch (error) { console.warn('Your pack could not be opened:', error); }
  }

  /** Pide al navegador que no lo borre cuando ande justo de sitio. Firefox se lo pregunta al jugador: se hace una sola vez, y sin esperar la respuesta. */
  private settle(): void {
    try {
      if (localStorage.getItem(ASKED)) return;
      localStorage.setItem(ASKED, 'si');
      navigator.storage?.persist?.().catch(() => undefined);
    } catch { /* Sin almacenamiento no hay pack que guardar. */ }
  }

  /** Qué hay, en una frase; vacía si no hay nada. @param courses pistas sacadas del cartucho, que se guardan aparte; @param sound también se ha cargado su sonido */
  describe(courses: number, sound = false): string {
    const many = (folder: string): number => [...this.held.keys()].filter((path) => path.startsWith(folder) && !path.endsWith('.js')).length;
    const parts = [[many('audio/music/'), 'song'], [many('audio/voice/'), 'voice'], [many('rotulos/'), 'picture'], [courses, 'original course']] as const;
    return [...(this.folder ? ['The pack folder'] : []), ...parts.filter(([n]) => n > 0).map(([n, one]) => count(n, one)), ...(sound ? ['cartridge sound'] : [])].join(', ');
  }

  /**
   * Guarda en el navegador lo que valga de lo elegido.
   * @param whole es un pack entero, y sustituye al que hubiera; si no, se junta con él
   * @param readCourses saca las pistas del cartucho, si lo hay entre los archivos
   * @param changed hay algo nuevo que contar
   * @returns si hay que volver a abrir el juego para que se note
   */
  async take(files: readonly PackFile[], readCourses: (files: readonly PackFile[]) => Promise<boolean>, changed: () => void, whole = false): Promise<boolean> {
    if (this.busy) return false;
    const chosen = files.flatMap(({ path, size, open }) => { const place = placeOf(path); return place && size <= BIGGEST ? [{ place, open }] : []; });
    const tell = (news: string): void => { this.news = news; changed(); };
    this.busy = true;
    let kept = 0;
    try {
      const courses = await readCourses(files);
      if (chosen.length === 0 && !courses) {
        tell('There is no Audio or Rotulos folder in there, nor a cartridge file');
        return false;
      }
      if (chosen.length > 0) {
        const base = await openBase();
        try {
          // De uno en uno: así se puede contar cómo va, y si se acaba el sitio queda lo anterior.
          for (const { place, open } of chosen) {
            tell(`Copying ${kept + 1} of ${chosen.length}…`);
            const file = await open();
            const work = base.transaction(STORE, 'readwrite');
            work.objectStore(STORE).put(file, place);
            await settled(work);
            kept++;
          }
          if (whole) {
            const wanted = new Set(chosen.map(({ place }) => place)), store = base.transaction(STORE, 'readwrite').objectStore(STORE);
            for (const key of await done(store.getAllKeys())) if (!wanted.has(String(key)) && !String(key).startsWith(FROM_CARTRIDGE)) await done(store.delete(key));
          }
        } finally { base.close(); }
      }
      return true;
    } catch (error) {
      console.error('The pack could not be kept:', error);
      tell(error instanceof ZipProblem ? error.message : error instanceof DOMException && error.name === 'QuotaExceededError' ? `There is only room for ${count(kept, 'file')}: free some disk space and try again` : 'This browser would not keep the files. A private window will not');
      return false;
    } finally { this.busy = false; }
  }

  /** Lo mismo con un zip, que es siempre un pack entero. */
  async takeZip(zip: Blob, readCourses: (files: readonly PackFile[]) => Promise<boolean>, changed: () => void): Promise<boolean> {
    if (this.busy) return false;
    this.news = 'Opening the zip…';
    changed();
    let files: readonly PackFile[];
    try { files = await readZip(zip); } catch (error) {
      console.error('The zip could not be read:', error);
      this.news = error instanceof ZipProblem ? error.message : 'That file could not be read';
      changed();
      return false;
    }
    return this.take(files, readCourses, changed, true);
  }

  /** Guarda algo sacado del cartucho, o lo borra. No espera a que se vuelva a abrir el juego. */
  async keep(place: string, blob: Blob | null): Promise<void> {
    const old = this.held.get(place);
    if (old) URL.revokeObjectURL(old.url);
    this.held.delete(place);
    if (blob) this.held.set(place, { blob, url: URL.createObjectURL(blob) });
    const base = await openBase();
    try {
      const work = base.transaction(STORE, 'readwrite'), store = work.objectStore(STORE);
      if (blob) store.put(blob, place);
      else store.delete(place);
      await settled(work);
    } finally { base.close(); }
  }

  /** Vuelve a leer la carpeta de al lado, desde la próxima vez que se abra el juego. */
  allowFolder(): void {
    try { localStorage.removeItem(OFF); } catch { /* Sin almacenamiento nunca se quitó. */ }
  }

  /** Borra del navegador la copia y deja sin leer la carpeta. Lo que haya en el disco no se toca. */
  async forget(): Promise<void> {
    const base = await openBase();
    try { await done(base.transaction(STORE, 'readwrite').objectStore(STORE).clear()); } finally { base.close(); }
    for (const { url } of this.held.values()) URL.revokeObjectURL(url);
    this.held.clear();
    if (this.folder) localStorage.setItem(OFF, 'si');
    this.folder = false;
  }
}

/** El de este juego: solo hay uno, y lo consultan la música, los rótulos y la portada. */
export const pack = new Pack();

/**
 * La ruta que tendría un archivo suelto si viniera en su carpeta. Hay navegadores de teléfono que solo dejan elegir archivos, y no dicen de dónde salen.
 * @param voices nombres de las grabaciones que son voces: las demás son música
 */
export function homeOf(name: string, voices: readonly string[]): string {
  const known = plain(name);
  if (PICTURE.test(known)) return `Rotulos/${name}`;
  if (!SOUND.test(known)) return name;
  return `Audio/${voices.some((voice) => plain(`${voice}.mp3`) === known) ? 'Voice' : 'Music'}/${name}`;
}

/** Deja elegir archivos sueltos, de varios en varios. @param home su ruta en el pack. @returns falso, como `chooseFolder` */
export function chooseFiles(home: (name: string) => string, chosen: (files: readonly PackFile[]) => void): boolean {
  if (navigator.userActivation?.isActive === false) return false;
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
  input.addEventListener('change', () => chosen([...input.files ?? []].map((file) => packFile(home(file.name), file))));
  input.click();
  return true;
}

/** Deja elegir una carpeta. @returns falso si el navegador no lo permite ahora mismo: solo lo hace con el ratón o el teclado */
export function chooseFolder(chosen: (files: readonly PackFile[]) => void): boolean {
  if (navigator.userActivation?.isActive === false) return false;
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, webkitdirectory: true });
  input.addEventListener('change', () => chosen([...input.files ?? []].map((file) => packFile(file.webkitRelativePath || file.name, file))));
  input.click();
  return true;
}

/** Deja elegir un zip. @returns falso, como `chooseFolder` */
export function chooseZip(chosen: (zip: File) => void): boolean {
  if (navigator.userActivation?.isActive === false) return false;
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip,application/zip' });
  input.addEventListener('change', () => { if (input.files?.[0]) chosen(input.files[0]); });
  input.click();
  return true;
}

/** El zip que se haya soltado encima, si lo hay. Hay que llamarla en el mismo instante en que se suelta. */
export const droppedZip = (items: DataTransferItemList): File | null => [...items].map((item) => item.getAsFile()).find((file) => file && /\.zip$/i.test(file.name)) ?? null;

/** Los archivos de lo que se haya soltado encima, carpetas incluidas. Hay que llamarla en el mismo instante en que se sueltan. */
export async function readDropped(items: DataTransferItemList): Promise<PackFile[]> {
  const entries = [...items].flatMap((item) => item.webkitGetAsEntry() ?? []), found: PackFile[] = [];
  const walk = async (entry: FileSystemEntry, depth: number): Promise<void> => {
    if (entry.isFile) {
      const path = entry.fullPath.slice(1), read = entry as FileSystemFileEntry;
      if (placeOf(path) || isCartridge(path) || isAnySound(path)) found.push(packFile(path, await new Promise<File>((resolve, reject) => { read.file(resolve, reject); })));
      return;
    }
    if (depth > 1 && !WANTED.has(plain(entry.name))) return;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // Las da por tandas, y una vacía es que no hay más.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((resolve, reject) => { reader.readEntries(resolve, reject); });
      if (some.length === 0) return;
      for (const one of some) await walk(one, depth + 1);
    }
  };
  for (const entry of entries) await walk(entry, 0);
  return found;
}
