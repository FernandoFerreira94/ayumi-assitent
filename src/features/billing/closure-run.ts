import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { errCode, log } from "@/lib/log";
import { PURGE_WARN_DAYS, READ_ONLY_DAYS, closureDates } from "./closure";
import { disconnectTenantWa } from "@/features/messaging/provider";
import { revokeGoogleOfUser } from "@/features/google/server";
import { closureWarningEmail } from "./closure-email";
import { isCourtesyEmail } from "./flags";
import { purgeTenantData } from "./purge";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { isTrialEveNoticeTime, spDate, trialInfo, TRIAL_WARN_DAYS } from "./trial";
import { trialEmail, trialPush, type TrialNoticeKind } from "./trial-notice";
import { sendSupportNotice, type NoticeResult } from "@/features/suporte-ia/notice";
import { dbNoticeDeps } from "@/features/suporte-ia/notice-db";

export type ClosureDeps = {
  sendEmail: typeof sendEmail;
  /** Apaga os dados de operação do estabelecimento (só se ele ainda estiver em "só consulta" e vencido). */
  purge: (tenantId: string) => Promise<void>;
  /** Push do teste ao estabelecimento; devolve quantos aparelhos receberam (0 sem push configurado). */
  pushTenant: (tenantId: string, msg: ReturnType<typeof trialPush>) => Promise<number>;
  /** "Seu teste acaba amanhã" pelo WhatsApp da Bubbly, uma vez por estabelecimento e dia do fim. Ausente = desligado. */
  notifyTrialEve?: (tenantId: string, endDay: string) => Promise<NoticeResult>;
};

/** Avisos de WhatsApp por rodada: em lote grande, o resto sai na próxima hora (menos risco de bloqueio do número). */
const NOTICES_PER_RUN = 40;

export type ClosureRun = {
  enteredReadOnly: number;
  trialEnded: number;
  trialWarned: number;
  trialNoticed: number;
  warned: number;
  purged: number;
  failed: number;
};

type Candidate = { id: string; name: string; timezone: string; period_end: Date; emails: string[] };

/**
 * Estabelecimentos cujo período pago acabou sem renovação: a assinatura mais recente é cancelada com período
 * vencido, sem cortesia em curso e ainda fora do "só consulta".
 */
async function findCandidates(now: Date): Promise<Candidate[]> {
  // Só vale a assinatura mais recente que já foi de verdade (active/past_due/canceled): um cancelamento antigo,
  // anterior a uma reativação ou a um novo cancelamento, nunca recoloca a conta em "só consulta".
  const rows = await getDb().execute<Candidate>(sql`
    select t.id, t.name, t.timezone, last.current_period_end as period_end,
      coalesce((select array_agg(u.email) from memberships m join "user" u on u.id = m.user_id
        where m.tenant_id = t.id), '{}') as emails
    from tenants t
    join lateral (select s.status, s.current_period_end from billing_subscriptions s
      where s.tenant_id = t.id and s.status in ('active', 'past_due', 'canceled')
      order by s.created_at desc, s.id desc limit 1) last on true
    where t.read_only_since is null and t.closed_at is null and not t.billing_test
      and last.status = 'canceled' and last.current_period_end <= ${now.toISOString()}::timestamptz
      and not exists (select 1 from billing_courtesy_grants g
        where g.tenant_id = t.id and g.ends_at > ${now.toISOString()}::timestamptz)`);
  return Array.from(rows).map((r) => ({ ...r, period_end: new Date(r.period_end) }));
}

type Due = { id: string; name: string; purge_at: Date; emails: string[] };

const ownerEmails = sql`coalesce((select array_agg(u.email) from memberships m join "user" u on u.id = m.user_id
  where m.tenant_id = t.id and m.role = 'owner'), '{}')`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Assinatura vigente": ativa, em atraso, pendente recente (< 24 h) ou cancelada com período ainda em curso. */
