import type { Answer, Ask } from './soundBox';
import { SoundBox } from './soundBox';

/** El cartucho se abre en otro hilo: descomprimir un tema no le quita ni un fotograma al juego. */
const box = new SoundBox();
self.onmessage = ({ data: ask }: MessageEvent<Ask>) => {
  if ('chunk' in ask) {
    self.postMessage({ id: ask.id, added: box.add(ask.chunk, ask.data) } satisfies Answer);
    return;
  }
  const sound = box.render(ask.shelf, ask.number);
  // Se manda una copia si lo calculado apunta a una parte de algo mayor.
  const own = sound && sound.samples.length * 4 < sound.samples.buffer.byteLength ? { ...sound, samples: sound.samples.slice() } : sound;
  self.postMessage({ id: ask.id, sound: own } satisfies Answer, { transfer: own ? [own.samples.buffer] : [] });
};
// El que lo ha pedido espera a esto: si no llega, es que el navegador no deja.
self.postMessage({ id: 0, added: true } satisfies Answer);
