import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Link curto do mapa que vai no {mapa}: <app>/mapa/<token>. A página mostra a prévia com o nome e o endereço do
 * estúdio (no lugar do mapa genérico do google.com) e leva a cliente ao Google Maps. O token é só o id do estúdio +
 * assinatura: sem o BETTER_AUTH_SECRET não dá para montar o link de outro estúdio, e trocar o endereço em Meu perfil
 * já vale para os links enviados antes.
 */
const SIG_BYTES = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sign = (id: Buffer, secret: string) =>
  createHmac("sha256", secret).update("studio-map:").update(id).digest().subarray(0, SIG_BYTES);

export function mapToken(tenantId: string, env = process.env): string | null {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || !UUID.test(tenantId)) return null;
  const id = Buffer.from(tenantId.replace(/-/g, ""), "hex");
  return Buffer.concat([id, sign(id, secret)]).toString("base64url");
}

/** Id do estúdio, ou null se a assinatura não bate (a rota responde igual para todo token inválido). */
export function readMapToken(token: string, env = process.env): string | null {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length !== 16 + SIG_BYTES) return null;
  const id = raw.subarray(0, 16);
  if (!timingSafeEqual(raw.subarray(16), sign(id, secret))) return null;
  const h = id.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** URL pública do mapa do estúdio; null sem URL pública ou segredo (a mensagem usa o link do Google). */
export function mapLinkUrl(tenantId: string, env = process.env): string | null {
  const base = env.BETTER_AUTH_URL?.replace(/\/$/, "");
  const t = mapToken(tenantId, env);
  return base && t ? `${base}/mapa/${t}` : null;
}
