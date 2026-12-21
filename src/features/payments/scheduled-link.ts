import "server-only";
import { receiverForAppointment } from "./receiver";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { depositWord, isDepositOpen, isFullRequest, isReserved } from "@/features/appointments/reservation";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { payRetryAt, setPayState } from "@/features/messaging/pay-state";
import { buildNotice } from "@/features/messaging/notice";
import { sendNoticeDirect } from "@/features/messaging/send";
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
import { hasPixKey } from "./payout";
import { payLinkUrl } from "./urls";

/** Falha de instabilidade: tenta de novo em 5 min, enquanto ainda sobra tempo até o horário. */
export const LINK_RETRY_MS = 5 * 60_000;
export const LINK_RETRY_MIN_LEAD_MS = 6 * 3_600_000;

/**
 * Mensagem do link agendado que chegou na hora. `how` = link do Mercado Pago ou Pix próprio (a chave; o copia e cola
 * vai numa 2ª mensagem, como na mensagem de agendamento).
 */
export function depositLinkText(
  a: { service: string; startsAt: Date; cents: number; full: boolean; confirmed?: boolean },
  how: { payUrl: string } | { pixKey?: string | null; copyPaste?: boolean },
  now: Date,
): string {
  const head = `Oi! Segue o link para o ${depositWord(a.full).noun} de ${formatBRL(a.cents)} do seu horário de ${a.service} ${slotLabel(a.startsAt, now)}. ${a.confirmed ? "Seu horário continua confirmado." : "Com ele pago, seu horário fica confirmado."}`;
  if ("payUrl" in how) return `${head}\n${how.payUrl}`;
  const pix = how.pixKey?.trim();
  return [
    head,
    pix ? `Pix: ${pix}` : null,
    pix && how.copyPaste ? "O Pix copia e cola vai na próxima mensagem." : null,
    pix ? "Pode me mandar o comprovante por aqui 😊" : null,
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
  /** Prazo do link do Mercado Pago que saiu; sem = Pix próprio */
  expiresAt?: Date;
  /** O Pix copia e cola não saiu (a rodada de instruções reenvia só o código) */
  codeFailed?: boolean;
};

/** Envio recusado dentro da transação da cobrança: desfaz a troca do link. */
class NotSent extends Error {
  constructor(readonly code: ErrorCode) {
    super("deposit_link_not_sent");
  }
}

/** Janela em que um envio em andamento (trava em deposit_link_sent_at) barra o outro: "Mandar agora" + worker. */
const CLAIM_WINDOW_MS = 60_000;

const loadAppointment = (tenantId: string, appointmentId: string) =>
  withTenant(tenantId, (tx) =>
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
  ).then((rows) => rows[0]);

/**
 * Trava o envio: grava deposit_link_sent_at = now só se não há outro envio nos últimos 60 s (a linha fica travada
 * até o fim da transação, então duas chamadas simultâneas passam uma de cada vez). Devolve o valor anterior, ou
 * undefined se outra chamada já está mandando.
 */
async function claimSend(tenantId: string, appointmentId: string, now: Date): Promise<{ prev: Date | null } | undefined> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.execute<{ prev: Date | null }>(sql`
      with cur as (select id, deposit_link_sent_at as prev from appointments where id = ${appointmentId} for update)
      update appointments a set deposit_link_sent_at = ${now.toISOString()}::timestamptz from cur
      where a.id = cur.id
        and (cur.prev is null or cur.prev <= ${new Date(now.getTime() - CLAIM_WINDOW_MS).toISOString()}::timestamptz)
      returning cur.prev`),
  );
  const row = [...rows][0];
  return row ? { prev: row.prev ? new Date(row.prev) : null } : undefined;
}

/** Devolve a trava (envio que não saiu); só mexe se o valor ainda é o da nossa trava. */
const releaseSend = (tenantId: string, appointmentId: string, now: Date, prev: Date | null) =>
  withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositLinkSentAt: prev })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.depositLinkSentAt, now))),
  ).catch((e) => log("warn", "deposit_link_release_failed", errCode(e)));

