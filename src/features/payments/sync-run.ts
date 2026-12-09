import "server-only";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { paymentsOnline, tenants } from "@/db/schema";
import { activeAccount } from "./accounts";
import { applyProviderPayment } from "./charges";
import { notifyOwnerOutcome, sendDepositNoticesNow, type Outcome } from "./notify";
import type { PaymentGateway } from "./gateway";
import { errCode } from "@/lib/log";

/**
 * De 5 em 5 min: confere na API as cobranças abertas que já geraram pagamento (aviso perdido) e marca como
 * vencidas as que passaram do prazo sem pagar (depois de conferir uma última vez).
 */
export async function runPaymentsSync(gw: PaymentGateway, now = new Date()) {
  const db = getDb();
  const open = await db
    .select({
      id: paymentsOnline.id,
      tenantId: paymentsOnline.tenantId,
      mpPaymentId: paymentsOnline.mpPaymentId,
      expiresAt: paymentsOnline.expiresAt,
    })
    .from(paymentsOnline)
    .where(
      and(
        eq(paymentsOnline.status, "open"),
        lt(paymentsOnline.createdAt, new Date(now.getTime() - 2 * 60_000)),
        // Conta só para consulta: não confere nem vence cobrança (os links já não abrem)
        inArray(
          paymentsOnline.tenantId,
          db.select({ id: tenants.id }).from(tenants).where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt))),
        ),
      ),
    )
    .limit(200);
  let confirmed = 0;
  let expired = 0;
  let failed = 0;
  const paidTenants = new Set<string>();
  const outcomes: { tenantId: string; o: Outcome }[] = [];
  for (const c of open) {
    try {
      await withTenant(c.tenantId, async (tx) => {
        if (c.mpPaymentId) {
          const a = await activeAccount(tx, c.tenantId, gw, now);
          if (a) {
            const p = await gw.getPayment(a.accessToken, c.mpPaymentId);
            const r = await applyProviderPayment(tx, p, a, now);
            if (r === "confirmed") paidTenants.add(c.tenantId);
            else outcomes.push({ tenantId: c.tenantId, o: { applied: r, chargeId: c.id, amountCents: p.amountCents } });
            if (r === "confirmed" || r === "late_credit" || r === "package_paid" || r === "package_credit")
              return void confirmed++;
          }
        }
        if (c.expiresAt <= now) {
          await tx
            .update(paymentsOnline)
            .set({ status: "expired" })
            .where(and(eq(paymentsOnline.id, c.id), eq(paymentsOnline.status, "open")));
          expired++;
        }
      });
    } catch (e) {
      failed++;
      console.error(JSON.stringify({ level: "warn", msg: "payments_sync_failed", ...errCode(e) }));
    }
  }
  for (const t of paidTenants) await sendDepositNoticesNow(t, now);
  for (const { tenantId, o } of outcomes) await notifyOwnerOutcome(tenantId, o, now);
  return { checked: open.length, confirmed, expired, failed };
}
