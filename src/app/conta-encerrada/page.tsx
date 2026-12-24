import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { getDb } from "@/db/client";
import { billingSubscriptions, tenants } from "@/db/schema";
import { billingEnabledFor } from "@/features/billing/tenant-flag";
import { getPlan, priceCents } from "@/features/billing/plans";
import { AccountClosed } from "@/features/billing/ui/AccountClosed";
import { iosStoreRequest } from "@/features/install/server";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Conta encerrada" };

/** Para onde o login leva depois da limpeza dos 90 dias. Cobrança desligada: a tela não existe (404); conta ativa: volta à agenda. */
export default async function ContaEncerradaPage() {
  // A sessão vem antes da chave: lê cookies, então a página nunca é pré-renderizada com o 404 da chave desligada
  const { tenantId } = await requireTenant();
  if (!(await billingEnabledFor(tenantId))) notFound();
  const db = getDb();
  const [t] = await db.select({ closedAt: tenants.closedAt }).from(tenants).where(eq(tenants.id, tenantId));
  if (!t?.closedAt) redirect("/agenda");

  // O plano que ela tinha, para mostrar quanto custa voltar; sem ele, o Individual mensal
  const [last] = await db
    .select({ planId: billingSubscriptions.planId, interval: billingSubscriptions.interval })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.tenantId, tenantId))
    .orderBy(desc(billingSubscriptions.createdAt))
    .limit(1);
  const plan = (last ? getPlan(last.planId) : null) ?? getPlan("individual");
  if (!plan) notFound();
  const interval = last?.interval ?? "month";

  return (
    <PageShell title="Conta encerrada">
      <div className="md:mx-auto md:max-w-[520px]">
        <AccountClosed
          closedAt={t.closedAt.toISOString()}
          planName={plan.name}
          amountCents={priceCents(plan, interval)}
          interval={interval}
          iosStore={await iosStoreRequest()}
        />
      </div>
    </PageShell>
  );
}
