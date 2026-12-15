import "server-only";
import { receiverForAppointment } from "@/features/payments/receiver";
import { and, desc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, messages, tenants } from "@/db/schema";
import { sendDepositLinkNow } from "@/features/payments/scheduled-link";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { isQuietHour } from "@/features/reminders/quiet";
import { clientCall, slotLabel } from "@/features/reminders/text";
import { paidCentsSql } from "@/features/wallet/core";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { formatBRL, todayStr } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { loadWaTenant, messagingForTenant } from "./provider";
import {
  PAY_MAX_TRIES,
  PAY_MIN_LEAD_MS,
  PAY_STUCK_MS,
  payPush,
  payRetryAt,
  setPayState,
  type PayState,
} from "./pay-state";
import { buildNotice } from "./notice";
import { sendNoticeDirect } from "./send";
import { recordMessage } from "./store";

type Run = { sent: number; failed: number };

/** Responsável avisada (uma vez por horário e causa: a `tag` troca a notificação em vez de empilhar). */
async function notifyOwner(
  tenantId: string,
  push: PushPort | null,
  a: { id: string; client: string; startsAt: Date },
  code: ErrorCode | undefined,
  now: Date,
) {
  if (!push) return;
  const text = payPush(code, a.client.split(" ")[0] ?? a.client, slotLabel(a.startsAt, now));
  await withTenant(tenantId, (tx) =>
    sendToAll(tx, push, { ...text, url: `/agenda?d=${todayStr(a.startsAt)}`, tag: `instrucoes-${a.id}-${code ?? "falha"}` }),
  ).catch((e) => log("warn", "pay_instructions_push_failed", errCode(e)));
}

/** Reenvia só o código Pix copia e cola (a 2ª mensagem). */
async function resendCode(
  tenantId: string,
  appointmentId: string,
): Promise<{ ok: true } | { ok: false; code: ErrorCode }> {
  const [t] = await getDb()
    .select({ fullName: tenants.clientNameFull })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const [a] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        clientId: clients.id,
        client: clients.name,
        phone: clients.phoneE164,
        requested: appointments.depositRequestedCents,
        paid: paidCentsSql,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(eq(appointments.id, appointmentId)),
  );
  const wa = await loadWaTenant(getDb(), tenantId);
  const port = wa ? await messagingForTenant(wa) : null;
  const left = a ? (a.requested ?? 0) - a.paid : 0;
  const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
  const code =
    a && left > 0 ? pixCopyPaste({ key: receiver?.pixKey, name: receiver?.name, city: receiver?.city, cents: left }) : null;
  // Nada a reenviar (pagou, sem chave reconhecida, sem telefone): o estado só se limpa
  if (!a?.phone || !code) return { ok: true };
  // Modelo "cobranca": o código copia e cola vai no lugar do link
  const notice = buildNotice("cobranca", code, {
    nome: clientCall(a.client, t?.fullName),
    valor: formatBRL(left),
    link: code,
  });
  const res = await sendNoticeDirect(port, a.phone, notice);
  if (!res.ok) return { ok: false, code: res.code };
  await withTenant(tenantId, (tx) =>
    recordMessage(tx, tenantId, {
      clientId: a.clientId,
      appointmentId,
      direction: "out",
      kind: "auto_reply",
      body: code,
      externalId: res.data.id,
    }),
  ).catch((e) => log("warn", "pay_instructions_code_record_failed", errCode(e)));
  return { ok: true };
}

/**
 * Passo 1: reservas com sinal em aberto cuja última mensagem automática não chegou (delivery failed, ou aceita pelo
 * WhatsApp mas sem confirmação há 15 min, uma vez só) viram "resend". Quem já gastou as 3 tentativas e continua sem
 * chegar vira "failed" e a responsável é avisada.
 */
