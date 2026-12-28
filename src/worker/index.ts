// Processo separado do app (serviço "worker" no Railway): pnpm worker
import { sendAgentAlerts } from "@/features/agenda-ia/notify";
import { realRunDeps, startAgentLoop } from "@/features/agenda-ia/run";
import { PgBoss } from "pg-boss";
import { messagingForTenant } from "@/features/messaging/provider";
import { runReminders } from "@/features/reminders/run";
import { pushFromEnv } from "@/features/push/webpush";
import { runWaitlist } from "@/features/waitlist/run";
import { runOwnerNotices } from "@/features/owner-notices/run";
import { generateMonth } from "@/features/owner-notices/generate";
import { runNoticeMonth } from "@/features/owner-notices/month-run";
import { runBirthdays } from "@/features/clients/birthday-run";
import { runPackageNudges } from "@/features/wallet/package-nudge";
import { runRetention } from "@/features/retention/run";
import { runAutoDone } from "@/features/appointments/auto-done-run";
import { runRecurringExpenses } from "@/features/finance/recurring-run";
import { runHolidays } from "@/features/holidays/run";
import { runFixedSlots } from "@/features/fixed-slots/run";
import { runAgendaChangePush } from "@/features/appointment-history/push-run";
import { collectDigest, notifyAdmins } from "@/features/admin/alerts";
import { digestAlert, gupshupAlert, supportWaAlert, type GupshupAlert } from "@/features/admin/alerts-text";
import { notifyOwner } from "@/features/admin/notify-owner";
import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";
import { createSupportWatch } from "@/features/suporte-ia/watch";
import { nudgeTickets } from "@/features/chamados/nudge";
import { autoCloseTickets, isOptedOut, runTicketOutbox } from "@/features/chamados/outbox";
import { pushTicketNews } from "@/features/chamados/push";
import { diagnose } from "@/features/chamados/agente/diagnose";
import { collectFindings, dbFindingsDeps } from "@/features/chamados/agente/findings";
import { runTicketAgent } from "@/features/chamados/agente/runs";
import { suggestionAlert } from "@/features/chamados/texts";
import { anthropicSupportModel } from "@/features/suporte-ia/agent";
import { getTicketAgentSince } from "@/features/support/contact";
import { supportMessaging } from "@/features/support/messaging";
import { adminIds } from "@/features/admin/access";
import { todayStr } from "@/lib/dates";
import { log as jlog, errCode } from "@/lib/log";
import { adminFromEnv } from "@/features/messaging/evolution-admin";
import { runMetaSync } from "@/features/messaging/meta-sync";
import { gupshupWalletBalance, runGupshupSync } from "@/features/messaging/gupshup-sync";
import { createWalletWatch, tokenAlert } from "@/features/messaging/gupshup-watch";
import { partnerTokenExpiry } from "@/features/messaging/gupshup-token";
import { adminForTenant } from "@/features/messaging/provider";
import { ensureWebhook } from "@/features/whatsapp/webhook";
import { getDb } from "@/db/client";
import { releaseExpiredHolds } from "@/features/public-booking/holds";
import { runPaymentsSync } from "@/features/payments/sync-run";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { mpEnabled } from "@/features/payments/accounts";
import { runBillingSync } from "@/features/billing/sync-run";
import { runExitTasks } from "@/features/billing/exit";
import { createMercadoPagoBilling } from "@/features/billing/mercadopago-billing";
import { billingEnabled, checkoutOpen } from "@/features/billing/flags";
import { realClosureDeps, runAccountClosure } from "@/features/billing/closure-run";
import { runWaAlerts } from "@/features/billing/wa-alerts";
import { pushOwners } from "@/features/push/owners";
import { tenants } from "@/db/schema";
import { isNotNull } from "drizzle-orm";

