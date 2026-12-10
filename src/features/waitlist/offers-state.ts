import "server-only";
import { and, desc, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { waitlistOffers } from "@/db/schema";
import { offerKey } from "@/features/notifications/core";
import type { OfferStage } from "./answer-rules";
import type { WaitlistOpening } from "./rules";

/**
 * Situação da oferta pelo WhatsApp da 1ª da fila de cada horário que abriu (chave `offerKey`): a mais recente que não
 * seja só o aviso antigo ('notified'). `at` é quando a pergunta saiu (ISO).
 */
export async function loadOpeningOffers(tx: Tx, openings: WaitlistOpening[]): Promise<Map<string, { stage: OfferStage; at: string }>> {
  const out = new Map<string, { stage: OfferStage; at: string }>();
  const ids = [...new Set(openings.flatMap((o) => (o.entries[0] ? [o.entries[0].id] : [])))];
  if (ids.length === 0) return out;
  const rows = await tx
    .select()
    .from(waitlistOffers)
    .where(and(inArray(waitlistOffers.entryId, ids), ne(waitlistOffers.stage, "notified")))
    .orderBy(sql`${waitlistOffers.questionAt} desc nulls last`, desc(waitlistOffers.notifiedAt));
  const wanted = new Set(openings.flatMap((o) => (o.entries[0] ? [offerKey(o.entries[0].id, o.slotStart)] : [])));
  for (const r of rows) {
    const key = offerKey(r.entryId, r.slotStart);
    if (!wanted.has(key) || out.has(key)) continue; // já veio a mais recente
    out.set(key, { stage: r.stage, at: (r.questionAt ?? r.notifiedAt).toISOString() });
  }
  return out;
}