async function flagUndelivered(tenantId: string, push: PushPort | null, now: Date): Promise<void> {
  const open = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: appointments.id,
        tries: appointments.payInstructionsTries,
        startsAt: appointments.startsAt,
        client: clients.name,
        requested: appointments.depositRequestedCents,
        paid: paidCentsSql,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(
        and(
          eq(appointments.status, "pending_confirmation"),
          isNull(appointments.payInstructionsState),
          gt(appointments.depositRequestedCents, 0),
          gt(appointments.startsAt, new Date(now.getTime() + PAY_MIN_LEAD_MS)),
        ),
      ),
  );
  const unpaid = open.filter((a) => a.paid < (a.requested ?? 0));
  if (!unpaid.length) return;
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: messages.appointmentId, delivery: messages.delivery, createdAt: messages.createdAt })
      .from(messages)
      .where(
        and(
          inArray(messages.appointmentId, unpaid.map((a) => a.id)),
          eq(messages.direction, "out"),
          eq(messages.kind, "auto_reply"),
        ),
      )
      .orderBy(desc(messages.createdAt)),
  );
  // Ordenado do mais novo ao mais velho: a primeira de cada horário é a última mensagem automática dele
  const last = new Map<string, (typeof rows)[number]>();
  for (const m of rows) if (m.id && !last.has(m.id)) last.set(m.id, m);
  for (const a of unpaid) {
    const m = last.get(a.id);
    if (!m) continue;
    const stuck =
      a.tries === 0 &&
      (m.delivery === "pending" || m.delivery === "sent") &&
      now.getTime() - m.createdAt.getTime() > PAY_STUCK_MS;
    if (m.delivery !== "failed" && !stuck) continue;
    if (a.tries >= PAY_MAX_TRIES) {
      await setPayState(tenantId, a.id, "failed");
      await notifyOwner(tenantId, push, a, undefined, now);
    } else await setPayState(tenantId, a.id, "resend");
  }
}

/**
 * Rodada do worker: entrega o "como pagar" que não saiu ou não chegou. Reaproveita sendDepositLinkNow (trava de 60 s,
 * SAIR, telefone, WhatsApp do estúdio). Falha de instabilidade tenta de novo em 5 min, até 3 vezes; desconectado,
 * número recusado ou tentativas esgotadas: para e avisa a responsável (push). Sem forma de pagar: espera e avisa uma vez.
 */
export async function sendDuePayInstructions(
  tenantId: string,
  now = new Date(),
  push: PushPort | null = null,
): Promise<Run> {
  const run: Run = { sent: 0, failed: 0 };
  if (isQuietHour(now)) return run;
  await flagUndelivered(tenantId, push, now).catch((e) => log("warn", "pay_instructions_flag_failed", errCode(e)));
  const due = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: appointments.id,
        state: appointments.payInstructionsState,
        tries: appointments.payInstructionsTries,
        notifiedAt: appointments.payInstructionsNotifiedAt,
        startsAt: appointments.startsAt,
        client: clients.name,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(
        and(
          eq(appointments.status, "pending_confirmation"),
          inArray(appointments.payInstructionsState, ["nopay", "code", "resend"] satisfies PayState[]),
          or(isNull(appointments.payInstructionsRetryAt), lte(appointments.payInstructionsRetryAt, now)),
          gt(appointments.startsAt, new Date(now.getTime() + PAY_MIN_LEAD_MS)),
        ),
      ),
  );
  for (const a of due) {
    let code: ErrorCode | undefined;
    let outcome: "sent" | "wait" | "closed" | "failed" = "sent";
    let codeFailed = false;
    if (a.state === "code") {
      const r = await resendCode(tenantId, a.id);
      if (!r.ok) {
        outcome = "failed";
        code = r.code;
      }
    } else {
      const o = await sendDepositLinkNow(tenantId, a.id, now);
      codeFailed = !!o.codeFailed;
      if (o.r === "skipped") outcome = o.code === "MESSAGE_JUST_SENT" ? "wait" : "closed";
      else if (o.r === "failed") {
        outcome = "failed";
        code = o.code;
      }
    }
    if (outcome === "wait") continue;
    if (outcome === "closed") {
      await setPayState(tenantId, a.id, null);
      continue;
    }
    if (outcome === "sent") {
      run.sent++;
      // sendDepositLinkNow já marcou "code" se o código falhou; do contrário, está tudo entregue
      if (!codeFailed) await setPayState(tenantId, a.id, null, { tries: a.state === "resend" ? a.tries + 1 : a.tries });
      continue;
    }
    if (code === "PAY_NO_WAY") {
      // Continua esperando a dona cadastrar a chave; o aviso sai uma vez
      if (!a.notifiedAt) {
        await withTenant(tenantId, (tx) =>
          tx.update(appointments).set({ payInstructionsNotifiedAt: now }).where(eq(appointments.id, a.id)),
        ).catch((e) => log("warn", "pay_instructions_notified_mark_failed", errCode(e)));
        await notifyOwner(tenantId, push, a, code, now);
      }
      continue;
    }
    if (code === "WHATSAPP_UNAVAILABLE" && a.tries + 1 < PAY_MAX_TRIES) {
      await setPayState(tenantId, a.id, a.state, { retryAt: payRetryAt(now), tries: a.tries + 1 });
      continue;
    }
    run.failed++;
    await setPayState(tenantId, a.id, "failed", { tries: a.tries + 1 });
    await notifyOwner(tenantId, push, a, code === "WHATSAPP_UNAVAILABLE" ? undefined : code, now);
  }
  return run;
}
