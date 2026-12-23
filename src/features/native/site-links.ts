import { SITE_URL } from "@/lib/legal";

/** Endereço do site público (privacidade, termos), que dentro do app abre por cima dele; null para qualquer outro link. */
export function siteUrlToOverlay(href: string): string | null {
  try {
    const url = new URL(href);
    return url.origin === SITE_URL ? url.href : null;
  } catch {
    return null;
  }
}
