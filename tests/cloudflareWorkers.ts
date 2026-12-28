/** Lo que Cloudflare pone al arrancar el puente y fuera de allí no existe: en las pruebas, `cloudflare:workers` es esto (vite.config.ts). */
export class DurableObject {
  constructor(readonly ctx: unknown, readonly env: unknown) {}
}