/**
 * Manda a cobrança do sinal agora (sem esperar o dia agendado): usada pela rodada do worker e, depois, pelo botão
 * "Mandar agora". Só envia se o horário ainda é uma reserva, a cliente tem telefone e não pediu SAIR e o
 * estabelecimento tem WhatsApp. Saiu = limpa o agendamento e grava quando o link foi (segura o "Sinal pendente").
 * Duas chamadas ao mesmo tempo: só uma envia (trava em deposit_link_sent_at; a outra volta skipped). Nunca lança.
 * `allowConfirmed` (só o "Pedir sinal" da folha): horário já confirmado também recebe, com texto que não pede confirmação.
 * O link agendado e as rodadas do worker não passam isso: horário confirmado depois do agendamento segue sem link.
 */
export async function sendDepositLinkNow(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
  opts: { allowConfirmed?: boolean } = {},
): Promise<DepositLinkOutcome> {
  let claim: { prev: Date | null } | undefined;
  let info: DepositLinkOutcome["info"];
  try {
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    const a = await loadAppointment(tenantId, appointmentId);
    if (!a) return { r: "skipped", code: "NOT_FOUND" };
    // Com os dados já no aviso: quem ficou sem telefone ou pediu SAIR depois de agendar não recebe o link, e a dona precisa saber
    info = { client: a.client, service: a.service, startsAt: a.startsAt, cents: (a.requested ?? 0) - a.paid };
    if (!a.phone) return { r: "skipped", code: "NO_PHONE", info };
    if (a.optedOut) return { r: "skipped", code: "CLIENT_OPTED_OUT", info };
    const open = opts.allowConfirmed ? isDepositOpen : isReserved;
    const reserved = open(
      { status: a.status, startsAt: a.startsAt, depositRequestedCents: a.requested, paidCents: a.paid },
      now,
    );
    if (!reserved) return { r: "skipped", code: "APPOINTMENT_CLOSED" };

    const left = (a.requested ?? 0) - a.paid;
    const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
    // Sem WhatsApp do estabelecimento o link não sai: falha (a dona é avisada), não "pulado"
    if (!port) return { r: "failed", code: "WHATSAPP_OFFLINE", info };

    claim = await claimSend(tenantId, appointmentId, now);
    if (!claim) return { r: "skipped", code: "MESSAGE_JUST_SENT" };

    const full = isFullRequest(a.requested, a.owed);
    const confirmed = a.status === "confirmed";
    const phone = a.phone;
    // Mercado Pago: cobrança nova com prazo de 24 h a partir de agora (ou até 2 h antes do horário). A cobrança e o
    // envio vão na mesma transação: se o WhatsApp recusar, o token não troca e o link que a cliente já tem continua
    // abrindo. Sem conta ativa ou sem tempo para o link, cai no Pix próprio, como na mensagem de agendamento
    let mp: { text: string; id: string | null; expiresAt: Date } | null = null;
    if (receiver?.mode === "mercadopago" && mpEnabled()) {
      try {
        mp = await withTenant(tenantId, async (tx) => {
          const charge = await openCharge(tx, appointmentId, now).catch((e) => {
            log("warn", "deposit_link_charge_failed", errCode(e));
            return null;
          });
          if (!charge) return null;
          const text = depositLinkText(
            { service: a.service, startsAt: a.startsAt, cents: charge.amountCents, full, confirmed },
            { payUrl: payLinkUrl(charge.linkToken) },
            now,
          );
          const res = await sendNoticeDirect(
            port,
            phone,
            buildNotice("cobranca", text, {
              nome: firstName(a.client),
              valor: formatBRL(charge.amountCents),
              link: payLinkUrl(charge.linkToken),
            }),
          );
          if (!res.ok) throw new NotSent(res.code);
          return { text, id: res.data.id, expiresAt: charge.expiresAt };
        });
      } catch (e) {
        if (!(e instanceof NotSent)) throw e;
        log("warn", "deposit_link_failed", { code: e.code });
        await releaseSend(tenantId, appointmentId, now, claim.prev);
        return { r: "failed", code: e.code, info };
      }
    }
    // Sem cobrança do MP e sem chave Pix não há o que mandar: falha, em vez de "já te passo como pagar"
    if (!mp && !hasPixKey(receiver)) {
      log("warn", "deposit_link_no_way_to_pay", {});
      await releaseSend(tenantId, appointmentId, now, claim.prev);
      return { r: "failed", code: "PAY_NO_WAY", info };
    }
    const code = mp ? null : pixCopyPaste({ key: receiver?.pixKey, name: receiver?.name, city: receiver?.city, cents: left });
    let text: string;
    let externalId: string | null;
    if (mp) {
      ({ text, id: externalId } = mp);
    } else {
      text = depositLinkText({ service: a.service, startsAt: a.startsAt, cents: left, full, confirmed }, { pixKey: receiver?.pixKey, copyPaste: !!code }, now);
      const res = await sendNoticeDirect(
        port,
        phone,
        buildNotice("cobranca", text, { nome: firstName(a.client), valor: formatBRL(left), link: receiver?.pixKey?.trim() ?? "" }),
      );
      if (!res.ok) {
        log("warn", "deposit_link_failed", { code: res.code });
        await releaseSend(tenantId, appointmentId, now, claim.prev);
        return { r: "failed", code: res.code, info };
      }
      externalId = res.data.id;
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
        externalId,
      });
    }).catch((e) => log("warn", "deposit_link_mark_failed", errCode(e)));
    // 2ª mensagem só com o código Pix, para a cliente copiar inteiro. Falha aqui não muda nada: a chave já foi
    let codeFailed = false;
    if (code) {
      const second = await sendNoticeDirect(
        port,
        a.phone,
        buildNotice("cobranca", code, { nome: firstName(a.client), valor: formatBRL(left), link: code }),
      );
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
      else {
        log("warn", "deposit_link_pix_failed", { code: second.code });
        codeFailed = true;
        await setPayState(tenantId, appointmentId, "code", { retryAt: payRetryAt(now) });
      }
    }
    return { r: "sent", info, expiresAt: mp?.expiresAt, ...(codeFailed ? { codeFailed } : {}) };
  } catch (e) {
    log("warn", "deposit_link_error", errCode(e));
    if (claim) await releaseSend(tenantId, appointmentId, now, claim.prev);
    // Dados só para o aviso ao responsável; se nem isso der, fica o log
    if (!info) {
      const a = await loadAppointment(tenantId, appointmentId).catch(() => undefined);
      if (a) info = { client: a.client, service: a.service, startsAt: a.startsAt, cents: (a.requested ?? 0) - a.paid };
    }
    return { r: "failed", code: "UNKNOWN", info };
  }
}

