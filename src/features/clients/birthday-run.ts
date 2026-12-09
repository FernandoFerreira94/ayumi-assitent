import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { birthdaySends, clients, tenants } from "@/db/schema";
import { ensureGift } from "@/features/clients/birthday-gift";
import { congratsText, firstName } from "@/features/clients/birthday-text";
import { birthdayOn } from "@/features/clients/birthday-rules";
import { recordMessage } from "@/features/messaging/store";
import { buildNotice } from "@/features/messaging/notice";
import { sendNoticeDirect } from "@/features/messaging/send";
import type { MessagingPort } from "@/features/messaging/port";
import { loadWaTenants, waConnectedSql, type WaTenant } from "@/features/messaging/provider";
import { todayStr } from "@/lib/dates";
import { errCode } from "@/lib/log";

/** Janela de envio automático (hora de Brasília): a partir das 9h, nunca de madrugada nem à noite. */
export const BIRTHDAY_FROM_HOUR = 9;
export const BIRTHDAY_UNTIL_HOUR = 20;

const brHour = (now: Date) => (now.getUTCHours() + 24 - 3) % 24;
export const inBirthdayWindow = (now: Date) => brHour(now) >= BIRTHDAY_FROM_HOUR && brHour(now) < BIRTHDAY_UNTIL_HOUR;

export type BirthdayRun = { sent: number; skipped: number; failed: number };

/**
 * Parabéns automático (fila `birthdays`, 9h BRT): para cada estabelecimento com a chave ligada e WhatsApp conectado,
 * manda o parabéns (com o presente, se a oferta estiver ligada) a quem faz aniversário hoje, tem telefone, não pediu
 * para sair e não foi anonimizada. Idempotente: a linha de `birthday_sends` é reservada (e confirmada) antes do envio,
 * então rodar 2x ou ter dois workers nunca manda em dobro; na dúvida (queda no meio) ninguém recebe duas vezes.
 * Erro de um estabelecimento não para os outros.
 */
export async function runBirthdays(
  portFor: (tenant: WaTenant) => Promise<MessagingPort | null>,
  now: Date,
): Promise<BirthdayRun> {
  const total: BirthdayRun = { sent: 0, skipped: 0, failed: 0 };
  if (!inBirthdayWindow(now)) return total;
  const salons = await loadWaTenants(getDb(), and(eq(tenants.birthdayAutoSend, true), waConnectedSql));
  for (const t of salons) {
    // Só o WhatsApp do próprio estabelecimento: nunca enviar pelo de outro
    const port = await portFor(t);
    if (!port) continue;
    try {
      const r = await runTenant(t.id, port, now);
      total.sent += r.sent;
      total.skipped += r.skipped;
      total.failed += r.failed;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "birthdays_tenant_failed", tenant: t.id, ...errCode(e) }));
      total.failed++;
    }
  }
  return total;
}

async function runTenant(tenantId: string, port: MessagingPort, now: Date): Promise<BirthdayRun> {
  const today = todayStr(now);
  const year = Number(today.slice(0, 4));
  const { salon, due } = await withTenant(tenantId, async (tx) => {
    const [s] = await tx.select({ name: tenants.name }).from(tenants);
    const rows = await tx
      .select({
        id: clients.id,
        name: clients.name,
        phone: clients.phoneE164,
        day: clients.birthDay,
        month: clients.birthMonth,
      })
      .from(clients)
      .where(
        and(
          isNull(clients.anonymizedAt),
          isNull(clients.optedOutAt),
          isNotNull(clients.phoneE164),
          isNotNull(clients.birthDay),
          isNotNull(clients.birthMonth),
        ),
      );
    return {
      salon: s?.name ?? "",
      due: rows.filter((r) => birthdayOn({ day: r.day!, month: r.month! }, today)),
    };
  });
  const run: BirthdayRun = { sent: 0, skipped: 0, failed: 0 };
  for (const c of due) {
    // 1) Reserva (commit antes de enviar): quem perder a corrida pelo UNIQUE não manda
    const claimed = await withTenant(tenantId, (tx) =>
      tx
        .insert(birthdaySends)
        .values({ tenantId, clientId: c.id, year, status: "sending", sentAt: now })
        .onConflictDoNothing({ target: [birthdaySends.tenantId, birthdaySends.clientId, birthdaySends.year] })
        .returning({ id: birthdaySends.id }),
    );
    if (!claimed[0]) {
      run.skipped++;
      continue;
    }
    const sendId = claimed[0].id;
    // 2) Presente (se a oferta estiver ligada) e envio, fora de transação
    const gift = await withTenant(tenantId, (tx) => ensureGift(tx, tenantId, c.id, today)).catch(() => null);
    const text = congratsText(c.name, salon, gift ?? undefined);
    const res = await sendNoticeDirect(port, c.phone!, buildNotice("aniversario", text, { nome: firstName(c.name) }));
    // 3) Resultado e conversa (os tiques seguem o webhook, como nos lembretes)
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(birthdaySends)
        .set({ status: res.ok ? "sent" : "failed" })
        .where(eq(birthdaySends.id, sendId));
      if (res.ok)
        await recordMessage(tx, tenantId, {
          clientId: c.id,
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
      console.error(JSON.stringify({ level: "warn", msg: "birthday_send_failed", client: c.id, code: res.code }));
    }
  }
  return run;
}

/** Para o sino: parabéns de hoje que não saíram (WhatsApp desconectado ou número recusado). */
export async function listFailedBirthdays(
  tx: Tx,
  now: Date,
): Promise<{ id: string; clientId: string; clientName: string }[]> {
  const year = Number(todayStr(now).slice(0, 4));
  const since = new Date(`${todayStr(now)}T00:00:00-03:00`);
  const rows = await tx
    .select({ id: birthdaySends.id, clientId: birthdaySends.clientId, clientName: clients.name, at: birthdaySends.sentAt })
    .from(birthdaySends)
    .innerJoin(clients, eq(clients.id, birthdaySends.clientId))
    .where(and(eq(birthdaySends.status, "failed"), eq(birthdaySends.year, year)));
  return rows.filter((r) => r.at >= since).map(({ id, clientId, clientName }) => ({ id, clientId, clientName }));
}
