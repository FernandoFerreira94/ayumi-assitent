import "server-only";
import { and, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, paymentsOnline, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { depositWord, isFullRequest } from "@/features/appointments/reservation";
import { MessagingRejectedError, sendFailReason, type MessagingPort } from "@/features/messaging/port";
import { buildNotice } from "@/features/messaging/notice";
import { recordMessage } from "@/features/messaging/store";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { isQuietHour } from "@/features/reminders/quiet";
import { noticeVars, slotLabel } from "@/features/reminders/text";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { formatBRL } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { mpEnabled } from "./accounts";
import { openCharge } from "./charges";
import { payLinkUrl } from "./urls";

/** Com menos que isso até o horário, a cliente não recebe o aviso (não dá tempo): só o responsável é avisado. */
export const WARN_MIN_LEAD_MS = 6 * 3_600_000;

export const unpaidWarningText = (
  a: { client: string; cents: number; service: string; startsAt: Date; full?: boolean; confirmed?: boolean },
  url: string,
  now: Date,
) => {
  const word = depositWord(a.full === true).noun;
  return [
    `Oi, ${firstName(a.client)}! Ainda não recebi o ${word} de ${formatBRL(a.cents)} do seu horário de ${a.service} ${slotLabel(a.startsAt, now)}.`,
    a.confirmed
      ? `Seu horário continua confirmado. Para acertar o ${word}, pague por aqui:`
      : `Sem o ${word}, o horário pode ser liberado para outra pessoa. Para garantir, pague por aqui:`,
    url,
  ].join("\n");
};

/** Envio recusado dentro do savepoint: desfaz o link novo e a marca, para tentar de novo na próxima rodada. */
class Retry extends Error {}

export type UnpaidRun = { sent: number; ownerOnly: number; failed: number };

/**
 * Link do sinal (Mercado Pago) que venceu sem pagamento: uma vez por horário, manda à cliente um link novo
 * avisando que o horário pode ser liberado, e avisa o responsável no celular. Nunca cancela sozinho. Menos de 6 h
 * para o horário, cliente sem telefone ou que pediu SAIR: só o responsável. Nada sai de madrugada.
 */
export async function sendUnpaidDepositWarnings(
  tx: Tx,
  tenantId: string,
  port: MessagingPort,
  push: PushPort | null,
  now = new Date(),
): Promise<UnpaidRun> {
  const run: UnpaidRun = { sent: 0, ownerOnly: 0, failed: 0 };
  if (!mpEnabled() || isQuietHour(now)) return run;
  const [t] = await tx.select({ mode: tenants.depositMode }).from(tenants).where(eq(tenants.id, tenantId));
  if (t?.mode !== "mercadopago") return run;

  const other = sql`exists (select 1 from payments_online o where o.appointment_id = ${paymentsOnline.appointmentId}
    and o.id <> ${paymentsOnline.id} and (o.warned_at is not null or o.status = 'paid'
      or (o.status = 'open' and o.expires_at > ${now.toISOString()})))`;
  const due = await tx
    .select({
      id: paymentsOnline.id,
      appointmentId: paymentsOnline.appointmentId,
      clientId: clients.id,
      client: clients.name,
      phone: clients.phoneE164,
      optedOut: clients.optedOutAt,
      service: serviceLabel,
      startsAt: appointments.startsAt,
      status: appointments.status,
      requested: appointments.depositRequestedCents,
      price: appointments.priceCents,
      paid: paidCentsSql,
      owed: owedCentsSql,
    })
    .from(paymentsOnline)
    .innerJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
    .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        eq(paymentsOnline.kind, "deposit"),
        isNull(paymentsOnline.warnedAt),
        or(
          eq(paymentsOnline.status, "expired"),
          and(eq(paymentsOnline.status, "open"), lte(paymentsOnline.expiresAt, now)),
        ),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        sql`${appointments.startsAt} > ${now.toISOString()}`,
        isNotNull(appointments.depositRequestedCents),
        sql`not ${other}`,
      ),
    )
    .limit(50);

  for (const c of due) {
    const left = (c.requested ?? 0) - c.paid;
    if (left <= 0) continue;
    const full = isFullRequest(c.requested, c.owed);
    const toClient = !!c.phone && !c.optedOut && c.startsAt.getTime() - now.getTime() >= WARN_MIN_LEAD_MS;
    try {
      const outcome = await tx.transaction(async (sp) => {
        // Marca primeiro (uma vez só, mesmo com duas rodadas ao mesmo tempo)
        const [claimed] = await sp
          .update(paymentsOnline)
          .set({ warnedAt: now })
          .where(and(eq(paymentsOnline.id, c.id), isNull(paymentsOnline.warnedAt)))
          .returning({ id: paymentsOnline.id });
        if (!claimed) return "skip" as const;
        if (!toClient) return "owner" as const;
        if (c.appointmentId === null) throw new Error(`Cobrança ${c.id} de sinal sem horário`);
        const charge = await openCharge(sp, c.appointmentId, now);
        // Sem link possível (menos de 30 min de prazo, sinal coberto): só o responsável
        if (!charge) return "owner" as const;
        const text = unpaidWarningText({ ...c, cents: charge.amountCents, full, confirmed: c.status === "confirmed" }, payLinkUrl(charge.linkToken), now);
        let res: { id: string | null };
        try {
          res = await port.sendNotice(c.phone!, buildNotice("link_vencido", text, noticeVars(c, now)));
        } catch (e) {
          log("warn", "unpaid_warning_send_failed", { appointment: c.appointmentId, reason: sendFailReason(e) });
          // Número sem WhatsApp: fica marcado e o responsável é avisado; o resto tenta na próxima rodada
          if (e instanceof MessagingRejectedError) return "rejected" as const;
          throw new Retry();
        }
        await sp
          .transaction((s2) =>
            recordMessage(s2, tenantId, {
              clientId: c.clientId,
              appointmentId: c.appointmentId,
              direction: "out",
              kind: "auto_reply",
              body: text,
              externalId: res.id,
              createdAt: now,
            }),
          )
          .catch((e) => log("warn", "unpaid_warning_record_failed", errCode(e)));
        return "sent" as const;
      });
      if (outcome === "skip") continue;
      if (outcome === "sent") run.sent++;
      else run.ownerOnly++;
      if (outcome === "rejected") run.failed++;
      if (push)
        await sendToAll(tx, push, {
          title: `${firstName(c.client)} não pagou o ${full ? "total" : "sinal"}`,
          body:
            outcome === "sent"
              ? `O link de ${formatBRL(left)} venceu (${c.service} ${slotLabel(c.startsAt, now)}). Mandei um link novo avisando que o horário pode ser liberado.`
              : `O link de ${formatBRL(left)} venceu (${c.service} ${slotLabel(c.startsAt, now)}). Confira se o horário continua.`,
          url: `/agenda?d=${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(c.startsAt)}`,
          tag: "sinal-nao-pago",
        }).catch((e) => log("warn", "unpaid_warning_push_failed", errCode(e)));
    } catch (e) {
      run.failed++;
      if (!(e instanceof Retry)) log("warn", "unpaid_warning_failed", errCode(e));
    }
  }
  return run;
}
