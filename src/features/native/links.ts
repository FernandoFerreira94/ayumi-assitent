/** Prefixo dos links que abrem o app da loja (mesmo esquema de handoff-core.APP_SCHEME, sem importar node:crypto). */
export const APP_LINK_PREFIX = "br.app.bubbly://";

/**
 * Únicos links do app que levam a uma tela: `agenda` (toque no widget) e `novo` (Siri). `agenda.evil`, `novo?x=1`,
 * `auth?...` e qualquer outro esquema dão null.
 */
export function appPathFromLink(url: string): "/agenda" | "/agenda?novo=1" | null {
  if (url === `${APP_LINK_PREFIX}agenda`) return "/agenda";
  return url === `${APP_LINK_PREFIX}novo` ? "/agenda?novo=1" : null;
}
