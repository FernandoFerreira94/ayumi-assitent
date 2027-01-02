import type { Locale } from "./locales";

const WAIT_MS = 2500;

/**
 * Depois de salvar: o Next atualiza a página no idioma novo, mas um pedido feito com a tela ainda carregando pode
 * nunca ser aplicado. Se o idioma não aparecer, recarrega (o cookie já está gravado).
 */
export function ensureShown(locale: Locale) {
  setTimeout(() => {
    if (document.documentElement.lang !== locale) window.location.reload();
  }, WAIT_MS);
}
