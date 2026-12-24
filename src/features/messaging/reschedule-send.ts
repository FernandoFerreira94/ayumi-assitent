import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { SCHEDULE_RESET, serviceLabel, type RescheduleNotice } from "@/features/appointments/core";
import { OPTIONS, noticeVars, rescheduleText } from "@/features/reminders/text";
import { DEFAULT_REMINDER_HOURS } from "@/features/reminders/core";
import { log, errCode } from "@/lib/log";
import { MessagingOfflineError, MessagingQuotaError, MessagingRejectedError, sendFailReason, type MessagingPort } from "./port";
import { buildNotice } from "./notice";
import { recordMessage } from "./store";
import { paidCentsSql } from "@/features/wallet/core";
import type { RescheduleNoticeResult } from "./reschedule-result";
import { mapLinkUrl } from "@/features/salon/map-link";

/** Falha temporária (rede, 5xx): o aviso volta para a fila e o worker tenta de novo depois deste tempo. */
export const RETRY_MS = 5 * 60_000;

/**
 * Manda (uma vez) o aviso de remarcação pendente do atendimento. Nunca lança: o horário já mudou e a falha só
 * vira um aviso para a profissional.
 *
 * Idempotência: o pendente (`reschedule_notice_at`) é tomado num UPDATE atômico; quem chega depois (outra aba, o
 * worker) encontra nada a fazer. Só avisa se o horário for diferente do que a cliente conhece
 * (`notified_starts_at`): arrastar e Desfazer não manda nada.
 *
 * `confirmed`: a cliente escolheu o horário e já o viu confirmado na tela (remarcação pelo link). O horário segue
 * confirmado, o aviso não pede 1/2/3 e a falha temporária não volta para a fila: a nova rodada, sem esta opção,
 * reabriria a confirmação.
 */
export async function sendRescheduleNotice(
  tx: Tx,
  tenantId: string,
  appointmentId: string,
  port: MessagingPort | null,
  now = new Date(),
  opts: { confirmed?: boolean } = {},
): Promise<RescheduleNoticeResult> {
  try {
    const [claimed] = await tx
      .update(appointments)
      .set({ rescheduleNoticeAt: null })
      .where(
        and(
          eq(appointments.id, appointmentId),
          isNotNull(appointments.rescheduleNoticeAt),
          lte(appointments.rescheduleNoticeAt, now),
        ),
      )
      .returning({ id: appointments.id });
    if (!claimed) return "none";
    const [a] = await tx
      .select({
        clientId: clients.id,
        client: clients.name,
        phone: clients.phoneE164,
        optedOut: clients.optedOutAt,
        service: serviceLabel,
        startsAt: appointments.startsAt,
        notifiedStartsAt: appointments.notifiedStartsAt,
        status: appointments.status,
        priceCents: appointments.priceCents,
        paidCents: paidCentsSql,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, appointmentId));
    if (!a) return "none";
    const result = await (async (): Promise<RescheduleNoticeResult> => {
      if (a.notifiedStartsAt && a.notifiedStartsAt.getTime() === a.startsAt.getTime()) return "unchanged";
      if (!["pending_confirmation", "confirmed", "reschedule_requested"].includes(a.status)) return "none";
      if (a.startsAt <= now) return "none";
      // O horário mudou de verdade: o que a cliente respondeu/recebeu era do horário antigo (vale mesmo sem aviso:
      // desligado, SAIR ou sem WhatsApp). Antes disso o arraste não mexeu em nada, para o Desfazer não custar nada.
      const reset = opts.confirmed ? { ...SCHEDULE_RESET, status: "confirmed" as const } : SCHEDULE_RESET;
      await tx.update(appointments).set(reset).where(eq(appointments.id, appointmentId));
      a.status = reset.status;
      const [t] = await tx
        .select({
          on: tenants.rescheduleNotice,
          template: tenants.rescheduleTemplate,
          name: tenants.name,
          fullName: tenants.clientNameFull,
          address: tenants.address,
          first: tenants.firstReminder,
          hours: tenants.reminderHours,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId));
      if (!t?.on) return "off";
      // Cliente respondeu SAIR: nada automático
      if (a.optedOut) return "opted_out";
      // Cliente sem telefone (ex.: marca pelo Instagram): não tem para onde mandar
      if (!a.phone) return "no_phone";
      // Estúdio sem WhatsApp do próprio número: não envia
      if (!port) return "no_whatsapp";
      const body = rescheduleText(a, now, {
        template: t.template,
        name: t.name,
        fullName: t.fullName,
        address: t.address,
        mapUrl: mapLinkUrl(tenantId),
      });
      // Horário novo já dentro da janela do 1º aviso: este aviso vale como o 1º (pede a confirmação com 1/2/3),
      // senão o worker mandaria o lembrete logo em seguida
      const asReminder = asFirstReminder(a, t, now);
      // Já confirmado na tela e dentro da janela: o lembrete logo em seguida só repetiria este aviso
      const countsAsFirst = asReminder || (!!opts.confirmed && inFirstWindow(a.startsAt, t, now));
      const text = asReminder ? [body, ...OPTIONS].join("\n") : body;
      try {
        const res = await port.sendNotice(
          a.phone,
          buildNotice("remarcacao", text, noticeVars(a, now, { name: t.name, fullName: t.fullName })),
        );
        await tx
          .update(appointments)
          .set({ notifiedStartsAt: a.startsAt, ...(countsAsFirst ? { reminderSentAt: now } : {}) })
          .where(eq(appointments.id, appointmentId));
        // Já saiu: falha ao gravar na conversa não pode virar "não enviada"
        await tx
          .transaction((sp) =>
            recordMessage(sp, tenantId, {
              clientId: a.clientId,
              appointmentId,
              direction: "out",
              kind: "reminder",
              body: text,
              externalId: res.id,
              createdAt: now,
            }),
          )
          .catch((e) => log("warn", "reschedule_notice_record_failed", errCode(e)));
        return "sent";
      } catch (e) {
        log("warn", "reschedule_notice_send_failed", { appointment: appointmentId, reason: sendFailReason(e) });
        // Sem saldo estende "offline", mas o aviso não pode se perder: volta para a fila até o horário passar
        if (e instanceof MessagingOfflineError && !(e instanceof MessagingQuotaError)) return "offline";
        if (e instanceof MessagingRejectedError) return "invalid_number";
        // Confirmado na tela: não volta para a fila nem sem saldo, porque a nova rodada reabriria a confirmação
        if (opts.confirmed) return "error";
        // Temporária ou sem saldo: volta para a fila; o worker tenta de novo (o horário novo continua valendo)
        await tx
          .update(appointments)
          .set({ rescheduleNoticeAt: new Date(now.getTime() + RETRY_MS) })
          .where(eq(appointments.id, appointmentId));
        return "retry";
      }
    })();
    log(result === "sent" || result === "unchanged" || result === "none" ? "info" : "warn", "reschedule_notice", {
      appointment: appointmentId,
      result,
    });
    return result;
  } catch (e) {
    log("warn", "reschedule_notice_error", errCode(e));
    return "error";
  }
}

