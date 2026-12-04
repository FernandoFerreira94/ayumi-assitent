import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { PageShell } from "@/components/ui/PageShell";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { accountView, mpEnabled } from "@/features/payments/accounts";
import { DepositModeCard } from "@/features/payments/ui/DepositModeCard";
import { getWalletSettings } from "@/features/wallet/core";
import { walletGuide } from "@/features/wallet/rules";
import { WalletRulesSheet } from "@/features/wallet/WalletRulesSheet";
import { WalletSettingsForm } from "@/features/wallet/WalletSettingsForm";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Pagamentos" };

/**
 * Ajustes > Pagamentos: regras do dinheiro da cliente (sinal, cancelamento, falta, validade do pacote e Pix).
 * Pacotes e promoções moram na página Planos; o link antigo (?aba=pacotes) leva para lá.
 */
export default async function PagamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; mp?: string }>;
}) {
  const { aba, mp } = await searchParams;
  if (aba === "pacotes") redirect("/planos?aba=pacotes");
  const { tenantId } = await requireTenantFor("/ajustes/pagamentos");
  const mpOn = mpEnabled();
  const [settings, deposit] = await withTenant(tenantId, async (tx) => {
    const s = await getWalletSettings(tx);
    if (!mpOn) return [s, null] as const;
    const [t] = await tx
      .select({ mode: tenants.depositMode, acceptCard: tenants.acceptCard })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    return [s, { ...t, account: await accountView(tx) }] as const;
  });
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Pagamentos">
      <div className="-mt-1 mb-1 flex justify-end">
        <WalletRulesSheet guide={walletGuide(settings)} />
      </div>
      <Link href="/planos" className="glass mb-3 flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3 font-bold">
        <Icon name="ticket" size={20} />
        <span className="min-w-0 flex-1">
          Pacotes e promoções
          <span className="block text-sm font-semibold text-muted">Agora ficam em Planos, no menu</span>
        </span>
        <Icon name="arrowRight" size={18} />
      </Link>
      {deposit ? (
        <div className="mb-3">
          <DepositModeCard
            mode={deposit.mode}
            acceptCard={deposit.acceptCard}
            account={deposit.account}
            flash={mp === "ok" || mp === "erro" ? mp : null}
          />
        </div>
      ) : null}
      <section id="pagamentos" aria-label="Pagamentos dos clientes">
        <WalletSettingsForm settings={settings} />
      </section>
    </PageShell>
  );
}
