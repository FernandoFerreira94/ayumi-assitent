import { receiverForAppointment } from "@/features/payments/receiver";
import { eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { isFullRequest } from "@/features/appointments/reservation";
import { owedCentsSql } from "@/features/wallet/core";
import { mpEnabled } from "@/features/payments/accounts";
import { openCharge } from "@/features/payments/charges";
import { payLinkUrl } from "@/features/payments/urls";
import { formatBRL } from "@/lib/dates";
import { buildNotice, type Notice } from "@/features/messaging/notice";
import { clientCall, depositDueText, type MessageData, type SalonMessageOpts } from "./text";

export type DepositDueSalon = SalonMessageOpts;

/**
 * Monta e manda o aviso de sinal pendente (no lugar do 1º/2º aviso ou pelo "Cobrar sinal" do cartão), num
 * savepoint. Com o Mercado Pago, a cobrança aberta é reaproveitada (mesmo valor) com link e prazo novos; se o envio
 * falhar, a troca é desfeita e o link que a cliente já tem continua abrindo. Sem link possível (menos de 30 min de
 * prazo, Mercado Pago desligado): vai a chave Pix.
 */
export async function sendDepositDue(
  tx: Tx,
  appointmentId: string,
  a: MessageData & { deposit: NonNullable<MessageData["deposit"]> },
  salon: DepositDueSalon,
  now: Date,
  send: (text: string, notice: Notice) => Promise<{ id: string | null }>,
): Promise<{ text: string; id: string | null }> {
  return tx.transaction(async (sp) => {
    // "Pagamento" no lugar de "sinal" quando o pedido cobre o total (uma verdade só: o que está no agendamento)
    const [ap] = await sp
      .select({ requested: appointments.depositRequestedCents, owed: owedCentsSql, hold: appointments.publicHoldUntil })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    // Reserva do link ainda aberta: o novo link não vale além dela; reserva já vencida: sem link (vai a chave Pix)
    const holdOpen = !ap?.hold || ap.hold > now;
    const receiver = await receiverForAppointment(sp, appointmentId);
    const charge =
      receiver?.mode === "mercadopago" && mpEnabled() && holdOpen
        ? await openCharge(sp, appointmentId, now, ap?.hold ? { maxExpiry: ap.hold } : {})
        : null;
    const full = !!ap && isFullRequest(ap.requested, ap.owed);
    const deposit = charge
      ? { cents: charge.amountCents, payUrl: payLinkUrl(charge.linkToken), full }
      : { cents: a.deposit.cents, pixKey: receiver?.pixKey, full };
    const text = depositDueText({ ...a, deposit }, now, salon);
    // Modelo "cobranca": link do Mercado Pago ou, sem ele, a chave Pix
    const link = (charge ? payLinkUrl(charge.linkToken) : receiver?.pixKey?.trim()) || "";
    const notice = buildNotice("cobranca", text, {
      nome: clientCall(a.client, salon.fullName),
      valor: formatBRL(deposit.cents),
      link,
    });
    const { id } = await send(text, notice);
    return { text, id };
  });
}

/** Janela em que o aviso de link vencido ("sinal não pago") segura o aviso de sinal pendente. */
export const UNPAID_HOLD_HOURS = 12;

/**
 * SQL booleano: a cliente acabou de receber outra cobrança deste horário (últimas 12 h) e não leva "Sinal pendente"
 * por cima: o "sinal não pago" (cliente ou só o responsável) ou o link agendado que o worker mandou.
 */
export const recentUnpaidWarning = (appointmentId: SQL, now: Date) => {
  const since = new Date(now.getTime() - UNPAID_HOLD_HOURS * 3_600_000).toISOString();
  return sql`(exists (select 1 from payments_online o where o.appointment_id = ${appointmentId}
    and o.warned_at > ${since}::timestamptz)
    or exists (select 1 from appointments l where l.id = ${appointmentId} and l.deposit_link_sent_at > ${since}::timestamptz))`;
};

/** Por quanto tempo um comprovante sem decisão segura a cobrança: depois disso volta a cobrar. */
export const PROOF_HOLD_HOURS = 24;

/**
 * SQL booleano: a cliente mandou comprovante deste horário nas últimas 24 h e a profissional ainda não decidiu
 * (pago a menos ou leitura falhou). Enquanto isso a cobrança do sinal não sai: seria cobrar de quem diz que já
 * pagou. Não seguram: foto que não é comprovante (referência de unha) e sinal pelo Mercado Pago (o pagamento
 * confirma sozinho pelo webhook).
 */
export const proofUnderReview = (appointmentId: SQL, now: Date) =>
  sql`exists (select 1 from deposit_proofs p where p.appointment_id = ${appointmentId}
    and p.status in ('short','unreadable') and p.resolved_at is null
    and p.reason is distinct from 'not_receipt' and p.reason is distinct from 'mp_mode'
    and p.created_at > ${new Date(now.getTime() - PROOF_HOLD_HOURS * 3_600_000).toISOString()}::timestamptz)`;
