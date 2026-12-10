import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { listProducts, monthStock } from "@/features/products/core";
import { monthSummary, resaleMarginPct, valueInStock } from "@/features/products/rules";
import type { MonthData } from "@/features/products/ui/MonthCard";
import { ProductsPage, type ProductsTab } from "@/features/products/ui/ProductsPage";
import { formatMonthYear, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Produtos" };

export default async function ProdutosPage({ searchParams }: PageProps<"/produtos">) {
  await connection(); // "vendido no mês" depende de hoje
  const { tenantId } = await requireTenantFor("/produtos");
  const { aba } = await searchParams;
  const tab: ProductsTab = aba === "estoque" ? "estoque" : "produtos";
  const { rows, segments, month } = await withTenant(tenantId, async (tx) => {
    const [t] = await tx.select({ segments: tenants.segments }).from(tenants).where(eq(tenants.id, tenantId));
    return { rows: await listProducts(tx), segments: t?.segments ?? [], month: await monthStock(tx) };
  });
  const today = todayStr();
  const monthData: MonthData = {
    summary: monthSummary(month.moves),
    purchases: month.purchases,
    stockValueCents: valueInStock(rows),
    marginPct: resaleMarginPct(rows),
    monthName: formatMonthYear(today).split(" ")[0].toLowerCase(),
  };

  return (
    <PageShell back wide title="Produtos" subtitle={formatMonthYear(today)}>
      <ProductsPage products={rows} segments={segments} initialTab={tab} month={monthData} />
    </PageShell>
  );
}
