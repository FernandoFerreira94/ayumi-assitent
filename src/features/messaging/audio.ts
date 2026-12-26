import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { messages } from "@/db/schema";
import { fetchEvolutionMedia } from "@/features/deposit-proofs/media";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import type { Actor } from "@/features/team/permissions";
import { loadWaTenant } from "./provider";
import { playableAudio } from "./store";

/** Só o que o navegador toca; qualquer outra coisa não sai do servidor. */
const AUDIO_TYPES = new Set(["audio/mp4", "audio/mpeg", "audio/aac", "audio/ogg", "audio/webm", "audio/wav"]);

/** Código do áudio no WhatsApp, se a mensagem é um áudio de uma cliente que o login vê; senão `null`. */
export async function audioMessage(tx: Tx, me: Actor, id: string): Promise<string | null> {
  const [m] = await tx
    .select({ clientId: messages.clientId, externalId: messages.externalId })
    .from(messages)
    .where(and(eq(messages.id, id), playableAudio));
  if (!m?.clientId || !m.externalId) return null;
  return (await inClientScope(tx, m.clientId, await scopeFor(tx, me))) ? m.externalId : null;
}

/** Baixa o som do WhatsApp do salão, na hora. Não é guardado no Bubbly: apagado lá, não toca mais aqui. */
export async function downloadAudio(tenantId: string, externalId: string) {
  const wa = await loadWaTenant(getDb(), tenantId);
  if (wa?.provider !== "evolution" || !wa.instance) return null;
  const file = await fetchEvolutionMedia(wa.instance, externalId, process.env, fetch, true);
  const mime = file?.mime.split(";")[0].trim().toLowerCase();
  return file && mime && AUDIO_TYPES.has(mime) ? { mime, data: file.data } : null;
}