const liveSub = (now: Date) => sql`exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and (
  s.status in ('active', 'past_due')
  or (s.status = 'pending' and s.created_at > ${now.toISOString()}::timestamptz - interval '24 hours')
  or (s.status = 'canceled' and s.current_period_end > ${now.toISOString()}::timestamptz)))`;

const allEmails = sql`coalesce((select array_agg(u.email) from memberships m join "user" u on u.id = m.user_id
  where m.tenant_id = t.id), '{}')`;

type TrialRow = {
  id: string;
  name: string;
  trial_ends_at: Date;
  trial_warned_at: Date | null;
  trial_last_day_at: Date | null;
  owners: string[];
  everyone: string[];
};

const toTrialRow = (r: TrialRow): TrialRow => ({
  ...r,
  trial_ends_at: new Date(r.trial_ends_at),
  trial_warned_at: r.trial_warned_at ? new Date(r.trial_warned_at) : null,
  trial_last_day_at: r.trial_last_day_at ? new Date(r.trial_last_day_at) : null,
});

/** Teste vencido, sem assinatura vigente nem cancelamento anterior (esse segue o fluxo pós-cancelamento). */
async function findTrialEnded(now: Date): Promise<TrialRow[]> {
  const rows = await getDb().execute<TrialRow>(sql`
    select t.id, t.name, t.trial_ends_at, t.trial_warned_at, t.trial_last_day_at,
      ${ownerEmails} as owners, ${allEmails} as everyone
    from tenants t
    where t.read_only_since is null and t.closed_at is null and not t.billing_test
      and t.trial_ends_at <= ${now.toISOString()}::timestamptz
      and not ${liveSub(now)}
      and not exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and s.status = 'canceled')`);
  return Array.from(rows).map(toTrialRow);
}

/** Teste em curso nos últimos 3 dias, sem assinatura vigente; a escolha do aviso (3 dias ou último dia) é em código. */
async function findTrialToWarn(now: Date): Promise<TrialRow[]> {
  const rows = await getDb().execute<TrialRow>(sql`
    select t.id, t.name, t.trial_ends_at, t.trial_warned_at, t.trial_last_day_at,
      ${ownerEmails} as owners, ${allEmails} as everyone
    from tenants t
    where t.read_only_since is null and t.closed_at is null and not t.billing_test
      and t.trial_ends_at > ${now.toISOString()}::timestamptz
      and t.trial_ends_at - make_interval(days => ${TRIAL_WARN_DAYS + 1}) <= ${now.toISOString()}::timestamptz
      and (t.trial_warned_at is null or t.trial_last_day_at is null)
      and not ${liveSub(now)}`);
  return Array.from(rows).map(toTrialRow);
}

/** Link base dos botões do e-mail; só configuração, nunca do request. */
const appBase = () => process.env.BETTER_AUTH_URL?.replace(/\/$/, "") || "https://app.bubbly.app.br";

/** Em "só consulta", dentro dos 7 dias finais e ainda sem aviso. O e-mail só vai ao dono (nada aos clientes finais). */
async function findToWarn(now: Date): Promise<Due[]> {
  const rows = await getDb().execute<Due>(sql`
    select t.id, t.name, t.purge_at, ${ownerEmails} as emails from tenants t
    where t.read_only_since is not null and t.closed_at is null and t.purge_warned_at is null and not t.billing_test
      and t.purge_at - make_interval(days => ${PURGE_WARN_DAYS}) <= ${now.toISOString()}::timestamptz
      and t.purge_at > ${now.toISOString()}::timestamptz`);
  return Array.from(rows).map((r) => ({ ...r, purge_at: new Date(r.purge_at) }));
}

