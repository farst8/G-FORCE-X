import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Huella de todo el código: dos juegos con la misma dan exactamente la misma carrera, que es lo que hace falta para correr a distancia. */
function buildId(folder: string): string {
  const hash = createHash('sha256');
  for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) if (/\.(ts|css|html)$/.test(name)) hash.update(name).update(readFileSync(join(folder, name)));
  return hash.digest('hex').slice(0, 6).toUpperCase();
}

/** El archivo del juego, con su título. En la web lo copia web/prepara.mjs como play/index.html, que es lo que sirve una página. */
const GAME = 'G-FORCE X.html';
const named: Plugin = {
  name: 'game-name', enforce: 'post',
  generateBundle(_, bundle) { bundle['index.html'].fileName = GAME; },
};

// La plantilla vive en src/ y el juego compilado, en un único archivo, sale en la raíz: es siempre el que se puede abrir.
export default defineConfig({
  root: 'src',
  base: './',
  define: { __BUILD__: JSON.stringify(buildId(join(import.meta.dirname, 'src'))) },
  build: { outDir: '..', emptyOutDir: false },
  plugins: [viteSingleFile(), named],
  // Solo para las pruebas: el puente usa algo que nada más existe en Cloudflare, y el juego no lo toca.
  resolve: { alias: { 'cloudflare:workers': join(import.meta.dirname, 'tests/cloudflareWorkers.ts') } },
});
