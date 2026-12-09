import "server-only";
import { getDb } from "@/db/client";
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

/** Mídia do salão: só a Evolution entrega o arquivo por aqui (Meta ainda não); null se o salão não for dela. */
export async function fetchMedia(tenantId: string, messageId: string): Promise<ProofFile | null> {
  const t = await loadWaTenant(getDb(), tenantId);
  if (!t || t.provider !== "evolution" || !t.instance) return null;
  return fetchEvolutionMedia(t.instance, messageId);
}