async function findToPurge(now: Date): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    select id from tenants where read_only_since is not null and closed_at is null and not billing_test
      and purge_at <= ${now.toISOString()}::timestamptz`);
  return Array.from(rows).map((r) => r.id);
}

/**
 * De hora em hora: (1) põe em "só consulta" quem cancelou e já passou do fim do período pago; (2) avisa o dono por
 * e-mail 7 dias antes de apagar; (3) apaga os dados de operação depois dos 90 dias. Nenhuma mensagem sai para os
 * clientes finais (decisão 07/12). Cada passo é idempotente (atualização condicional) e erro de um estabelecimento
 * não para os outros. Nunca loga e-mail.
 */
export async function runAccountClosure(deps: ClosureDeps, now = new Date()): Promise<ClosureRun> {
  const db = getDb();
  const out: ClosureRun = { enteredReadOnly: 0, trialEnded: 0, trialWarned: 0, trialNoticed: 0, warned: 0, purged: 0, failed: 0 };

  for (const t of await findTrialEnded(now)) {
    try {
      if (t.everyone.some((e) => isCourtesyEmail(e))) continue; // cortesia por e-mail nunca perde o acesso
      // Conta reiniciada após a limpeza: a janela de 90 dias já passou, então recomeça agora (sem apagar de novo na hora)
      const ninety = new Date(t.trial_ends_at.getTime() + READ_ONLY_DAYS * DAY_MS);
      const purgeAt = ninety.getTime() > now.getTime() ? ninety : new Date(now.getTime() + READ_ONLY_DAYS * DAY_MS);
      const moved = await db
        .update(tenants)
        .set({ readOnlySince: t.trial_ends_at, purgeAt })
        .where(and(eq(tenants.id, t.id), isNull(tenants.readOnlySince), isNull(tenants.closedAt)))
        .returning({ id: tenants.id });
      if (!moved.length) continue;
      out.trialEnded++;
    } catch (e) {
      out.failed++;
      log("warn", "trial_end_failed", { tenant: t.id, ...errCode(e) });
    }
  }

  for (const t of await findTrialToWarn(now)) {
    const info = trialInfo(t.trial_ends_at, now);
    const kind: TrialNoticeKind | null =
      info.lastDay && !t.trial_last_day_at ? "lastDay" : !info.lastDay && info.lastDays && !t.trial_warned_at ? "warn3" : null;
    if (!kind || t.everyone.some((e) => isCourtesyEmail(e))) continue;
    let claimed = false;
    try {
      // Reserva antes de enviar (duas rodadas juntas não mandam duas vezes). No último dia, marca também o de 3 dias.
      const got = await db
        .update(tenants)
        .set(kind === "lastDay" ? { trialLastDayAt: now, trialWarnedAt: t.trial_warned_at ?? now } : { trialWarnedAt: now })
        .where(
          and(
            eq(tenants.id, t.id),
            isNull(kind === "lastDay" ? tenants.trialLastDayAt : tenants.trialWarnedAt),
            isNull(tenants.readOnlySince),
            isNull(tenants.closedAt),
          ),
        )
        .returning({ id: tenants.id });
      if (!got.length) continue;
      claimed = true;
      let sent = await deps.pushTenant(t.id, trialPush(kind));
      const base = appBase();
      const mail = trialEmail({ kind, name: t.name, trialEndsAt: t.trial_ends_at, subscribeUrl: `${base}/ajustes/plano` });
      for (const to of t.owners) if (await deps.sendEmail({ to, ...mail })) sent++;
      if (!sent) throw new Error("nenhum aviso do teste saiu");
      out.trialWarned++;
    } catch (e) {
      out.failed++;
      log("warn", "trial_warn_failed", { tenant: t.id, ...errCode(e) });
      if (claimed)
        await db
          .update(tenants)
          .set(kind === "lastDay" ? { trialLastDayAt: null, trialWarnedAt: t.trial_warned_at } : { trialWarnedAt: null })
          .where(eq(tenants.id, t.id))
          .catch(() => undefined);
    }
  }

  for (const c of await findCandidates(now)) {
    try {
      if (c.emails.some((e) => isCourtesyEmail(e))) continue; // cortesia por e-mail nunca entra no pós-cancelamento
      const { readOnlyFrom, purgeAt } = closureDates(c.period_end);
      const moved = await db
        .update(tenants)
        .set({ readOnlySince: readOnlyFrom, purgeAt })
        .where(and(eq(tenants.id, c.id), isNull(tenants.readOnlySince), isNull(tenants.closedAt)))
        .returning({ id: tenants.id });
      if (!moved.length) continue; // outra rodada já moveu
      out.enteredReadOnly++;
    } catch (e) {
      out.failed++;
      log("warn", "closure_tenant_failed", { tenant: c.id, ...errCode(e) });
    }
  }

  for (const w of await findToWarn(now)) {
    let claimed = false;
    try {
      // Reserva o aviso antes de enviar: duas rodadas juntas não mandam duas vezes
      const got = await db
        .update(tenants)
        .set({ purgeWarnedAt: now })
        .where(and(eq(tenants.id, w.id), isNull(tenants.purgeWarnedAt), isNull(tenants.closedAt)))
        .returning({ id: tenants.id });
      if (!got.length) continue;
      claimed = true;
      if (!w.emails.length) continue; // sem dono para avisar: a reserva fica, não há o que reenviar
      const base = appBase();
      const mail = closureWarningEmail({
        name: w.name,
        purgeAt: w.purge_at,
        reactivateUrl: `${base}/ajustes/plano`,
        exportUrl: `${base}/ajustes/plano`,
      });
      let sent = 0;
      for (const to of w.emails) if (await deps.sendEmail({ to, ...mail })) sent++;
      if (!sent) throw new Error("nenhum e-mail de aviso saiu");
      out.warned++;
    } catch (e) {
      out.failed++;
      log("warn", "closure_warn_failed", { tenant: w.id, ...errCode(e) });
      // Nada saiu: libera para a próxima rodada tentar de novo
      if (claimed)
        await db.update(tenants).set({ purgeWarnedAt: null }).where(eq(tenants.id, w.id)).catch(() => undefined);
    }
  }

  for (const id of await findToPurge(now)) {
    try {
      await deps.purge(id);
      out.purged++;
    } catch (e) {
      out.failed++;
      log("warn", "closure_purge_failed", { tenant: id, ...errCode(e) });
    }
  }

  // Por último: a pausa entre envios não atrasa os passos acima
  if (deps.notifyTrialEve) {
    for (const t of await findTrialToWarn(now)) {
      if (out.trialNoticed >= NOTICES_PER_RUN) break;
      if (!isTrialEveNoticeTime(t.trial_ends_at, now) || t.everyone.some((e) => isCourtesyEmail(e))) continue;
      try {
        if ((await deps.notifyTrialEve(t.id, spDate(t.trial_ends_at))) === "enviado") out.trialNoticed++;
      } catch (e) {
        out.failed++;
        log("warn", "trial_notice_failed", { tenant: t.id, ...errCode(e) });
      }
    }
  }
  return out;
}

/** Pausa de 3 a 8 s depois de cada aviso enviado: ritmo de gente no número de suporte. */
const noticePause = () => new Promise<void>((r) => setTimeout(r, 3_000 + Math.random() * 5_000));

/** Dependências reais do worker. */
export function realClosureDeps(): ClosureDeps {
  const notice = dbNoticeDeps();
  return {
    sendEmail,
    notifyTrialEve: notice.enabled
      ? async (tenantId, endDay) => {
          const r = await sendSupportNotice(tenantId, "teste_acaba_amanha", endDay, notice);
          if (r === "enviado") await noticePause();
          return r;
        }
      : undefined,
    pushTenant: async (tenantId, msg) => {
      const push = pushFromEnv();
      if (!push) return 0;
      // "Assine em Ajustes > Plano" é de quem paga: aparelhos de gerente e profissional não recebem
      const owners = await getDb().execute<{ user_id: string }>(
        sql`select user_id from memberships where tenant_id = ${tenantId} and role = 'owner'`,
      );
      const only = new Set(Array.from(owners, (o) => o.user_id));
      const run = await withTenant(tenantId, (tx) => sendToAll(tx, push, msg, only));
      return run.sent;
    },
    purge: (tenantId) =>
      purgeTenantData(
        tenantId,
        {
          revokeGoogle: revokeGoogleOfUser,
          disconnect: disconnectTenantWa,
        },
        new Date(),
      ),
  };
}
