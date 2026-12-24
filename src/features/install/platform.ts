/** Qual passo a passo mostrar: cada sistema instala o PWA por um caminho diferente. */
export type InstallPlatform = "ios" | "android" | "other";

/**
 * O iPadOS se apresenta como Mac; o que entrega é ter toque, que nenhum Mac tem.
 * Recebe os dados do navegador em vez de ler `navigator`, para dar para testar.
 */
export function detectPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "other";
}

/**
 * Aberto pelo app da loja (casca Capacitor em mobile/): o capacitor.config.json acrescenta "BubblyApp/<versão>"
 * ao user agent. Lá o app já está instalado, então não se ensina a instalar o PWA.
 */
export function isNativeShell(userAgent: string): boolean {
  return /\bBubblyApp\//.test(userAgent);
}

/**
 * App da loja em iPhone ou iPad (que se diz Mac). Lá não aparece preço do Bubbly nem convite a assinar: a Apple não
 * deixa vender assinatura fora do pagamento dela. No Android e no navegador nada muda.
 */
export function isIosStoreApp(userAgent: string): boolean {
  return isNativeShell(userAgent) && !/Android/.test(userAgent);
}

/** Navegador de dentro de outro app (Instagram, Facebook, TikTok...): não instala o PWA, é preciso abrir no navegador de verdade. */
export function isInAppBrowser(userAgent: string): boolean {
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|LinkedInApp|Twitter|MicroMessenger|; wv\)/i.test(userAgent);
}
