/** Prefixo dos links que abrem o app da loja (mesmo esquema de handoff-core.APP_SCHEME, sem importar node:crypto). */
export const APP_LINK_PREFIX = "br.app.bubbly://";

/** Único link do app que leva a uma tela (toque no widget). `agenda.evil`, `auth?...` e qualquer outro esquema dão null. */
export function appPathFromLink(url: string): "/agenda" | null {
  return url === `${APP_LINK_PREFIX}agenda` ? "/agenda" : null;
}