/**
 * Retry de instabilidade: reagenda o link em 5 min, mas só se nada mudou desde que a rodada o tomou (a dona não
 * agendou outro dia, não foi enviado por outro caminho, o horário continua uma reserva em aberto).
 */
export async function rescheduleDepositLink(tenantId: string, appointmentId: string, now: Date): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositLinkAt: nextSendable(new Date(now.getTime() + LINK_RETRY_MS)) })
      .where(
        and(
          eq(appointments.id, appointmentId),
          isNull(appointments.depositLinkAt),
          isNull(appointments.depositLinkSentAt),
          eq(appointments.status, "pending_confirmation"),
        ),
      ),
  ).catch((e) => log("warn", "deposit_link_retry_mark_failed", errCode(e)));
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
    else if (o.r === "skipped") {
      run.skipped++;
      // Sem telefone ou pediu SAIR: o link não sai e a dona é avisada (outros "pulados" são corrida normal)
      if (push && o.info && (o.code === "NO_PHONE" || o.code === "CLIENT_OPTED_OUT")) {
        const startsAt = new Date(row.starts_at);
        await withTenant(tenantId, (tx) =>
          sendToAll(tx, push, {
            title: `Não mandei o link de ${firstName(o.info!.client)}`,
            body:
              o.code === "NO_PHONE"
                ? `O link de ${formatBRL(o.info!.cents)} (${o.info!.service} ${slotLabel(startsAt, now)}) não saiu: a cliente está sem WhatsApp cadastrado.`
                : `O link de ${formatBRL(o.info!.cents)} (${o.info!.service} ${slotLabel(startsAt, now)}) não saiu: a cliente pediu para não receber mensagens (SAIR).`,
            url: `/agenda?d=${todayStr(startsAt)}`,
            tag: "link-agendado",
          }),
        ).catch((e) => log("warn", "deposit_link_push_failed", errCode(e)));
      }
    } else {
      run.failed++;
      const startsAt = new Date(row.starts_at);
      if (o.code === "WHATSAPP_UNAVAILABLE" && startsAt.getTime() - now.getTime() >= LINK_RETRY_MIN_LEAD_MS) {
        await rescheduleDepositLink(tenantId, row.id, now);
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
