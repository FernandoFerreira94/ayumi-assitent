import { eq, sql } from "drizzle-orm";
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
import { isQuietHour } from "./quiet";
import { isDepositDue, noticeVars, professionalLabel, reminderText } from "./text";
import { proofUnderReview, recentUnpaidWarning, sendDepositDue } from "./deposit-due";
import { errCode } from "@/lib/log";
import { mapLinkUrl } from "@/features/salon/map-link";

export { reminderText } from "./text";

export const DEFAULT_REMINDER_HOURS = 24;

type Due = {
  id: string;
  tenantId: string;
  clientId: string;
  startsAt: Date;
  client: string;
  phone: string;
  service: string;
  /** Valor do atendimento, para a chave {valor} */
  priceCents: number;
  /** Sessão de pacote deste horário ("3 de 6"); null = não usa pacote */
  session: SessionUse | null;
  /** Já confirmado (a dona marcou ou a cliente respondeu antes): o 1º aviso vai só como lembrete, sem pedir confirmação */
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

/** 1º aviso só até 2 h antes do horário. */
export const FIRST_MIN_LEAD_HOURS = 2;

/**
 * Reserva (de forma atômica) os agendamentos que precisam de lembrete agora.
 * O UPDATE ... SKIP LOCKED garante que dois workers nunca peguem o mesmo agendamento.
 */
export async function claimDue(tx: Tx, now: Date, hours = DEFAULT_REMINDER_HOURS): Promise<Due[]> {
  const until = new Date(now.getTime() + hours * 3600_000);
  // Em cima da hora (WhatsApp reconectado, rodada atrasada) não pede confirmação: a confirmação do agendamento já foi
  const from = new Date(now.getTime() + FIRST_MIN_LEAD_HOURS * 3600_000);
  const rows = await tx.execute<{
    id: string;
    tenant_id: string;
    client_id: string;
    starts_at: Date;
    client: string;
    phone: string;
    service: string;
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
      update appointments set reminder_sent_at = ${now.toISOString()}
      where id in (
        select id from appointments
        where reminder_sent_at is null
          and deposit_link_at is null
          and awaiting_owner = false
          and public_hold_until is null
          and status in ('pending_confirmation','confirmed')
          and starts_at > ${from.toISOString()} and starts_at <= ${until.toISOString()}
          and client_id not in (select id from clients where opted_out_at is not null or phone_e164 is null)
        for update skip locked)
      returning id, tenant_id, starts_at, client_id, service_id, price_cents, client_package_id, status, deposit_requested_cents, professional_id)
    select c.id, c.tenant_id, c.client_id, c.starts_at, c.price_cents,
      ${sessionUseSql(sql`c.id`, sql`c.client_package_id`, sql`c.starts_at`)} as session, cl.name as client, cl.phone_e164 as phone, s.name as service,
      c.status = 'confirmed' as confirmed,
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
    startsAt: new Date(r.starts_at),
    client: r.client,
    phone: r.phone,
    service: r.service,
    priceCents: Number(r.price_cents),
    session: parseSessionUse(r.session),
    confirmed: r.confirmed === true,
    depositLeft: Number(r.deposit_left ?? 0),
    professional: professionalLabel(r.professional, r.team_size),
    unpaidWarned: r.unpaid_warned === true,
    proofPending: r.proof_pending === true,
  }));
}

export const release = (tx: Tx, ids: string[]) =>
  ids.length
    ? tx.execute(
        sql`update appointments set reminder_sent_at = null where id in (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`,
      )
    : Promise.resolve();

export type ReminderRun = { sent: number; failed: number; offline: boolean };

/**
 * Envia os lembretes de um estúdio. Quem falhar volta para a fila (reminder_sent_at = null)
 * e será tentado na próxima rodada; se o WhatsApp estiver offline, para na hora.
 */
