import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { listProducts } from "@/features/products/core";
import { ProductsPage, type ProductsTab } from "@/features/products/ui/ProductsPage";
import { formatMonthYear, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Produtos" };

export default async function ProdutosPage({ searchParams }: PageProps<"/produtos">) {
  await connection(); // "vendido no mês" depende de hoje
  const { tenantId } = await requireTenantFor("/produtos");
  const { aba } = await searchParams;
  const tab: ProductsTab = aba === "estoque" ? "estoque" : "produtos";
  const { rows, segments } = await withTenant(tenantId, async (tx) => {
    const [t] = await tx.select({ segments: tenants.segments }).from(tenants).where(eq(tenants.id, tenantId));
    return { rows: await listProducts(tx), segments: t?.segments ?? [] };
  });

  return (
    <PageShell back wide title="Produtos" subtitle={formatMonthYear(todayStr())}>
      <ProductsPage products={rows} segments={segments} initialTab={tab} />
    </PageShell>
  );
}
