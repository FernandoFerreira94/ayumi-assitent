import "server-only";
import { getDb } from "@/db/client";
import { readToken } from "@/features/google/token-crypto";
import { loadWaTenant } from "@/features/messaging/provider";
import type { ProofFile } from "./read";

/** Comprovante maior que isso não é guardado nem lido (foto de celular comum fica bem abaixo). */
export const MAX_PROOF_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

/**
 * Baixa a foto/PDF de uma mensagem recebida pela Evolution (o webhook vem sem a mídia: `base64: false`).
 * `null` em qualquer falha: a profissional confere pela conversa.
 */
export async function fetchEvolutionMedia(
  instance: string,
  messageId: string,
  env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<ProofFile | null> {
  const { EVOLUTION_URL, EVOLUTION_API_KEY } = env;
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return null;
  try {
    const res = await fetchImpl(
      `${EVOLUTION_URL.replace(/\/$/, "")}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: EVOLUTION_API_KEY },
        body: JSON.stringify({ message: { key: { id: messageId } }, convertToMp4: false }),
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
    // O token só vai para https (a URL vem da resposta da Meta)
    if (typeof info.url !== "string" || !info.url.startsWith("https://")) return null;
    if (typeof info.file_size === "number" && info.file_size > MAX_PROOF_BYTES) return null;
    const res = await fetchImpl(info.url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (!data.length || data.length > MAX_PROOF_BYTES) return null;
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
