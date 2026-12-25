import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { sessionUseSql } from "@/features/wallet/packages";
import { paidCentsOf } from "@/features/wallet/core";
import { parseSessionUse, type SessionUse } from "@/features/wallet/session-use";
import { tenants } from "@/db/schema";
import { buildNotice } from "@/features/messaging/notice";
import type { MessagingPort } from "@/features/messaging/port";
import { MessagingOfflineError, MessagingRejectedError, sendFailReason } from "@/features/messaging/port";
import { recordMessage } from "@/features/messaging/store";
import { failReasonOf, recordSendFailure, type FailReason } from "@/features/messaging/send-failures";
import { getReminderSettings } from "./core";
import { isDepositDue, noticeVars, professionalLabel, secondReminderText } from "./text";
import { proofUnderReview, recentUnpaidWarning, sendDepositDue } from "./deposit-due";

import { isQuietHour } from "./quiet";
import { errCode } from "@/lib/log";
import { mapLinkUrl } from "@/features/salon/map-link";

export { isQuietHour, QUIET_FROM_HOUR, QUIET_UNTIL_HOUR } from "./quiet";

type Due = {
  id: string;
  tenantId: string;
  clientId: string;
  client: string;
  phone: string;
  service: string;
  startsAt: Date;
  priceCents: number;
  /** Sessão de pacote deste horário ("3 de 6"); null = não usa pacote */
  session: SessionUse | null;
  /** Já confirmou: o 2º aviso vai só como lembrete, sem pedir confirmação */
  confirmed: boolean;
  /** Sinal pedido que ainda falta (centavos); 0 = nada pendente */
  depositLeft: number;
  /** Nome da profissional para {profissional}; vazio no salão com uma só */
  professional: string;
  /** "Sinal não pago" (link vencido) tratado há pouco: não cobra de novo (`recentUnpaidWarning`) */
  unpaidWarned: boolean;
  /** Comprovante deste horário esperando a profissional: não cobra o sinal de novo (`proofUnderReview`) */
  proofPending: boolean;
};

/**
 * Reserva os agendamentos que começam em até `hours` (o 2º aviso da dona): os confirmados (só lembrete) e os
 * que ainda esperam confirmação sem resposta. Com o 1º aviso ligado, só entra quem o recebeu há mais de 2 h e
 * com folga até o horário (lembrete perto demais do atendimento = sem reforço). Com o 1º aviso desligado,
 * entra quem foi agendado antes da janela do 2º (agendou em cima da hora = já recebeu a confirmação).
 * Nunca cancela nada.
 */
export async function claimNudges(tx: Tx, now: Date, hours: number, firstOn = true): Promise<Due[]> {
  const iso = now.toISOString();
  const until = new Date(now.getTime() + hours * 3600_000).toISOString();
  const firstOff = !firstOn;
  const rows = await tx.execute<{
    id: string;
    tenant_id: string;
    client_id: string;
    client: string;
    phone: string;
    service: string;
    starts_at: Date;
    price_cents: number;
    session: unknown;
    confirmed: boolean;
    deposit_left: number;
    professional: string | null;
    team_size: number;
    unpaid_warned: boolean;
    proof_pending: boolean;
  }>(sql`
    with claimed as (
      update appointments set nudge_sent_at = ${iso}
      where id in (
        select id from appointments
        where nudge_sent_at is null and cancel_asked_at is null
          and deposit_link_at is null
          and awaiting_owner = false
          and public_hold_until is null
          and (status = 'confirmed' or (status = 'pending_confirmation' and reply_at is null))
          and (
            (reminder_sent_at is not null
              and reminder_sent_at <= ${iso}::timestamptz - interval '2 hours'
              and reminder_sent_at <= starts_at - make_interval(hours => ${hours}))
            or (${firstOff} and reminder_sent_at is null
              and created_at <= starts_at - make_interval(hours => ${hours}))
          )
          and starts_at > ${iso} and starts_at <= ${until}
          and client_id not in (select id from clients where opted_out_at is not null or phone_e164 is null)
        for update skip locked)
      returning id, tenant_id, client_id, starts_at, service_id, price_cents, client_package_id, status, deposit_requested_cents, professional_id)
    select c.id, c.tenant_id, c.client_id, c.starts_at, c.price_cents,
      ${sessionUseSql(sql`c.id`, sql`c.client_package_id`, sql`c.starts_at`)} as session, cl.name as client, cl.phone_e164 as phone,
      s.name as service, c.status = 'confirmed' as confirmed,
      greatest(coalesce(c.deposit_requested_cents, 0) - ${paidCentsOf(sql`c.id`)}, 0) as deposit_left,
      p.display_name as professional,
      (select count(*)::int from professionals q where q.tenant_id = c.tenant_id and q.active) as team_size,
      ${recentUnpaidWarning(sql`c.id`, now)} as unpaid_warned,
      ${proofUnderReview(sql`c.id`, now)} as proof_pending
    from claimed c join clients cl on cl.id = c.client_id join services s on s.id = c.service_id
    left join professionals p on p.id = c.professional_id
    order by c.starts_at`);
  return rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    clientId: r.client_id,
    client: r.client,
    phone: r.phone,
    service: r.service,
    startsAt: new Date(r.starts_at),
    priceCents: Number(r.price_cents),
    session: parseSessionUse(r.session),
    confirmed: r.confirmed === true,
    depositLeft: Number(r.deposit_left ?? 0),
    professional: professionalLabel(r.professional, r.team_size),
    unpaidWarned: r.unpaid_warned === true,
    proofPending: r.proof_pending === true,
  }));
}