const QUEUE = "send-reminders";
const PUSH_QUEUE = "push-pendencias";
const NOTICES_QUEUE = "owner-notices";
const NOTICE_MONTH_QUEUE = "notice-month";
const WAITLIST_QUEUE = "waitlist-offers";
const RETENTION_QUEUE = "retention";
const ADMIN_DIGEST_QUEUE = "admin-digest";
const AUTO_DONE_QUEUE = "auto-done";
const RECURRING_QUEUE = "recurring-expenses";
const FIXED_SLOTS_QUEUE = "fixed-slots";
const HOLIDAYS_QUEUE = "holidays";
const PAYMENTS_QUEUE = "payments-sync";
const BILLING_QUEUE = "billing-sync";
const CLOSURE_QUEUE = "account-closure";
const WA_ALERTS_QUEUE = "wa-alerts";
const BIRTHDAYS_QUEUE = "birthdays";
const PACKAGE_NUDGES_QUEUE = "package-nudges";
const META_SYNC_QUEUE = "whatsapp-meta-sync";
const GUPSHUP_SYNC_QUEUE = "whatsapp-gupshup-sync";
const GUPSHUP_TOKEN_QUEUE = "whatsapp-gupshup-token";
const SUPPORT_WATCH_QUEUE = "support-wa-watch";
const AGENDA_CHANGES_QUEUE = "agenda-changes";
const TICKET_OUTBOX_QUEUE = "support-ticket-outbox";
const TICKET_CLOSE_QUEUE = "support-ticket-close";
const TICKET_AGENT_QUEUE = "support-ticket-agent";
const TICKET_NUDGE_QUEUE = "support-ticket-nudge";
const log = ({
  level,
  msg,
  ...rest
}: {
  level: "debug" | "info" | "warn" | "error";
  msg: string;
  [k: string]: unknown;
}) => jlog(level, msg, rest);

/** Rotinas de WhatsApp rodam com a Evolution configurada ou a Meta ou a Gupshup ligadas; salão sem porta é pulado. */
function whatsappConfigured(): boolean {
  const evolution = !!process.env.EVOLUTION_URL && !!process.env.EVOLUTION_API_KEY;
  return evolution || process.env.WHATSAPP_META_ENABLED === "1" || process.env.WHATSAPP_GUPSHUP_ENABLED === "1";
}

async function alertGupshup(a: GupshupAlert): Promise<boolean> {
  const { ntfy, pushed } = await notifyOwner(gupshupAlert(a), { tags: "rotating_light", priority: "high" });
  log({ level: ntfy || pushed ? "info" : "error", msg: "gupshup_alert", kind: a.kind, ntfy, pushed });
  return ntfy || pushed;
}

