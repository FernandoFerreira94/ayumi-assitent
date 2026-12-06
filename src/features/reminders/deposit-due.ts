import { eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { isFullRequest } from "@/features/appointments/reservation";
import { owedCentsSql } from "@/features/wallet/core";
import { mpEnabled } from "@/features/payments/accounts";
import { openCharge } from "@/features/payments/charges";
import { payLinkUrl } from "@/features/payments/urls";
import { depositDueText, type MessageData, type SalonMessageOpts } from "./text";

export type DepositDueSalon = SalonMessageOpts & { depositMode?: string | null; pixKey?: string | null };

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
  send: (text: string) => Promise<{ id: string | null }>,
): Promise<{ text: string; id: string | null }> {
  return tx.transaction(async (sp) => {
    const charge = salon.depositMode === "mercadopago" && mpEnabled() ? await openCharge(sp, appointmentId, now) : null;
    // "Pagamento" no lugar de "sinal" quando o pedido cobre o total (uma verdade só: o que está no agendamento)
    const [ap] = await sp
      .select({ requested: appointments.depositRequestedCents, owed: owedCentsSql })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    const full = !!ap && isFullRequest(ap.requested, ap.owed);
    const deposit = charge
      ? { cents: charge.amountCents, payUrl: payLinkUrl(charge.linkToken), full }
      : { cents: a.deposit.cents, pixKey: salon.pixKey, full };
    const text = depositDueText({ ...a, deposit }, now, salon);
    const { id } = await send(text);
    return { text, id };
  });
}

/** Janela em que o aviso de link vencido ("sinal não pago") segura o aviso de sinal pendente. */
export const UNPAID_HOLD_HOURS = 12;

/** SQL booleano: o "sinal não pago" deste horário foi tratado nas últimas 12 h (cliente ou só o responsável). */
export const recentUnpaidWarning = (appointmentId: SQL, now: Date) =>
  sql`exists (select 1 from payments_online o where o.appointment_id = ${appointmentId}
    and o.warned_at > ${new Date(now.getTime() - UNPAID_HOLD_HOURS * 3_600_000).toISOString()}::timestamptz)`;