export async function sendReminders(tx: Tx, port: MessagingPort, now: Date): Promise<ReminderRun> {
  // De 21h às 6h nada sai; o que venceu nesse intervalo sai na primeira rodada das 6h
  if (isQuietHour(now)) return { sent: 0, failed: 0, offline: false };
  if (!(await getReminderSettings(tx)).first) return { sent: 0, failed: 0, offline: false };
  const due = await claimDue(tx, now, await getReminderHours(tx));
  if (due.length === 0) return { sent: 0, failed: 0, offline: false };
  // RLS: na transação do estúdio só a linha dele aparece
  const [salon] = await tx
    .select({
      name: tenants.name,
      template: tenants.reminderTemplate,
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
    recordSendFailure(tx, { tenantId: a.tenantId, appointmentId: a.id, kind: "reminder", reason, now });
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
      // Sinal pendente: no lugar do lembrete vai o aviso do sinal (com link novo). Não sai se está desligado na
      // Central ou se o aviso de link vencido ("sinal não pago") acabou de ser tratado: nunca as duas cobranças juntas
      const due = isDepositDue(data, a.confirmed);
      if (due && (a.unpaidWarned || (salon && !salon.depositOn))) continue;
      // Comprovante esperando a profissional: vai o lembrete normal, sem cobrar de quem diz que já pagou
      const charge = due && !a.proofPending;
      const { text: reminder, id } = charge
        ? await sendDepositDue(
            tx,
            a.id,
            { ...data, deposit: data.deposit! },
            { ...opts, template: salon?.depositTemplate },
            now,
            (t, notice) => port.sendNotice(a.phone, notice),
          )
        : await (async () => {
            const t = reminderText(a.proofPending ? { ...data, deposit: null } : data, now, opts, a.confirmed);
            const notice = buildNotice("lembrete", t, noticeVars(data, now, opts, "word"));
            return { text: t, ...(await port.sendNotice(a.phone, notice)) };
          })();
      sent++;
      // Entra na conversa da cliente. Num savepoint e fora do catch de envio: se gravar falhar,
      // a mensagem já saiu e não pode voltar para a fila (a cliente receberia duas vezes)
      await tx
        .transaction((sp) =>
          recordMessage(sp, a.tenantId, {
            clientId: a.clientId,
            appointmentId: a.id,
            direction: "out",
            kind: "reminder",
            body: reminder,
            externalId: id,
            createdAt: now,
          }),
        )
        .catch((e) => console.error(JSON.stringify({ level: "warn", msg: "reminder_record_failed", ...errCode(e) })));
    } catch (e) {
      console.error(
        JSON.stringify({ level: "warn", msg: "reminder_send_failed", appointment: a.id, reason: sendFailReason(e) }),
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

export const getReminderHours = async (tx: Tx) =>
  (await tx.select({ hours: tenants.reminderHours }).from(tenants))[0]?.hours ?? DEFAULT_REMINDER_HOURS;

/** 1º aviso (ligado ou não, horas antes) e 2º aviso opcional (null = desligado). */
export type ReminderSettings = { first: boolean; hours: number; secondHours: number | null };

export async function getReminderSettings(tx: Tx): Promise<ReminderSettings> {
  const [row] = await tx
    .select({ first: tenants.firstReminder, hours: tenants.reminderHours, second: tenants.secondReminderHours })
    .from(tenants);
  return { first: row?.first ?? true, hours: row?.hours ?? DEFAULT_REMINDER_HOURS, secondHours: row?.second ?? null };
}

/** As mensagens da Central (Ajustes > Mensagens), na ordem da jornada. */
export const MESSAGE_KEYS = ["booking", "first", "second", "deposit", "reschedule", "cancel", "replies"] as const;
export type MessageKey = (typeof MESSAGE_KEYS)[number];

/** Tudo da Central de mensagens: liga/desliga e texto de cada uma, horas dos avisos e como chamar a cliente. */
export type MessageSettings = ReminderSettings & {
  fullName: boolean;
  /** Linha "Sessão 3 de 6 do seu pacote" na confirmação e nos avisos (ligada por padrão) */
  packageLine: boolean;
  bookingOn: boolean;
  bookingTemplate: string | null;
  reminderTemplate: string | null;
  secondTemplate: string | null;
  rescheduleOn: boolean;
  rescheduleTemplate: string | null;
  /** Cliente escolheu um horário oferecido: true = remarca sozinho; false = só avisa a profissional */
  rescheduleOfferAuto: boolean;
  cancelOn: boolean;
  cancelTemplate: string | null;
  replyOn: boolean;
  replyConfirm: string | null;
  replyReschedule: string | null;
  replyCancel: string | null;
  /** Sinal pendente no lugar do 1º/2º aviso (03/12) */
  depositOn: boolean;
  depositTemplate: string | null;
};

const COLUMNS = {
  first: tenants.firstReminder,
  hours: tenants.reminderHours,
  secondHours: tenants.secondReminderHours,
  fullName: tenants.clientNameFull,
  packageLine: tenants.packageLine,
  bookingOn: tenants.bookingNotice,
  bookingTemplate: tenants.bookingTemplate,
  reminderTemplate: tenants.reminderTemplate,
  secondTemplate: tenants.secondReminderTemplate,
  rescheduleOn: tenants.rescheduleNotice,
  rescheduleTemplate: tenants.rescheduleTemplate,
  rescheduleOfferAuto: tenants.rescheduleOfferAuto,
  cancelOn: tenants.cancelNotice,
  cancelTemplate: tenants.cancelTemplate,
  replyOn: tenants.replyNotice,
  replyConfirm: tenants.replyConfirmTemplate,
  replyReschedule: tenants.replyRescheduleTemplate,
  replyCancel: tenants.replyCancelTemplate,
  depositOn: tenants.depositDueNotice,
  depositTemplate: tenants.depositDueTemplate,
} as const;

const FALLBACK: MessageSettings = {
  first: true,
  hours: DEFAULT_REMINDER_HOURS,
  secondHours: null,
  fullName: false,
  packageLine: true,
  bookingOn: true,
  bookingTemplate: null,
  reminderTemplate: null,
  secondTemplate: null,
  rescheduleOn: true,
  rescheduleTemplate: null,
  rescheduleOfferAuto: true,
  cancelOn: true,
  cancelTemplate: null,
  replyOn: true,
  replyConfirm: null,
  replyReschedule: null,
  replyCancel: null,
  depositOn: true,
  depositTemplate: null,
};

export async function getMessageSettings(tx: Tx): Promise<MessageSettings> {
  const [row] = await tx.select(COLUMNS).from(tenants);
  return row ? { ...FALLBACK, ...row } : FALLBACK;
}

/** Grava só o que mudou (uma mensagem por vez na Central). */
export async function saveMessageSettings(tx: Tx, tenantId: string, patch: Partial<MessageSettings>) {
  const keys = (Object.keys(patch) as (keyof MessageSettings)[]).filter((k) => patch[k] !== undefined);
  if (!keys.length) return;
  const set = Object.fromEntries(keys.map((k) => [COLUMN_FIELD[k], patch[k]]));
  await tx.update(tenants).set(set).where(eq(tenants.id, tenantId));
}

/** Nome do campo do Drizzle para cada chave (o mesmo de `tenants`). */
const COLUMN_FIELD: Record<keyof MessageSettings, keyof typeof tenants.$inferInsert> = {
  first: "firstReminder",
  hours: "reminderHours",
  secondHours: "secondReminderHours",
  fullName: "clientNameFull",
  packageLine: "packageLine",
  bookingOn: "bookingNotice",
  bookingTemplate: "bookingTemplate",
  reminderTemplate: "reminderTemplate",
  secondTemplate: "secondReminderTemplate",
  rescheduleOn: "rescheduleNotice",
  rescheduleTemplate: "rescheduleTemplate",
  rescheduleOfferAuto: "rescheduleOfferAuto",
  cancelOn: "cancelNotice",
  cancelTemplate: "cancelTemplate",
  replyOn: "replyNotice",
  replyConfirm: "replyConfirmTemplate",
  replyReschedule: "replyRescheduleTemplate",
  replyCancel: "replyCancelTemplate",
  depositOn: "depositDueNotice",
  depositTemplate: "depositDueTemplate",
};
