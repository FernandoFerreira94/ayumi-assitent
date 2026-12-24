import "server-only";
import { and, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import type { MessagingPort } from "@/features/messaging/port";
import { isWhatsAppConnected, loadWaTenants, type WaTenant } from "@/features/messaging/provider";
import { sendPendingReplies } from "@/features/messaging/pending";
import { sendDueCancelNotices } from "@/features/messaging/cancel-send";
import { sendDueDepositNotices } from "@/features/messaging/deposit-send";
import { sendDueBookingRetries } from "@/features/messaging/booking-send";
import { sendDuePayInstructions } from "@/features/messaging/pay-instructions";
import { sendDueRescheduleNotices } from "@/features/messaging/reschedule-send";
import { expireRescheduleOffers } from "@/features/reschedule-offers/expire";
import { sendQueuedRescheduleOffers } from "@/features/reschedule-offers/send";
import { sendDueDepositLinks } from "@/features/payments/scheduled-link";
import { sendDuePackageBalanceLinks, sendDuePackageLinks } from "@/features/payments/package-link";
import { sendUnpaidDepositWarnings } from "@/features/payments/unpaid-warning";
import type { PushPort } from "@/features/push/port";
import { membersOf } from "@/features/team/membership";
import { getReminderSettings, sendReminders, type ReminderRun } from "./core";
import { notifyNoReplies } from "./no-reply";
import { sendNudges } from "./nudge";
import { sendDueBroadcasts } from "@/features/broadcasts/send";
import { errCode } from "@/lib/log";

/**
 * Uma rodada para todos os estúdios: 1º aviso, 2º aviso, respostas guardadas da noite e, com `push`, o aviso à dona de quem não respondeu.
 * Erros de um estúdio não param os outros.
 */
export async function runReminders(
  portFor: (tenant: WaTenant) => Promise<MessagingPort | null>,
  now = new Date(),
  push: PushPort | null = null,
): Promise<ReminderRun> {
  // Conta só para consulta: nenhuma mensagem automática sai (decisão 07/12)
  const all = await loadWaTenants(getDb(), and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total: ReminderRun = { sent: 0, failed: 0, offline: false };
  for (const t of all) {
    // Só o WhatsApp do próprio estúdio: nunca enviar pelo de outro salão
    if (!isWhatsAppConnected(t)) continue; // estúdio sem WhatsApp conectado
    const port = await portFor(t);
    if (!port) continue;
    try {
      // Equipe (só quando há push), lida fora de `withTenant`. Salão sem logins (não deveria existir) ou leitura que
      // falha mantém o aviso para todos os aparelhos
      const found = push ? await membersOf(t.id).catch(() => []) : [];
      const members = found.length ? found : undefined;
      // Avisos de remarcação que a tela não mandou (app fechado no Desfazer, nova tentativa): antes do lembrete,
      // porque o aviso dentro da janela já vale como 1º aviso
      const rs = await withTenant(t.id, (tx) => sendDueRescheduleNotices(tx, t.id, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "reschedule_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0 };
      });
      // Opções de horário para remarcar: as guardadas da noite saem às 6h; as sem resposta há 12 h viram aviso
      await withTenant(t.id, (tx) => sendQueuedRescheduleOffers(tx, t.id, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "reoffer_queue_failed", tenant: t.id, ...errCode(e) }));
      });
      await withTenant(t.id, (tx) => expireRescheduleOffers(tx, now, push, members)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "reoffer_expire_failed", tenant: t.id, ...errCode(e) }));
      });
      // Avisos de cancelamento (a dona deixou "Avisar a cliente" ligado), depois do Desfazer
      const cs = await withTenant(t.id, (tx) => sendDueCancelNotices(tx, t.id, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "cancel_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0 };
      });
      // Sinal recebido (a dona deixou "Avisar a cliente" ligado), depois do Desfazer: antes do 1º aviso, que então
      // sai só como lembrete (o horário ficou confirmado)
      const ds = await withTenant(t.id, (tx) => sendDueDepositNotices(tx, t.id, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "deposit_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0 };
      });
      // Link do sinal (Mercado Pago) vencido sem pagamento: aviso único com link novo e push ao responsável
      const us = await withTenant(t.id, (tx) => sendUnpaidDepositWarnings(tx, t.id, port, push, now)).catch((e) => {
        console.error(
          JSON.stringify({ level: "warn", msg: "unpaid_warning_tenant_failed", tenant: t.id, ...errCode(e) }),
        );
        return { sent: 0, ownerOnly: 0, failed: 0 };
      });
      // Link do sinal agendado que chegou na hora: manda a cobrança (o 1º aviso só sai depois do link)
      const ls = await sendDueDepositLinks(t.id, now, push).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "deposit_link_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0, skipped: 0 };
      });
      // Link de pagamento de pacote agendado que chegou na hora
      const pl = await sendDuePackageLinks(t.id, now, push).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "package_link_tenant_failed", tenant: t.id, ...errCode(e) }));
        return 0;
      });
      // Link do restante do pacote agendado que chegou na hora
      const pb = await sendDuePackageBalanceLinks(t.id, now, push).catch((e) => {
        console.error(
          JSON.stringify({ level: "warn", msg: "package_balance_link_tenant_failed", tenant: t.id, ...errCode(e) }),
        );
        return 0;
      });
      // Mensagens de agendamento que falharam por instabilidade (rede, 5xx): nova tentativa, antes do 1º aviso
      const bs = await sendDueBookingRetries(t.id, now).catch((e) => {
        console.error(
          JSON.stringify({ level: "warn", msg: "booking_retry_tenant_failed", tenant: t.id, ...errCode(e) }),
        );
        return { sent: 0, failed: 0 };
      });
      // "Como pagar" que não saiu ou não chegou (sem Pix, código Pix que falhou, mensagem com falha): reenvia e avisa a responsável
      const ps = await sendDuePayInstructions(t.id, now, push).catch((e) => {
        console.error(
          JSON.stringify({ level: "warn", msg: "pay_instructions_tenant_failed", tenant: t.id, ...errCode(e) }),
        );
        return { sent: 0, failed: 0 };
      });
      const r = await withTenant(t.id, (tx) => sendReminders(tx, port, now));
      r.sent += rs.sent + cs.sent + ds.sent + us.sent + ls.sent + pl + pb + bs.sent + ps.sent;
      r.failed += rs.failed + cs.failed + ds.failed + us.failed + ls.failed + bs.failed + ps.failed;
      // Reforço único de confirmação (mesma rodada de 5 min); falha aqui não derruba o lembrete
      const n = await withTenant(t.id, (tx) => sendNudges(tx, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "nudge_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0, offline: false };
      });
      // Respostas que a cliente recebeu à noite ficaram guardadas: saem às 6h
      const p = await withTenant(t.id, (tx) => sendPendingReplies(tx, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "pending_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0, offline: false };
      });
      // Divulgação aberta (plano Empresa): um lote por rodada, só em horário comercial; falha aqui não derruba o resto
      const pr = await withTenant(t.id, (tx) => sendDueBroadcasts(tx, t.id, port, now)).catch((e) => {
        console.error(JSON.stringify({ level: "warn", msg: "broadcast_tenant_failed", tenant: t.id, ...errCode(e) }));
        return { sent: 0, failed: 0, skipped: 0, offline: false };
      });
      n.sent += pr.sent;
      n.failed += pr.failed;
      n.offline ||= pr.offline;
      n.sent += p.sent;
      n.failed += p.failed;
      n.offline ||= p.offline;
      if (push) {
        await withTenant(t.id, async (tx) =>
          notifyNoReplies(tx, push, now, (await getReminderSettings(tx)).secondHours, members),
        ).catch((e) =>
          console.error(JSON.stringify({ level: "warn", msg: "no_reply_tenant_failed", tenant: t.id, ...errCode(e) })),
        );
      }
      r.sent += n.sent;
      r.failed += n.failed;
      r.offline ||= n.offline;
      total.sent += r.sent;
      total.failed += r.failed;
      total.offline ||= r.offline;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "reminders_tenant_failed", tenant: t.id, ...errCode(e) }));
      total.failed++;
    }
  }
  return total;
}
