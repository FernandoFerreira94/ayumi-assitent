import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, paymentsOnline, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { sendDueDepositNotices } from "@/features/messaging/deposit-send";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipients } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { pushFromEnv } from "@/features/push/webpush";
import { slotLabel } from "@/features/reminders/text";
import { formatBRL } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";

/**
 * Pago no Mercado Pago: manda já o "Recebi seu sinal" pelo WhatsApp do estabelecimento (sem esperar a rodada de
 * 5 min do worker) e avisa o responsável no celular. Chamar depois do commit, com o mesmo `now` do pagamento
 * aplicado (é por ele que acha as cobranças pagas agora). Nunca lança: o WhatsApp o worker manda na próxima rodada.
 */
export async function sendDepositNoticesNow(tenantId: string, now = new Date()): Promise<void> {
  try {
    const [t] = await getDb()
      .select({ instance: tenants.whatsappInstance })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const port = t?.instance ? messagingForInstance(t.instance) : null;
    if (port) await withTenant(tenantId, (tx) => sendDueDepositNotices(tx, tenantId, port, now));
  } catch (e) {
    log("warn", "deposit_notice_now_failed", errCode(e));
  }
  await notifyOwnerPaid(tenantId, now).catch((e) => log("warn", "deposit_paid_push_failed", errCode(e)));
}

/** "Ana pagou o sinal" no celular de quem tem o aviso ligado, para cada cobrança paga neste instante. */
async function notifyOwnerPaid(tenantId: string, now: Date) {
  const push = pushFromEnv();
  if (!push) return;
  // Lista da equipe fora da transação do estabelecimento (getDb não roda dentro de withTenant)
  const members = await membersOf(tenantId).catch(() => null);
  await withTenant(tenantId, async (tx) => {
    const paid = await tx
      .select({
        client: clients.name,
        amountCents: paymentsOnline.amountCents,
        method: paymentsOnline.method,
        service: serviceLabel,
        startsAt: appointments.startsAt,
        professionalId: appointments.professionalId,
      })
      .from(paymentsOnline)
      .innerJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
      .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(eq(paymentsOnline.status, "paid"), eq(paymentsOnline.paidAt, now)));
    for (const p of paid)
      await sendToAll(
        tx,
        push,
        {
          title: `${firstName(p.client)} pagou o sinal 💜`,
          body: `${formatBRL(p.amountCents)}${p.method === "pix" ? " por Pix" : p.method === "cartao" ? " no cartão" : ""}. ${p.service} ${slotLabel(p.startsAt, now)} confirmado.`,
          url: `/agenda?d=${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(p.startsAt)}`,
          tag: "sinal-pago",
        },
        // Com equipe: a profissional do atendimento e dona/gerente; sem a lista, todos
        members?.length ? appointmentRecipients(members, p.professionalId) : undefined,
      );
  });
}