/** Com a chave desligada não há job: a agenda gravada no pg-boss por uma ligação anterior é apagada. */
async function scheduleGupshup(boss: PgBoss) {
  if (process.env.WHATSAPP_GUPSHUP_ENABLED !== "1") {
    for (const queue of [GUPSHUP_SYNC_QUEUE, GUPSHUP_TOKEN_QUEUE]) await boss.unschedule(queue).catch(() => undefined);
    return;
  }
  // Conferência dos salões e, havendo algum conectado, o saldo da carteira
  const checkWallet = createWalletWatch({ balance: () => gupshupWalletBalance(new Date()), notify: alertGupshup });
  await boss.createQueue(GUPSHUP_SYNC_QUEUE);
  await boss.schedule(GUPSHUP_SYNC_QUEUE, "45 * * * *");
  await boss.work(GUPSHUP_SYNC_QUEUE, async () => {
    const r = await runGupshupSync(pushFromEnv(), new Date());
    if (!r.checked) return;
    log({ level: r.failed ? "warn" : "info", msg: "gupshup_sync_run", ...r });
    await checkWallet(new Date());
  });
  // O token geral é trocado à mão: avisa antes de vencer
  await boss.createQueue(GUPSHUP_TOKEN_QUEUE);
  await boss.schedule(GUPSHUP_TOKEN_QUEUE, "0 12 * * *"); // 09:00 BRT
  await boss.work(GUPSHUP_TOKEN_QUEUE, async () => {
    const alert = tokenAlert(partnerTokenExpiry(), new Date());
    if (alert) await alertGupshup(alert);
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada");
  const boss = new PgBoss(url);
  boss.on("error", (err) => log({ level: "error", msg: "pgboss", err: String(err) }));
  await boss.start();
  await boss.createQueue(QUEUE);
  await boss.schedule(QUEUE, "*/5 * * * *"); // a cada 5 minutos
  await boss.work(QUEUE, async () => {
    if (!whatsappConfigured())
      return log({ level: "warn", msg: "reminders_skipped", reason: "WhatsApp não configurado" });
    // O aviso de "não respondeu" vai junto: depende do horário de cada lembrete, não de uma hora fixa
    const r = await runReminders((t) => messagingForTenant(t), new Date(), pushFromEnv());
    log({ level: r.failed ? "warn" : "info", msg: "reminders_run", ...r });
  });
  // Avisos do dia no celular da dona: folga, resumo da manhã, fim do expediente, semana e datas comemorativas
  await boss.createQueue(NOTICES_QUEUE);
  await boss.schedule(NOTICES_QUEUE, "*/5 * * * *");
  await boss.work(NOTICES_QUEUE, async () => {
    const push = pushFromEnv();
    if (!push) return log({ level: "warn", msg: "owner_notices_skipped", reason: "VAPID não configurado" });
    const r = await runOwnerNotices(push);
    if (r.kinds.length || r.failed) log({ level: r.failed ? "warn" : "info", msg: "owner_notices_run", ...r });
  });
  // Frases do mês dos avisos: uma geração para todos os estabelecimentos, que o dono aprova no Admin
  await boss.createQueue(NOTICE_MONTH_QUEUE);
  await boss.schedule(NOTICE_MONTH_QUEUE, "0 13 * * *"); // 10:00 BRT
  await boss.work(NOTICE_MONTH_QUEUE, async () => {
    // Sem a chave, nem reserva: cada tentativa gasta uma das três gerações do mês
    if (!process.env.ANTHROPIC_API_KEY)
      return log({ level: "warn", msg: "notice_month_skipped", reason: "ANTHROPIC_API_KEY não configurada" });
    const r = await runNoticeMonth({ today: todayStr(), generate: generateMonth, notify: notifyOwner });
    if (r !== "idle") log({ level: r === "failed" ? "warn" : "info", msg: "notice_month_run", result: r });
  });
  // Abriu horário que serve para alguém da lista de espera: push (o sino mostra por conta própria). Idempotente por horário.
  await boss.createQueue(WAITLIST_QUEUE);
  await boss.schedule(WAITLIST_QUEUE, "*/5 * * * *");
  await boss.work(WAITLIST_QUEUE, async () => {
    const push = pushFromEnv();
    if (!push) return log({ level: "warn", msg: "waitlist_skipped", reason: "VAPID não configurado" });
    const r = await runWaitlist(push);
    if (r.sent || r.failed) log({ level: r.failed ? "warn" : "info", msg: "waitlist_run", ...r });
  });
  // A equipe mexeu na agenda de alguém: push para quem atende, já descontado o que foi desfeito
  await boss.createQueue(AGENDA_CHANGES_QUEUE);
  await boss.schedule(AGENDA_CHANGES_QUEUE, "* * * * *");
  await boss.work(AGENDA_CHANGES_QUEUE, async () => {
    const push = pushFromEnv();
    if (!push) return log({ level: "warn", msg: "agenda_changes_skipped", reason: "VAPID não configurado" });
    const r = await runAgendaChangePush(push);
    if (r.sent || r.failed) log({ level: r.failed ? "warn" : "info", msg: "agenda_changes_run", ...r });
    // Agenda automática: chamou a pessoa, 80% e 100% das conversas do mês
    const a = await sendAgentAlerts(push, new Date());
    if (a.sent || a.failed) log({ level: a.failed ? "warn" : "info", msg: "agenda_ai_alerts_run", ...a });
  });
  // Conclui sozinho o que já terminou e ninguém fechou ("Concluído pelo sistema"); não manda WhatsApp
  await boss.createQueue(AUTO_DONE_QUEUE);
  await boss.schedule(AUTO_DONE_QUEUE, "*/5 * * * *");
  await boss.work(AUTO_DONE_QUEUE, async () => {
    const r = await runAutoDone();
    if (r.done || r.failed) log({ level: r.failed ? "warn" : "info", msg: "auto_done_run", ...r });
  });
  // Despesas fixas do mês. Roda todo dia (não só no dia 1): se o worker estiver fora na virada, lança no dia seguinte.
  // Idempotente (cursor last_month); abrir o Financeiro também garante o mês.
  await boss.createQueue(RECURRING_QUEUE);
  await boss.schedule(RECURRING_QUEUE, "10 3 * * *"); // 00:10 BRT
  await boss.work(RECURRING_QUEUE, async () => {
    const r = await runRecurringExpenses();
    if (r.launched || r.failed) log({ level: r.failed ? "warn" : "info", msg: "recurring_expenses_run", ...r });
  });
  // Folgas de feriado: todo dia (antes do horário fixo) e ao subir o worker
  await boss.createQueue(HOLIDAYS_QUEUE);
  await boss.schedule(HOLIDAYS_QUEUE, "5 3 * * *"); // 00:05 BRT
  await boss.work(HOLIDAYS_QUEUE, async () => {
    const r = await runHolidays();
    if (r.added || r.removed || r.failed) log({ level: r.failed ? "warn" : "info", msg: "holidays_run", ...r });
  });
  await boss.send(HOLIDAYS_QUEUE, {});
  // Horário fixo: mantém as próximas 4 semanas marcadas e avisa o dono do dia que não deu. Rodar de novo não repete.
  await boss.createQueue(FIXED_SLOTS_QUEUE);
  await boss.schedule(FIXED_SLOTS_QUEUE, "20 3 * * *"); // 00:20 BRT
  await boss.work(FIXED_SLOTS_QUEUE, async () => {
    const r = await runFixedSlots();
    if (r.created || r.missed || r.failed) log({ level: r.failed ? "warn" : "info", msg: "fixed_slots_run", ...r });
  });
  // Sinal pelo Mercado Pago: confere pagamentos sem aviso e vence links (só com MP_ENABLED)
  await boss.createQueue(PAYMENTS_QUEUE);
  await boss.schedule(PAYMENTS_QUEUE, "*/5 * * * *");
  await boss.work(PAYMENTS_QUEUE, async () => {
    const now = new Date();
    const push = pushFromEnv();
    if (mpEnabled()) {
      const r = await runPaymentsSync(createMercadoPago(), now, push);
      if (r.checked) log({ level: r.failed ? "warn" : "info", msg: "payments_sync_run", ...r });
    }
    // Reserva do link público vencida sem pagar: libera o horário (depois de conferir os pagamentos acima)
    const h = await releaseExpiredHolds(now, push);
    if (h.released) log({ level: "info", msg: "public_holds_released", ...h });
  });
  // Assinatura do Bubbly pelo Mercado Pago: confere o que o aviso perdeu (só com o cadastro aberto)
  await boss.createQueue(BILLING_QUEUE);
  await boss.schedule(BILLING_QUEUE, "*/15 * * * *");
  await boss.work(BILLING_QUEUE, async () => {
    // Conta excluída: cancelar e devolver não depende de o cadastro seguir aberto
    const exit = await runExitTasks(createMercadoPagoBilling());
    if (exit.done || exit.failed) log({ level: exit.failed ? "warn" : "info", msg: "billing_exit_run", ...exit });
    if (!checkoutOpen()) return;
    const r = await runBillingSync(createMercadoPagoBilling());
    if (r.checked) log({ level: r.failed ? "warn" : "info", msg: "billing_sync_run", ...r });
  });
  // Pós-cancelamento: quem passou do fim do período pago entra em "só consulta" e, depois, aviso e limpeza (só com BILLING_ENABLED)
  await boss.createQueue(CLOSURE_QUEUE);
  await boss.schedule(CLOSURE_QUEUE, "0 * * * *");
  await boss.work(CLOSURE_QUEUE, async () => {
    if (!billingEnabled()) return;
    const r = await runAccountClosure(realClosureDeps());
    if (r.enteredReadOnly || r.trialNoticed || r.warned || r.purged || r.failed)
      log({ level: r.failed ? "warn" : "info", msg: "account_closure_run", ...r });
  });
  // Saldo de mensagens do WhatsApp pago pela Bubbly: push à dona aos 80% e quando para
  await boss.createQueue(WA_ALERTS_QUEUE);
  await boss.schedule(WA_ALERTS_QUEUE, "*/5 * * * *");
  await boss.work(WA_ALERTS_QUEUE, async () => {
    // Sem push, não grava marca: o aviso sai quando o push for configurado
    if (!pushFromEnv()) return log({ level: "warn", msg: "wa_alerts_skipped", reason: "push não configurado" });
    const r = await runWaAlerts({ pushOwners });
    if (r.warned || r.stopped || r.failed) log({ level: r.failed ? "warn" : "info", msg: "wa_alerts_run", ...r });
  });
  // Parabéns automático às 9h BRT (só salões que ligaram a chave e têm WhatsApp); idempotente por cliente/ano
  await boss.createQueue(BIRTHDAYS_QUEUE);
  await boss.schedule(BIRTHDAYS_QUEUE, "0 12 * * *"); // 09:00 BRT
  await boss.work(BIRTHDAYS_QUEUE, async () => {
    if (!whatsappConfigured())
      return log({ level: "warn", msg: "birthdays_skipped", reason: "WhatsApp não configurado" });
    const r = await runBirthdays((t) => messagingForTenant(t), new Date());
    if (r.sent || r.failed) log({ level: r.failed ? "warn" : "info", msg: "birthdays_run", ...r });
  });
  // Aviso do saldo do pacote às 10h BRT (só estabelecimentos com a chave ligada)
  await boss.createQueue(PACKAGE_NUDGES_QUEUE);
  await boss.schedule(PACKAGE_NUDGES_QUEUE, "0 13 * * *");
  await boss.work(PACKAGE_NUDGES_QUEUE, async () => {
    if (!whatsappConfigured())
      return log({ level: "warn", msg: "package_nudges_skipped", reason: "WhatsApp não configurado" });
    const r = await runPackageNudges((t) => messagingForTenant(t), new Date());
    if (r.sent || r.failed) log({ level: r.failed ? "warn" : "info", msg: "package_nudges_run", ...r });
  });
  // WhatsApp oficial: confere modelos, qualidade e quedas que o webhook não trouxe
  await boss.createQueue(META_SYNC_QUEUE);
  await boss.schedule(META_SYNC_QUEUE, "30 * * * *");
  await boss.work(META_SYNC_QUEUE, async () => {
    if (process.env.WHATSAPP_META_ENABLED !== "1") return;
    const r = await runMetaSync(pushFromEnv(), new Date());
    if (r.checked) log({ level: r.failed ? "warn" : "info", msg: "meta_sync_run", ...r });
  });
  await scheduleGupshup(boss);
  // Número de suporte da Bubbly desconectado: avisa o dono (ntfy + push), porque a IA para de responder em silêncio
  const evolution = adminFromEnv();
  if (evolution) {
    const checkSupport = createSupportWatch({
      state: () => evolution.state(SUPPORT_INSTANCE),
      notify: async (kind) => {
        const { ntfy, pushed } = await notifyOwner(
          supportWaAlert(kind),
          kind === "up" ? { tags: "white_check_mark" } : { tags: "rotating_light", priority: "high" },
        );
        log({ level: ntfy || pushed ? "info" : "error", msg: "support_wa_alert", kind, ntfy, pushed });
        return ntfy || pushed;
      },
    });
    await boss.createQueue(SUPPORT_WATCH_QUEUE);
    await boss.schedule(SUPPORT_WATCH_QUEUE, "*/5 * * * *");
    await boss.work(SUPPORT_WATCH_QUEUE, async () => {
      await checkSupport(new Date());
    });
  }
  // Avisos dos chamados pelo número de suporte. Sem a Evolution ou com o número fora do ar, esperam na fila
  await boss.createQueue(TICKET_OUTBOX_QUEUE);
  await boss.schedule(TICKET_OUTBOX_QUEUE, "* * * * *");
  await boss.work(TICKET_OUTBOX_QUEUE, async () => {
    const r = await runTicketOutbox({
      state: async () => (evolution ? evolution.state(SUPPORT_INSTANCE) : "none"),
      port: supportMessaging(),
      optedOut: isOptedOut,
      now: () => new Date(),
      // 1 a 3 s entre envios, para o número não parecer robô
      pause: () => new Promise((done) => setTimeout(done, 1000 + Math.random() * 2000)),
    });
    if (r.sent || r.failed || r.skipped) log({ level: r.failed ? "warn" : "info", msg: "ticket_outbox_run", ...r });
  });
  // Agente dos chamados: investiga os novos e deixa a sugestão para o dono aprovar (nasce desligado)
  const ticketModel = anthropicSupportModel();
  await boss.createQueue(TICKET_AGENT_QUEUE);
  await boss.schedule(TICKET_AGENT_QUEUE, "* * * * *");
  await boss.work(TICKET_AGENT_QUEUE, async () => {
    const r = await runTicketAgent({
      since: getTicketAgentSince,
      investigate: async (ticket, messages) => {
        const found = await collectFindings(ticket, new Date(), dbFindingsDeps());
        const findings = found?.findings ?? null;
        const out = await diagnose(
          { ticket, messages, findings, provenOwner: found?.provenOwner ?? false },
          { callModel: ticketModel, now: () => new Date() },
        );
        return { ...out, findings };
      },
      notify: async (number, result) => {
        const { ntfy, pushed } = await notifyOwner(suggestionAlert(number, result));
        if (!ntfy && !pushed) log({ level: "warn", msg: "ticket_agent_alert_unsent", number });
      },
      now: () => new Date(),
    });
    if (r.done || r.failed) log({ level: r.failed ? "warn" : "info", msg: "ticket_agent_run", ...r });
  });
  // "Esperando você" há 24 h no sistema: um lembrete por pergunta, só em horário de gente acordada
  await boss.createQueue(TICKET_NUDGE_QUEUE);
  await boss.schedule(TICKET_NUDGE_QUEUE, "0 12-23 * * *"); // 09:00 às 20:00 BRT
  await boss.work(TICKET_NUDGE_QUEUE, async () => {
    const nudged = await nudgeTickets(new Date());
    for (const t of nudged)
      await pushTicketNews(t, true).catch((e) =>
        log({ level: "warn", msg: "ticket_nudge_push_failed", number: t.number, ...errCode(e) }),
      );
    if (nudged.length) log({ level: "info", msg: "ticket_nudge_run", nudged: nudged.length });
  });
  // "Esperando você" há 7 dias sem resposta encerra sozinho, com aviso
  await boss.createQueue(TICKET_CLOSE_QUEUE);
  await boss.schedule(TICKET_CLOSE_QUEUE, "0 13 * * *"); // 10:00 BRT
  await boss.work(TICKET_CLOSE_QUEUE, async () => {
    const closed = await autoCloseTickets(new Date());
    if (closed) log({ level: "info", msg: "ticket_close_run", closed });
  });
  // Limpeza diária (LGPD/Marco Civil): registro de acesso > 200 dias e conversas > 12 meses
  await boss.createQueue(RETENTION_QUEUE);
  await boss.schedule(RETENTION_QUEUE, "15 7 * * *"); // 04:15 BRT
  await boss.work(RETENTION_QUEUE, async () => {
    const r = await runRetention();
    log({ level: "info", msg: "retention_run", ...r });
  });
  // Resumo da manhã para o dono do produto (uso de ontem e salões com WhatsApp caído). Precisa de
  // ADMIN_USER_IDS também no serviço do worker e do push ligado no celular do dono.
  await boss.createQueue(ADMIN_DIGEST_QUEUE);
  await boss.schedule(ADMIN_DIGEST_QUEUE, "0 12 * * *"); // 09:00 BRT
  await boss.work(ADMIN_DIGEST_QUEUE, async () => {
    const push = pushFromEnv();
    if (!push || !adminIds().length)
      return log({
        level: "warn",
        msg: "admin_digest_skipped",
        reason: push ? "ADMIN_USER_IDS vazio" : "VAPID não configurado",
      });
    const d = await collectDigest(new Date(), whatsappConfigured() ? adminForTenant : null);
    const r = await notifyAdmins(push, digestAlert(d));
    log({ level: r.failed ? "warn" : "info", msg: "admin_digest_run", ...r });
  });
  // O resumo diário de pendências saiu: a dona só quer saber de confirmou, cancelar, remarcar e não respondeu
  await boss.unschedule(PUSH_QUEUE).catch(() => undefined);
  log({ level: "info", msg: "worker_started" });
  // Cada instância passa a chamar o webhook com o próprio token (migração do token único; idempotente)
  repointWebhooks().catch((e) => log({ level: "warn", msg: "webhook_repoint_failed", ...errCode(e) }));

  // Agenda automática: só o worker chama o modelo; desligada, o laço não acha nada na fila
  const stopAgent = process.env.ANTHROPIC_API_KEY ? startAgentLoop(realRunDeps()) : null;

  const stop = async () => {
    await stopAgent?.();
    await boss.stop();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

async function repointWebhooks() {
  const admin = adminFromEnv();
  if (!admin) return;
  const rows = await getDb()
    .select({ instance: tenants.whatsappInstance })
    .from(tenants)
    .where(isNotNull(tenants.whatsappInstance));
  for (const r of rows) if (r.instance) await ensureWebhook(admin, r.instance);
  log({ level: "info", msg: "webhook_repointed", count: rows.length });
}

main().catch((e) => {
  log({ level: "error", msg: "worker_crashed", ...errCode(e) });
  process.exit(1);
});
