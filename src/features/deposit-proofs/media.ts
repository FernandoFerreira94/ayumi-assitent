import "server-only";
import { getDb } from "@/db/client";
import { readToken } from "@/features/google/token-crypto";
import { loadWaTenant } from "@/features/messaging/provider";
import type { ProofFile } from "./read";

/** Comprovante maior que isso não é guardado nem lido (foto de celular comum fica bem abaixo). */
export const MAX_PROOF_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

/**
 * Baixa a mídia de uma mensagem recebida pela Evolution (o webhook vem sem ela: `base64: false`).
 * `mp4`: áudio convertido, porque o iPhone não toca o formato do WhatsApp (ogg).
 * `null` em qualquer falha: a profissional confere pela conversa.
 */
export async function fetchEvolutionMedia(
  instance: string,
  messageId: string,
  env = process.env,
  fetchImpl: typeof fetch = fetch,
  mp4 = false,
): Promise<ProofFile | null> {
  const { EVOLUTION_URL, EVOLUTION_API_KEY } = env;
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return null;
  try {
    const res = await fetchImpl(
      `${EVOLUTION_URL.replace(/\/$/, "")}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: EVOLUTION_API_KEY },
        body: JSON.stringify({ message: { key: { id: messageId } }, convertToMp4: mp4 }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { base64?: unknown; mimetype?: unknown };
    if (typeof body.base64 !== "string" || !body.base64) return null;
    const data = Buffer.from(body.base64, "base64");
    if (!data.length || data.length > MAX_PROOF_BYTES) return null;
    return { mime: typeof body.mimetype === "string" ? body.mimetype : "application/octet-stream", data };
  } catch {
    return null;
  }
}

/** Domínios que servem mídia da Meta (aceita o domínio exato e qualquer subdomínio). */
const META_MEDIA_HOST_SUFFIXES = [".fbsbx.com", ".facebook.com", ".fbcdn.net", ".whatsapp.net"];

function isMetaMediaUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return META_MEDIA_HOST_SUFFIXES.some((s) => host.endsWith(s) || host === s.slice(1));
}

/** Lê o corpo em stream e desiste (cancelando o download) ao passar do limite; null = passou do limite. */
async function readLimited(res: Response, max: number): Promise<Buffer | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Baixa a mídia de uma mensagem recebida pela Meta: `GET /{media-id}` devolve a URL (vale ~5 min) e o download dela
 * exige o mesmo Bearer. `null` em qualquer falha: a profissional confere pela conversa.
 */
export async function fetchMetaMedia(
  cfg: { graphVersion: string; accessToken: string },
  mediaId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ProofFile | null> {
  const headers = { Authorization: `Bearer ${cfg.accessToken}` };
  try {
    const meta = await fetchImpl(`https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(mediaId)}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!meta.ok) return null;
    const info = (await meta.json()) as { url?: unknown; mime_type?: unknown; file_size?: unknown };
    // O Bearer só vai para um host da Meta (a URL vem da resposta, que não é confiável por si só)
    if (typeof info.url !== "string" || !isMetaMediaUrl(info.url)) return null;
    if (typeof info.file_size === "number" && info.file_size > MAX_PROOF_BYTES) return null;
    // redirect "error": um 3xx não leva o Bearer para outro host
    const res = await fetchImpl(info.url, { headers, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_PROOF_BYTES) return null;
    const data = await readLimited(res, MAX_PROOF_BYTES);
    if (!data || !data.length) return null;
    return { mime: typeof info.mime_type === "string" ? info.mime_type : "application/octet-stream", data };
  } catch {
    return null;
  }
}

/** Mídia do salão, pelo provedor dele; null se não houver como baixar (sem conexão, flag desligada, falha). */
export async function fetchMedia(tenantId: string, messageId: string, env = process.env): Promise<ProofFile | null> {
  const t = await loadWaTenant(getDb(), tenantId);
  if (!t) return null;
  if (t.provider === "meta") {
    if (env.WHATSAPP_META_ENABLED !== "1" || !env.META_GRAPH_VERSION || !t.meta) return null;
    const accessToken = await readToken(t.meta.accessToken).catch(() => null);
    return accessToken ? fetchMetaMedia({ graphVersion: env.META_GRAPH_VERSION, accessToken }, messageId) : null;
  }
  return t.instance ? fetchEvolutionMedia(t.instance, messageId) : null;
}
