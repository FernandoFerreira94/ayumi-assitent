import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { depositWord, isFullRequest, isReserved } from "@/features/appointments/reservation";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { isQuietHour, nextSendable } from "@/features/reminders/quiet";
import { slotLabel } from "@/features/reminders/text";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { formatBRL, todayStr } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { mpEnabled } from "./accounts";
import { openCharge } from "./charges";
import { payLinkUrl } from "./urls";

/** Falha de instabilidade: tenta de novo em 5 min, enquanto ainda sobra tempo até o horário. */
export const LINK_RETRY_MS = 5 * 60_000;
export const LINK_RETRY_MIN_LEAD_MS = 6 * 3_600_000;

/**
 * Mensagem do link agendado que chegou na hora. `how` = link do Mercado Pago ou Pix próprio (a chave; o copia e cola
 * vai numa 2ª mensagem, como na mensagem de agendamento).
 */
export function depositLinkText(
  a: { service: string; startsAt: Date; cents: number; full: boolean },
  how: { payUrl: string } | { pixKey?: string | null; copyPaste?: boolean },
  now: Date,
): string {
  const head = `Oi! Segue o link para o ${depositWord(a.full).noun} de ${formatBRL(a.cents)} do seu horário de ${a.service} ${slotLabel(a.startsAt, now)}. Com ele pago, seu horário fica confirmado.`;
  if ("payUrl" in how) return `${head}\n${how.payUrl}`;
  const pix = how.pixKey?.trim();
  return [
    head,
    pix ? `Pix: ${pix}` : null,
    pix && how.copyPaste ? "O Pix copia e cola vai na próxima mensagem." : null,
    pix ? "Pode me mandar o comprovante por aqui 😊" : "Já te passo por aqui como fazer o pagamento 😊",
  ]
    .filter(Boolean)
    .join("\n");
}

/** sent = saiu; skipped = não cabia mandar (pagou, cancelou, SAIR, sem telefone...); failed = o WhatsApp não enviou. */
export type DepositLinkOutcome = {
  r: "sent" | "skipped" | "failed";
  code?: ErrorCode;
  /** Para o aviso ao responsável e para quem decide tentar de novo */
  info?: { client: string; service: string; startsAt: Date; cents: number };
};

/**
 * Manda a cobrança do sinal agora (sem esperar o dia agendado): usada pela rodada do worker e, depois, pelo botão
 * "Mandar agora". Só envia se o horário ainda é uma reserva, a cliente tem telefone e não pediu SAIR e o
 * estabelecimento tem WhatsApp. Saiu = limpa o agendamento e grava quando o link foi (segura o "Sinal pendente").
 * Nunca lança.
 */