const release = (tx: Tx, ids: string[]) =>
  ids.length
    ? tx.execute(
        sql`update appointments set nudge_sent_at = null where id in (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`,
      )
    : Promise.resolve();

export type NudgeRun = { sent: number; failed: number; offline: boolean };

/** 2º aviso de um estúdio (só se a dona ligou). Quem falhar volta para a fila; fora do horário não envia. */
export async function sendNudges(tx: Tx, port: MessagingPort, now: Date): Promise<NudgeRun> {
  if (isQuietHour(now)) return { sent: 0, failed: 0, offline: false };
  const { first, secondHours } = await getReminderSettings(tx);
  if (secondHours === null) return { sent: 0, failed: 0, offline: false };
  const due = await claimNudges(tx, now, secondHours, first);
  if (due.length === 0) return { sent: 0, failed: 0, offline: false };
  // RLS: na transação do estúdio só a linha dele aparece
  const [salon] = await tx
    .select({
      name: tenants.name,
      template: tenants.secondReminderTemplate,
      fullName: tenants.clientNameFull,
      address: tenants.address,
      packageLine: tenants.packageLine,
      pixKey: tenants.pixKey,
      depositMode: tenants.depositMode,
      depositOn: tenants.depositDueNotice,
      depositTemplate: tenants.depositDueTemplate,
    })
    .from(tenants);
  const failedIds: string[] = [];
  let sent = 0;
  let rejected = 0;
  // Motivo que derrubou a rodada (WhatsApp offline ou sem saldo): quem sobrou falha pelo mesmo
  let stopped: FailReason | null = null;
  const recordFailure = (a: Due, reason: FailReason) =>
    recordSendFailure(tx, { tenantId: a.tenantId, appointmentId: a.id, kind: "nudge", reason, now });
  for (const a of due) {
    if (stopped) {
      failedIds.push(a.id);
      await recordFailure(a, stopped);
      continue;
    }
    try {
      const data = {
        ...a,
        session: salon?.packageLine ? a.session : null,
        deposit: a.depositLeft > 0 ? { cents: a.depositLeft, pixKey: salon?.pixKey } : null,
      };
      const opts = salon && { ...salon, mapUrl: mapLinkUrl(a.tenantId) };
      // Sinal pendente: vai o aviso do sinal no lugar do lembrete. Não sai se está desligado na Central ou se o
      // aviso de link vencido ("sinal não pago") acabou de ser tratado: nunca as duas cobranças juntas
      const due = isDepositDue(data, a.confirmed);
      if (due && (a.unpaidWarned || (salon && !salon.depositOn))) continue;
      // Comprovante esperando a profissional: vai o lembrete normal, sem cobrar de quem diz que já pagou
      const charge = due && !a.proofPending;
      const { text, id } = charge
        ? await sendDepositDue(
            tx,
            a.id,
            { ...data, deposit: data.deposit! },
            { ...opts, template: salon?.depositTemplate },
            now,
            (t, notice) => port.sendNotice(a.phone, notice),
          )
        : await (async () => {
            const t = secondReminderText(a.proofPending ? { ...data, deposit: null } : data, now, opts, a.confirmed);
            const notice = buildNotice("lembrete", t, noticeVars(data, now, opts, "word"));
            return { text: t, ...(await port.sendNotice(a.phone, notice)) };
          })();
      sent++;
      await tx
        .transaction((sp) =>
          recordMessage(sp, a.tenantId, {
            clientId: a.clientId,
            appointmentId: a.id,
            direction: "out",
            kind: "reminder",
            body: text,
            externalId: id,
            createdAt: now,
          }),
        )
        .catch((e) => console.error(JSON.stringify({ level: "warn", msg: "nudge_record_failed", ...errCode(e) })));
    } catch (e) {
      console.error(
        JSON.stringify({ level: "warn", msg: "nudge_send_failed", appointment: a.id, reason: sendFailReason(e) }),
      );
      // Recusado (número sem WhatsApp): fica marcado como tentado e não volta para a fila, senão repete a cada 5 min
      if (e instanceof MessagingRejectedError) rejected++;
      else failedIds.push(a.id);
      const reason = failReasonOf(e);
      await recordFailure(a, reason);
      if (e instanceof MessagingOfflineError) stopped = reason;
    }
  }
  await release(tx, failedIds);
  return { sent, failed: failedIds.length + rejected, offline: stopped !== null };
}
