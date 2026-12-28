import "server-only";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { formatBRL } from "@/lib/dates";
import { getDb, withTenant } from "@/db/client";
import { clientPackages, clients, paymentsOnline, productSales, tenants } from "@/db/schema";
import { lockSale } from "@/features/sales/core";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { activeAccount } from "./accounts";
import { applyProviderPayment } from "./charges";
import { notifyOwnerOutcome, sendDepositNoticesNow, type Outcome } from "./notify";
import type { PaymentGateway } from "./gateway";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";

/**
 * De 5 em 5 min: confere na API as cobranças abertas que já geraram pagamento (aviso perdido) e marca como
 * vencidas as que passaram do prazo sem pagar (depois de conferir uma última vez).
 */
export async function runPaymentsSync(gw: PaymentGateway, now = new Date(), push: PushPort | null = null) {
  const db = getDb();
  const open = await db
    .select({
      id: paymentsOnline.id,
      tenantId: paymentsOnline.tenantId,
      mpPaymentId: paymentsOnline.mpPaymentId,
      expiresAt: paymentsOnline.expiresAt,
      clientPackageId: paymentsOnline.clientPackageId,
      clientId: paymentsOnline.clientId,
      kind: paymentsOnline.kind,
      amountCents: paymentsOnline.amountCents,
      saleId: paymentsOnline.saleId,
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
  // Links de pacote que venceram com a venda ainda aguardando: a dona decide reenviar ou cancelar
  const expiredPackages: { tenantId: string; clientId: string }[] = [];
  // Links do restante que venceram com o restante ainda aberto
  const expiredBalances: { tenantId: string; clientId: string; cents: number }[] = [];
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
            if (["confirmed", "late_credit", "package_paid", "package_credit", "sale_paid", "sale_review"].includes(r))
              return void confirmed++;
          }
        }
        if (c.expiresAt <= now) {
          // QR de venda vencido: trava a venda antes da cobrança e encerra as duas
          if (c.saleId && (await lockSale(tx, c.saleId))?.status === "awaiting")
            await tx.update(productSales).set({ status: "expired" }).where(eq(productSales.id, c.saleId));
          const done = await tx
            .update(paymentsOnline)
            .set({ status: "expired" })
            .where(and(eq(paymentsOnline.id, c.id), eq(paymentsOnline.status, "open")))
            .returning({ id: paymentsOnline.id });
          expired++;
          if (done.length && c.clientPackageId) {
            const [p] = await tx
              .select({
                awaiting: clientPackages.awaitingCents,
                balance: clientPackages.balanceCents,
                cancelledAt: clientPackages.cancelledAt,
              })
              .from(clientPackages)
              .where(eq(clientPackages.id, c.clientPackageId));
            if (p && !p.cancelledAt && c.clientId) {
              if (c.kind === "package_balance") {
                if (p.awaiting === null && p.balance !== null)
                  expiredBalances.push({ tenantId: c.tenantId, clientId: c.clientId, cents: c.amountCents });
              } else if (p.awaiting !== null) expiredPackages.push({ tenantId: c.tenantId, clientId: c.clientId });
            }
          }
        }
      });
    } catch (e) {
      failed++;
      console.error(JSON.stringify({ level: "warn", msg: "payments_sync_failed", ...errCode(e) }));
    }
  }
  for (const t of paidTenants) await sendDepositNoticesNow(t, now);
  for (const { tenantId, o } of outcomes) await notifyOwnerOutcome(tenantId, o, now);
  if (push)
    for (const { tenantId, clientId } of expiredPackages)
      await withTenant(tenantId, async (tx) => {
        const [cl] = await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
        await sendToAll(tx, push, {
          title: `O link do pacote de ${firstName(cl?.name) || "uma cliente"} venceu`,
          body: 'Ela não pagou em 48 h e a 1ª sessão segue reservada. Abra a carteira e use "Reenviar link" ou cancele a venda.',
          url: "/clientes",
          tag: "link-pacote-vencido",
        });
      }).catch((e) => log("warn", "package_link_expired_push_failed", errCode(e)));
  if (push)
    for (const { tenantId, clientId, cents } of expiredBalances)
      await withTenant(tenantId, async (tx) => {
        const [cl] = await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
        await sendToAll(tx, push, {
          title: `Restante do pacote de ${firstName(cl?.name) || "uma cliente"} em aberto`,
          body: `O link de ${formatBRL(cents)} venceu sem pagamento. Abra a carteira para reenviar ou marcar recebido.`,
          url: "/clientes",
          tag: "restante-pacote",
        });
      }).catch((e) => log("warn", "package_balance_expired_push_failed", errCode(e)));
  return { checked: open.length, confirmed, expired, failed };
}
