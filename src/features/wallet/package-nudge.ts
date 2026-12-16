import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { packageNudges, tenants } from "@/db/schema";
import { inBirthdayWindow } from "@/features/clients/birthday-run";
import { firstName } from "@/lib/names";
import { recordMessage } from "@/features/messaging/store";
import { buildNotice } from "@/features/messaging/notice";
import { sendNoticeDirect } from "@/features/messaging/send";
import type { MessagingPort } from "@/features/messaging/port";
import { loadWaTenants, waConnectedSql, type WaTenant } from "@/features/messaging/provider";
import { todayStr } from "@/lib/dates";
import { errCode } from "@/lib/log";
import { nudgeKind } from "./package-nudge-rules";
import { packageNudgeText } from "./package-text";

export type NudgeRun = { sent: number; skipped: number; failed: number };

/**
 * Aviso automático do saldo do pacote (fila `package-nudges`, 10h BRT): para cada estabelecimento com a chave ligada
 * e WhatsApp conectado, avisa quem tem sessões sobrando e está parada há 30+ dias ou perto de vencer (15 dias).
 * Mesmas regras de envio do parabéns: telefone, sem SAIR, não anonimizada, só na janela das 9h às 20h.
 * Idempotente: a linha de `package_nudges` é reservada antes do envio (UNIQUE), então rodar 2x nunca manda em dobro.
 * Erro de um estabelecimento não para os outros.
 */
export async function runPackageNudges(
  portFor: (tenant: WaTenant) => Promise<MessagingPort | null>,
  now: Date,
): Promise<NudgeRun> {
  const total: NudgeRun = { sent: 0, skipped: 0, failed: 0 };
  if (!inBirthdayWindow(now)) return total;
  const salons = await loadWaTenants(getDb(), and(eq(tenants.packageNudgeOn, true), waConnectedSql));
  for (const t of salons) {
    const port = await portFor(t);
    if (!port) continue;
    try {
      const r = await runTenant(t.id, port, now);
      total.sent += r.sent;
      total.skipped += r.skipped;
      total.failed += r.failed;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "package_nudges_tenant_failed", tenant: t.id, ...errCode(e) }));
      total.failed++;
    }
  }
  return total;
}

type Candidate = {
  id: string;
  client_id: string;
  client_name: string;
  phone: string;
  name: string;
  sold_on: string;
  expires_on: string | null;
  left: number;
  last_use_on: string | null;
  last_nudge_on: string | null;
};

async function runTenant(tenantId: string, port: MessagingPort, now: Date): Promise<NudgeRun> {
  const today = todayStr(now);
  const due = await withTenant(tenantId, async (tx) => {
    const rows = await tx.execute<Candidate>(sql`
      select cp.id, cp.client_id, c.name as client_name, c.phone_e164 as phone, cp.name,
        cp.sold_on::text as sold_on, cp.expires_on::text as expires_on,
        (select coalesce(sum(case when l.kind in ('session_grant', 'session_return') then l.sessions
                   when l.kind = 'session_reserve' then -l.sessions else 0 end), 0)
          from client_ledger l where l.client_package_id = cp.id)::int as left,
        (select max((l.occurred_at at time zone 'America/Sao_Paulo')::date)::text
          from client_ledger l where l.client_package_id = cp.id and l.kind = 'session_reserve' and l.reverses_id is null
            and not exists (select 1 from client_ledger r where r.reverses_id = l.id)) as last_use_on,
        (select max(n.sent_on)::text from package_nudges n where n.client_package_id = cp.id) as last_nudge_on
      from client_packages cp join clients c on c.id = cp.client_id
      where c.anonymized_at is null and c.opted_out_at is null and c.phone_e164 is not null`);
    return rows.flatMap((r) => {
      const kind = nudgeKind(
        { left: Number(r.left), lastUseOn: r.last_use_on, soldOn: r.sold_on, expiresOn: r.expires_on, lastNudgeOn: r.last_nudge_on },
        today,
      );
      return kind ? [{ ...r, kind }] : [];
    });
  });
  const run: NudgeRun = { sent: 0, skipped: 0, failed: 0 };
  for (const p of due) {
    // 1) Reserva (commit antes de enviar): quem perder a corrida pelo UNIQUE não manda
    const claimed = await withTenant(tenantId, (tx) =>
      tx
        .insert(packageNudges)
        .values({ tenantId, clientPackageId: p.id, kind: p.kind, sentOn: today, status: "sending" })
        .onConflictDoNothing({ target: [packageNudges.clientPackageId, packageNudges.kind, packageNudges.sentOn] })
        .returning({ id: packageNudges.id }),
    );
    if (!claimed[0]) {
      run.skipped++;
      continue;
    }
    const nudgeId = claimed[0].id;
    // 2) Envio fora de transação; 3) resultado e conversa
    const text = packageNudgeText({
      firstName: firstName(p.client_name),
      packageName: p.name,
      left: Number(p.left),
      expiresOn: p.expires_on,
    });
    const res = await sendNoticeDirect(
      port,
      p.phone,
      buildNotice("pacote", text, { nome: firstName(p.client_name), servico: p.name, sessoes: Number(p.left) === 1 ? "1 sessão" : `${Number(p.left)} sessões` }),
    );
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(packageNudges)
        .set({ status: res.ok ? "sent" : "failed" })
        .where(eq(packageNudges.id, nudgeId));
      if (res.ok)
        await recordMessage(tx, tenantId, {
          clientId: p.client_id,
          direction: "out",
          kind: "reminder",
          body: text,
          externalId: res.data.id,
          createdAt: now,
        });
    });
    if (res.ok) run.sent++;
    else {
      run.failed++;
      console.error(JSON.stringify({ level: "warn", msg: "package_nudge_failed", package: p.id, code: res.code }));
    }
  }
  return run;
}
