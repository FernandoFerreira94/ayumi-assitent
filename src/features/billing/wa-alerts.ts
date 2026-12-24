// Push dos 80% e dos 100% do saldo de mensagens. A marca em `wa_usage_alerts` impede repetir no mês.
import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants, waUsageAlerts } from "@/db/schema";
import { loadWaBalance } from "@/features/messaging/usage";
import type { PushRun } from "@/features/push/core";
import type { PushPayload } from "@/features/push/port";
import { errCode, log } from "@/lib/log";
import { waLevel, waMonth } from "./wa-balance";

export type AlertDeps = { pushOwners: (tenantId: string, msg: PushPayload) => Promise<PushRun> };

const base = { title: "bubbly", url: "/ajustes/whatsapp" };
// O push também chega ao app da loja, que não vende: o texto não convida a comprar
const MESSAGES: Record<"warn" | "stop", PushPayload> = {
  warn: { ...base, body: "Você já usou 80% das mensagens deste mês.", tag: "saldo-80" },
  stop: { ...base, body: "Suas mensagens pararam. Toque para ver.", tag: "saldo-100" },
};

/** Avisa um salão, se houver o que avisar; devolve o nível avisado agora. */
async function alertTenant(deps: AlertDeps, tenantId: string, now: Date): Promise<"warn" | "stop" | null> {
  const { allowance, balance } = await loadWaBalance(tenantId, now);
  // Sem direito ao saldo não há aviso: o atraso no pagamento já tem o da cobrança
  if (!allowance.ok) return null;
  const level = waLevel(balance);
  if (level === "ok") return null;

  const mark = { tenantId, month: waMonth(now), level, usageLimit: balance.limit };
  const unmark = () =>
    getDb()
      .delete(waUsageAlerts)
      .where(
        and(
          eq(waUsageAlerts.tenantId, mark.tenantId),
          eq(waUsageAlerts.month, mark.month),
          eq(waUsageAlerts.level, mark.level),
          eq(waUsageAlerts.usageLimit, mark.usageLimit),
        ),
      );
  // Marca antes de enviar: duas rodadas juntas não mandam duas vezes
  const got = await getDb().insert(waUsageAlerts).values(mark).onConflictDoNothing().returning();
  if (!got.length) return null;
  // Envio que falha devolve saldo: sem esta marca, o aviso dos 80% sairia depois do de parada
  if (level === "stop") await getDb().insert(waUsageAlerts).values({ ...mark, level: "warn" }).onConflictDoNothing();

  try {
    const run = await deps.pushOwners(tenantId, MESSAGES[level]);
    // Sem aparelho não há o que reenviar, e a marca fica
    if (run.failed && !run.sent) throw new Error("nenhum aparelho recebeu");
  } catch (e) {
    await unmark();
    throw e;
  }
  return level;
}

/** Roda no worker. Só salões abertos em que a Bubbly paga o envio; erro num salão não para os outros. */
export async function runWaAlerts(
  deps: AlertDeps,
  now = new Date(),
): Promise<{ warned: number; stopped: number; failed: number }> {
  const out = { warned: 0, stopped: 0, failed: 0 };
  const rows = await getDb()
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.whatsappProvider, "gupshup"), isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  for (const { id } of rows) {
    try {
      const level = await alertTenant(deps, id, now);
      if (level === "warn") out.warned++;
      if (level === "stop") out.stopped++;
    } catch (e) {
      out.failed++;
      log("warn", "wa_alert_failed", { tenant: id, ...errCode(e) });
    }
  }
  return out;
}
