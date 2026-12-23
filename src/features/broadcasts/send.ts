import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, broadcastRecipients, broadcasts } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import {
  MessagingOfflineError,
  MessagingRejectedError,
  sendFailReason,
  type MessagingPort,
} from "@/features/messaging/port";
import { recordMessage } from "@/features/messaging/store";
import { broadcastQuota } from "./store";
import { BATCH_SIZE, exclusionReason, isSendWindow, renderPromo } from "./rules";

export type BroadcastRun = { sent: number; failed: number; skipped: number; offline: boolean };

/**
 * Um lote da divulgação aberta do estúdio (chamado a cada rodada de 5 min do worker). Só em horário comercial, no
 * máximo `BATCH_SIZE` por rodada e nunca além da franquia do mês. Antes de cada envio confere de novo a autorização e o
 * SAIR (a cliente pode ter mudado de ideia desde que a dona confirmou). Falha temporária deixa a cliente na fila.
 */
export async function sendDueBroadcasts(
  tx: Tx,
  tenantId: string,
  port: MessagingPort,
  now = new Date(),
): Promise<BroadcastRun> {
  const run: BroadcastRun = { sent: 0, failed: 0, skipped: 0, offline: false };
  if (!isSendWindow(now)) return run;
  const [promo] = await tx
    .select({ id: broadcasts.id, body: broadcasts.body })
    .from(broadcasts)
    .where(eq(broadcasts.status, "sending"))
    .limit(1);
  if (!promo) return run;

  const { limit, used, unitsEach } = await broadcastQuota(tx, tenantId, now);
  const room = Math.floor((limit - used) / unitsEach);
  const rows = await tx
    .select({
      id: broadcastRecipients.id,
      clientId: clients.id,
      name: clients.name,
      phoneE164: clients.phoneE164,
      anonymizedAt: clients.anonymizedAt,
      optedOutAt: clients.optedOutAt,
      promoConsentAt: clients.promoConsentAt,
    })
    .from(broadcastRecipients)
    .innerJoin(clients, eq(clients.id, broadcastRecipients.clientId))
    .where(and(eq(broadcastRecipients.broadcastId, promo.id), eq(broadcastRecipients.status, "pending")))
    .orderBy(asc(broadcastRecipients.position))
    .limit(BATCH_SIZE)
    .for("update", { of: broadcastRecipients, skipLocked: true });

  const mark = (id: string, status: "sent" | "failed" | "skipped") =>
    tx
      .update(broadcastRecipients)
      .set({ status, sentAt: status === "sent" ? now : null })
      .where(eq(broadcastRecipients.id, id));

  for (const r of rows) {
    if (exclusionReason(r)) {
      await mark(r.id, "skipped");
      run.skipped++;
      continue;
    }
    if (run.sent >= room) break; // franquia acabou: o resto espera (nada é cobrado por fora)
    const text = renderPromo(promo.body, r.name);
    try {
      // Porta com saldo cobra a promoção como marketing
      const res = await (port.sendPromo ? port.sendPromo(r.phoneE164!, text) : port.sendText(r.phoneE164!, text));
      await mark(r.id, "sent");
      run.sent++;
      // Já saiu: falha ao gravar na conversa não pode virar "não enviada"
      await tx
        .transaction((sp) =>
          recordMessage(sp, tenantId, {
            clientId: r.clientId,
            direction: "out",
            kind: "promo",
            body: text,
            externalId: res.id,
            createdAt: now,
          }),
        )
        .catch((e) => log("warn", "broadcast_record_failed", errCode(e)));
    } catch (e) {
      log("warn", "broadcast_send_failed", { broadcast: promo.id, reason: sendFailReason(e) });
      if (e instanceof MessagingRejectedError) {
        await mark(r.id, "failed");
        run.failed++;
        continue;
      }
      run.offline = e instanceof MessagingOfflineError;
      break; // offline ou instável: para o lote e tenta na próxima rodada
    }
  }

  const [left] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(broadcastRecipients)
    .where(and(eq(broadcastRecipients.broadcastId, promo.id), eq(broadcastRecipients.status, "pending")));
  if (!left?.n) await tx.update(broadcasts).set({ status: "done" }).where(eq(broadcasts.id, promo.id));
  return run;
}
