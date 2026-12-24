import "server-only";
import { and, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import type { PushPort } from "@/features/push/port";
import { runTenantNotices, type NoticeDeps } from "./core";
import { mascotsOf } from "./mascots";
import { approvedPhrases } from "./months";
import type { MonthPhrases } from "./phrases";
import { membersOf } from "@/features/team/membership";
import { addDays, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";

/**
 * Uma leitura por rodada, para todos os estúdios: o mês de hoje e o de amanhã (a data comemorativa é avisada na
 * véspera). Falha do banco não segura aviso: saem as frases fixas.
 */
async function phrasesFor(now: Date): Promise<NonNullable<NoticeDeps["phrases"]>> {
  const today = todayStr(now);
  const months = [...new Set([today, addDays(today, 1)].map((date) => date.slice(0, 7)))];
  const found = await approvedPhrases(months).catch((e) => {
    log("warn", "owner_notices_phrases_failed", errCode(e));
    return new Map<string, MonthPhrases>();
  });
  return (date) => found.get(date.slice(0, 7)) ?? null;
}

/** Uma rodada de avisos do dia para todos os estúdios. Erro de um não para os outros. */
export async function runOwnerNotices(push: PushPort, now = new Date()) {
  const all = await getDb()
    .select({
      id: tenants.id,
      name: tenants.name,
      ownerName: tenants.ownerName,
      city: tenants.city,
      state: tenants.state,
      latitude: tenants.latitude,
      longitude: tenants.longitude,
    })
    .from(tenants)
    .where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total = { sent: 0, removed: 0, failed: 0, kinds: [] as string[] };
  const phrases = await phrasesFor(now);
  for (const t of all) {
    try {
      const mascots = await mascotsOf(t.id).catch(() => ({}));
      // Se a lista de logins falhar, o aviso sai no formato do salão para todos (melhor que perder o dia)
      const found = await membersOf(t.id).catch(() => []);
      const members = found.length ? found : undefined;
      const r = await withTenant(t.id, (tx) => runTenantNotices(tx, t.id, push, now, t, { phrases, mascots, members }));
      total.sent += r.sent;
      total.removed += r.removed;
      total.failed += r.failed;
      total.kinds.push(...r.kinds);
    } catch (e) {
      console.error(
        JSON.stringify({ level: "error", msg: "owner_notices_tenant_failed", tenant: t.id, ...errCode(e) }),
      );
      total.failed++;
    }
  }
  return total;
}
