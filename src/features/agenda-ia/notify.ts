import "server-only";
// Avisos à pessoa: a IA passou a conversa, 80% e 100% das conversas do mês. Cada um sai uma vez.
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { aiConversations, aiUsage, clients } from "@/db/schema";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPayload, PushPort } from "@/features/push/port";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { mayRingNow } from "@/features/appointment-history/push-rules";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { ownerSpoke } from "./inbox";
import { AGENT_LIMITS, billingMonth } from "./limits";

const STALE_MS = 24 * 3_600_000;
const WARN_AT = AGENT_LIMITS.conversationsPerMonth * 0.8;
const SETTINGS_URL = "/ajustes/agenda-automatica";
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Marca como avisado antes de enviar: melhor perder um push do que repetir. */
async function claim(tx: Tx, tenantId: string, now: Date): Promise<PushPayload[]> {
  const out: PushPayload[] = [];
  const waiting = await tx
    .select({
      id: aiConversations.id,
      clientId: aiConversations.clientId,
      ownerWroteAt: aiConversations.ownerWroteAt,
      notifyAt: aiConversations.notifyAt,
      givenBackAt: aiConversations.givenBackAt,
      name: clients.name,
    })
    .from(aiConversations)
    .leftJoin(clients, eq(clients.id, aiConversations.clientId))
    .where(isNotNull(aiConversations.notifyAt))
    .for("update", { of: aiConversations, skipLocked: true });
  for (const c of waiting) {
    await tx.update(aiConversations).set({ notifyAt: null }).where(eq(aiConversations.id, c.id));
    // Já respondeu a pessoa ou passou de um dia: não é mais novidade
    if (now.getTime() - c.notifyAt!.getTime() > STALE_MS || (await ownerSpoke(tx, c, now))) continue;
    out.push({
      title: c.name ? `${firstName(c.name)} precisa de você na conversa` : "Alguém novo precisa de você",
      body: "A IA parou e avisou que você vai responder.",
      url: c.clientId ? `/agenda?conversa=${c.clientId}` : SETTINGS_URL,
      tag: `agenda-ia-${c.id}`,
    });
  }

  const month = billingMonth(now);
  const thisMonth = and(eq(aiUsage.tenantId, tenantId), eq(aiUsage.month, month));
  const [usage] = await tx.select().from(aiUsage).where(thisMonth).for("update");
  if (!usage) return out;
  const { conversationsPerMonth } = AGENT_LIMITS;
  if (usage.conversations >= conversationsPerMonth) {
    const marked = await tx
      .update(aiUsage)
      .set({ cappedAt: now, warnedAt: sql`coalesce(${aiUsage.warnedAt}, ${now.toISOString()}::timestamptz)` })
      .where(and(thisMonth, isNull(aiUsage.cappedAt)))
      .returning({ month: aiUsage.month });
    if (marked.length)
      out.push({
        title: `A IA parou até 1º de ${MONTHS[Number(month.slice(5, 7)) % 12]}`,
        body: `As ${conversationsPerMonth} conversas do mês acabaram. Quem escrever fica com você.`,
        url: SETTINGS_URL,
        tag: `agenda-ia-teto-${month}`,
      });
  } else if (usage.conversations >= WARN_AT && !usage.warnedAt) {
    await tx.update(aiUsage).set({ warnedAt: now }).where(thisMonth);
    out.push({
      title: `A IA já atendeu ${usage.conversations} de ${conversationsPerMonth} conversas`,
      body: "Quando acabar, quem escrever fica com você até o mês virar.",
      url: SETTINGS_URL,
      tag: `agenda-ia-uso-${month}`,
    });
  }
  return out;
}

/** Uma rodada em todas as contas com algo a avisar. No silêncio da noite, espera. Erro de uma não para as outras. */
export async function sendAgentAlerts(push: PushPort, now: Date): Promise<PushRun> {
  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  if (!mayRingNow(now, [])) return total;
  const rows = await getDb().execute<{ tenant_id: string }>(sql`
    select tenant_id from ai_conversations where notify_at is not null
    union
    select tenant_id from ai_usage where month = ${billingMonth(now)}
      and ((conversations >= ${WARN_AT} and warned_at is null) or (conversations >= ${AGENT_LIMITS.conversationsPerMonth} and capped_at is null))`);
  for (const { tenant_id: tenantId } of Array.from(rows)) {
    try {
      const only = await appointmentRecipientsOf(tenantId, null);
      const payloads = await withTenant(tenantId, (tx) => claim(tx, tenantId, now));
      for (const payload of payloads) {
        const r = await withTenant(tenantId, (tx) => sendToAll(tx, push, payload, only));
        total.sent += r.sent;
        total.removed += r.removed;
        total.failed += r.failed;
      }
    } catch (e) {
      log("error", "agenda_ai_alerts_failed", { tenant: tenantId, ...errCode(e) });
      total.failed++;
    }
  }
  return total;
}
