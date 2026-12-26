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

/**
 * `agenda` (widget): já estar no Painel basta, sem recarregar nem perder o dia ou o atendimento abertos.
 * `novo` (Siri): precisa do `?novo=1` no endereço para a folha abrir.
 */
export function needsNavigation(
  path: NonNullable<ReturnType<typeof appPathFromLink>>,
  here: { pathname: string; search: string },
): boolean {
  return path !== (path.includes("?") ? here.pathname + here.search : here.pathname);
}
