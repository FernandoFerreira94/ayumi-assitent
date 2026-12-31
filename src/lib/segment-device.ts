/**
 * Aparelho de barbearia: um cookie lembra se quem usa este celular/computador é de barbearia ou de salão.
 * Com "barbearia", o login mostra o Topete e o ícone de instalação (PWA) é o do Topete.
 * Quem grava: o site (página /barbearia e a chave Salão | Barbearia, no domínio .bubbly.app.br),
 * o proxy (?seg= nos links do site) e o app (segmentos do salão, na entrada e a cada abertura).
 */
export const SEG_COOKIE = "bubbly_seg";
export type DeviceSegment = "barbearia" | "salao";
export const SEG_MAX_AGE = 60 * 60 * 24 * 365;

export const isDeviceSegment = (v: unknown): v is DeviceSegment => v === "barbearia" || v === "salao";

/** Domínio do cookie: em bubbly.app.br vale para o site e o app juntos; fora dele (local, testes), só o host. */
export function segCookieDomain(host: string | null | undefined): string | undefined {
  const h = (host ?? "").split(":")[0]!.toLowerCase();
  return h === "bubbly.app.br" || h.endsWith(".bubbly.app.br") ? ".bubbly.app.br" : undefined;
}

/** Mascote do login e do ícone para o segmento do aparelho. */
export const loginMascot = (seg: string | null | undefined) => (seg === "barbearia" ? "topete" : "bolha");

/** Segmento do aparelho a partir dos segmentos do salão. */
export const segmentOf = (segments: readonly string[] | null | undefined): DeviceSegment =>
  segments?.includes("barbeiro") ? "barbearia" : "salao";

/** Grava no navegador (só no cliente). */
export function writeSegCookie(seg: DeviceSegment) {
  const domain = segCookieDomain(location.hostname);
  document.cookie = `${SEG_COOKIE}=${seg}; path=/; max-age=${SEG_MAX_AGE}; samesite=lax${domain ? `; domain=${domain}` : ""}${location.protocol === "https:" ? "; secure" : ""}`;
}

/**
 * Roda no <head> antes da pintura: aparelho de barbearia instala com o ícone e o manifesto do Topete
 * (iOS lê o apple-touch-icon na hora de "Adicionar à Tela de Início"; Chrome relê o manifesto quando o href muda).
 * No login, o tema do Topete já entra na primeira pintura: a abertura do app e o login são dele.
 * O Next pode inserir os links de metadados depois (streaming): um observador corrige os que chegarem até o load.
 */
export const segmentGate = `(function(){try{if(!/(?:^|; )${SEG_COOKIE}=barbearia(?:;|$)/.test(document.cookie))return;if(location.pathname.indexOf("/login")===0)document.documentElement.dataset.mascot="topete";var f=function(){document.querySelectorAll('link[rel="manifest"]').forEach(function(l){l.href="/manifest-barbearia.webmanifest"});document.querySelectorAll('link[rel="apple-touch-icon"]').forEach(function(l){l.href="/icons/apple-icon-topete.png"})};f();var o=new MutationObserver(f);o.observe(document.documentElement,{childList:true,subtree:true});addEventListener("load",function(){f();setTimeout(function(){o.disconnect()},3000)})}catch(e){}})()`;