export async function sendDepositLinkNow(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
): Promise<DepositLinkOutcome> {
  try {
    const [t] = await getDb()
      .select({
        instance: tenants.whatsappInstance,
        name: tenants.name,
        pixKey: tenants.pixKey,
        city: tenants.addressCity,
        mode: tenants.depositMode,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const port = t?.instance ? messagingForInstance(t.instance) : null;
    if (!port) return { r: "skipped", code: "WHATSAPP_OFFLINE" };
    const [a] = await withTenant(tenantId, (tx) =>
      tx
        .select({
          clientId: clients.id,
          client: clients.name,
          phone: clients.phoneE164,
          optedOut: clients.optedOutAt,
          service: serviceLabel,
          startsAt: appointments.startsAt,
          status: appointments.status,
          requested: appointments.depositRequestedCents,
          paid: paidCentsSql,
          owed: owedCentsSql,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(eq(appointments.id, appointmentId)),
    );
    if (!a) return { r: "skipped", code: "NOT_FOUND" };
    if (!a.phone) return { r: "skipped", code: "NO_PHONE" };
    if (a.optedOut) return { r: "skipped", code: "CLIENT_OPTED_OUT" };
    const reserved = isReserved(
      { status: a.status, startsAt: a.startsAt, depositRequestedCents: a.requested, paidCents: a.paid },
      now,
    );
    if (!reserved) return { r: "skipped", code: "APPOINTMENT_CLOSED" };

    const left = (a.requested ?? 0) - a.paid;
    const info = { client: a.client, service: a.service, startsAt: a.startsAt, cents: left };
    // Mercado Pago: cobrança nova com prazo de 24 h a partir de agora (ou até 2 h antes do horário). Sem conta
    // ativa ou sem tempo para o link, cai no Pix próprio, como na mensagem de agendamento
    const charge =
      t.mode === "mercadopago" && mpEnabled()
        ? await withTenant(tenantId, (tx) => openCharge(tx, appointmentId, now)).catch((e) => {
            log("warn", "deposit_link_charge_failed", errCode(e));
            return null;
          })
        : null;
    const full = isFullRequest(a.requested, a.owed);
    const code = charge ? null : pixCopyPaste({ key: t.pixKey, name: t.name, city: t.city, cents: left });
    const text = charge
      ? depositLinkText(
          { service: a.service, startsAt: a.startsAt, cents: charge.amountCents, full },
          { payUrl: payLinkUrl(charge.linkToken) },
          now,
        )
      : depositLinkText({ service: a.service, startsAt: a.startsAt, cents: left, full }, { pixKey: t.pixKey, copyPaste: !!code }, now);

    const res = await sendDirect(port, a.phone, text);
    if (!res.ok) {
      log("warn", "deposit_link_failed", { code: res.code });
      return { r: "failed", code: res.code, info };
    }
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(appointments)
        .set({ depositLinkAt: null, depositLinkSentAt: now })
        .where(eq(appointments.id, appointmentId));
      await recordMessage(tx, tenantId, {
        clientId: a.clientId,
        appointmentId,
        direction: "out",
        kind: "auto_reply",
        body: text,
        externalId: res.data.id,
      });
    }).catch((e) => log("warn", "deposit_link_mark_failed", errCode(e)));
    // 2ª mensagem só com o código Pix, para a cliente copiar inteiro. Falha aqui não muda nada: a chave já foi
    if (code) {
      const second = await sendDirect(port, a.phone, code);
      if (second.ok)
        await withTenant(tenantId, (tx) =>
          recordMessage(tx, tenantId, {
            clientId: a.clientId,
            appointmentId,
            direction: "out",
            kind: "auto_reply",
            body: code,
            externalId: second.data.id,
          }),
        ).catch((e) => log("warn", "deposit_link_pix_record_failed", errCode(e)));
      else log("warn", "deposit_link_pix_failed", { code: second.code });
    }
    return { r: "sent", info };
  } catch (e) {
    log("warn", "deposit_link_error", errCode(e));
    return { r: "failed", code: "UNKNOWN" };
  }
}

/**
 * Rodada do worker: links do sinal agendados cuja hora chegou. Toma os vencidos num UPDATE atômico (duas rodadas nunca
 * mandam o mesmo) e manda cada um. Instabilidade volta em 5 min enquanto faltar 6 h ou mais para o horário; número
 * recusado, WhatsApp desconectado ou falta de tempo: o responsável recebe um aviso no celular e o link não é repetido.
 * Nada sai de madrugada (o horário agendado já foge dele; aqui vale para rodada atrasada).
 */
export async function sendDueDepositLinks(
  tenantId: string,
  now = new Date(),
  push: PushPort | null = null,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const run = { sent: 0, failed: 0, skipped: 0 };
  if (isQuietHour(now)) return run;
  const due = await withTenant(tenantId, (tx) =>
    tx.execute<{ id: string; starts_at: Date }>(sql`
      with due as (
        select id from appointments where deposit_link_at <= ${now.toISOString()}::timestamptz for update skip locked)
      update appointments a set deposit_link_at = null from due where a.id = due.id
      returning a.id, a.starts_at`),
  );
  for (const row of due) {
    const o = await sendDepositLinkNow(tenantId, row.id, now);
    if (o.r === "sent") run.sent++;
    else if (o.r === "skipped") run.skipped++;
    else {
      run.failed++;
      const startsAt = new Date(row.starts_at);
      if (o.code === "WHATSAPP_UNAVAILABLE" && startsAt.getTime() - now.getTime() >= LINK_RETRY_MIN_LEAD_MS) {
        await withTenant(tenantId, (tx) =>
          tx
            .update(appointments)
            .set({ depositLinkAt: nextSendable(new Date(now.getTime() + LINK_RETRY_MS)) })
            .where(eq(appointments.id, row.id)),
        ).catch((e) => log("warn", "deposit_link_retry_mark_failed", errCode(e)));
      } else if (push && o.info)
        await withTenant(tenantId, (tx) =>
          sendToAll(tx, push, {
            title: `Não consegui mandar o link de ${firstName(o.info!.client)}`,
            body: `O link de ${formatBRL(o.info!.cents)} (${o.info!.service} ${slotLabel(startsAt, now)}) não saiu. Mande pelo cartão do horário.`,
            url: `/agenda?d=${todayStr(startsAt)}`,
            tag: "link-agendado",
          }),
        ).catch((e) => log("warn", "deposit_link_push_failed", errCode(e)));
    }
  }
  return run;
}
