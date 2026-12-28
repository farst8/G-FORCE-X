/** El puente va en JavaScript (se sube tal cual a Cloudflare): esto dice qué usan de él las pruebas. */
declare module '*/bridge/src/party.js' {
  export const SEATS: number;
  export class Party {
    constructor(ctx: unknown, env: unknown);
    readonly heats: ReadonlyMap<number, unknown>;
    fetch(request: { readonly url: string }): Promise<unknown>;
    webSocketMessage(from: unknown, message: string | ArrayBuffer): void;
    webSocketClose(socket: unknown): void;
  }
}
declare module '*/bridge/src/referee.js' {
  export const GRACE: number;
  export const SILENT_MS: number;
  export class Referee {
    constructor(round: number, players: number);
    readonly closed: number;
    readonly logs: readonly (readonly number[])[];
    readonly astray: number[];
    hear(player: number, data: ArrayBuffer, now: number): boolean;
    close(now: number): void;
  }
}