/**
 * Aviso de um horário que já ficou confirmado (a cliente escolheu pelo link, ou a equipe aceitou o que ela pediu). A
 * gravação não deixa aviso na fila, porque o worker reabriria a confirmação: ele entra e sai nesta transação. Se o
 * horário já mudou de novo, não é mais o que a cliente escolheu: "none".
 */
export async function sendConfirmedRescheduleNotice(
  tx: Tx,
  tenantId: string,
  appointmentId: string,
  startsAt: Date,
  port: MessagingPort | null,
  now = new Date(),
): Promise<RescheduleNoticeResult> {
  const [mine] = await tx
    .update(appointments)
    .set({ rescheduleNoticeAt: now })
    .where(
      and(eq(appointments.id, appointmentId), eq(appointments.startsAt, startsAt), eq(appointments.status, "confirmed")),
    )
    .returning({ id: appointments.id });
  return mine ? sendRescheduleNotice(tx, tenantId, appointmentId, port, now, { confirmed: true }) : "none";
}

/** O aviso conta como 1º aviso quando ele está ligado, o horário já entrou na janela e falta a confirmação. */
export function asFirstReminder(
  a: { status: string; startsAt: Date },
  t: { first: boolean; hours: number | null },
  now: Date,
): boolean {
  return a.status === "pending_confirmation" && inFirstWindow(a.startsAt, t, now);
}

/** O 1º aviso está ligado e o horário já entrou na janela dele. */
function inFirstWindow(startsAt: Date, t: { first: boolean; hours: number | null }, now: Date): boolean {
  const hours = t.hours ?? DEFAULT_REMINDER_HOURS;
  return t.first && startsAt.getTime() <= now.getTime() + hours * 3600_000;
}

/**
 * "Editar sem avisar" com o horário novo já dentro da janela do 1º aviso: o lembrete sairia logo em seguida e
 * esconderia a remarcação. Então o aviso de remarcação sai, valendo como o 1º aviso (uma mensagem só).
 */
export function editNotice(
  chosen: RescheduleNotice,
  startsAt: Date,
  t: { first: boolean; hours: number | null },
  now: Date,
): RescheduleNotice {
  if (chosen !== "skip") return chosen;
  return asFirstReminder({ status: "pending_confirmation", startsAt }, t, now) ? "now" : chosen;
}

/** `editNotice` com os ajustes de lembrete do estúdio (1º aviso ligado e quantas horas antes). */
export async function effectiveEditNotice(
  tx: Tx,
  tenantId: string,
  startsAt: Date,
  chosen: RescheduleNotice,
  now = new Date(),
): Promise<RescheduleNotice> {
  if (chosen !== "skip") return chosen;
  const [t] = await tx
    .select({ first: tenants.firstReminder, hours: tenants.reminderHours })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return t ? editNotice(chosen, startsAt, t, now) : chosen;
}

/** Rodada do worker: avisos vencidos que a tela não mandou (app fechado antes do fim do Desfazer, ou nova tentativa). */
export async function sendDueRescheduleNotices(
  tx: Tx,
  tenantId: string,
  port: MessagingPort,
  now = new Date(),
): Promise<{ sent: number; failed: number }> {
  const due = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(isNotNull(appointments.rescheduleNoticeAt), lte(appointments.rescheduleNoticeAt, now)))
    .orderBy(sql`${appointments.rescheduleNoticeAt}`)
    .limit(50);
  let sent = 0;
  let failed = 0;
  for (const { id } of due) {
    const r = await sendRescheduleNotice(tx, tenantId, id, port, now);
    if (r === "sent") sent++;
    else if (r === "retry" || r === "offline" || r === "invalid_number" || r === "error") failed++;
  }
  return { sent, failed };
}
