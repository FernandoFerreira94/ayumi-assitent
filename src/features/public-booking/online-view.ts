import "server-only";
import { eq, inArray } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { tenants } from "@/db/schema";
import { accountView, mpEnabled } from "@/features/payments/accounts";
import { maskPixKey } from "@/features/payments/payout";
import type { MpAccountView } from "@/features/payments/ui/DepositModeCard";
import { normalizePixKey } from "@/features/wallet/pix-brcode";
import type { PayWay } from "./pay-rules";
import { salonPayWay } from "./pay-way";
import { loadPublicSettings, type PublicSettings } from "./settings";
import { suggestSlug } from "./slug";

/** O que a tela nova de Agendamento online mostra. Nunca a chave Pix inteira. */
export type OnlineView = PublicSettings & {
  suggestedSlug: string | null;
  mpEnabled: boolean;
  account: MpAccountView;
  acceptCard: boolean;
  /** Por onde o link recebe agora (o que marca "Em uso") */
  inUse: PayWay | null;
  pixMasked: string | null;
  deposit: boolean;
  depositPct: number;
};

/** Endereço sugerido que ninguém usa: o do nome, ou com -2 a -9. A consulta vê todos os estabelecimentos. */
export async function freeSlug(name: string): Promise<string | null> {
  const base = suggestSlug(name);
  if (!base) return null;
  const short = base.slice(0, 28).replace(/-+$/, "");
  const options = [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${short}-${n}`)];
  const used = await getDb().select({ slug: tenants.publicSlug }).from(tenants).where(inArray(tenants.publicSlug, options));
  return options.find((o) => !used.some((u) => u.slug === o)) ?? null;
}

export async function loadOnlineView(tx: Tx, tenantId: string): Promise<OnlineView> {
  const settings = await loadPublicSettings(tx, tenantId);
  const [t] = await tx
    .select({
      name: tenants.name,
      pixKey: tenants.pixKey,
      acceptCard: tenants.acceptCard,
      deposit: tenants.publicDeposit,
      depositPct: tenants.depositPct,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return {
    ...settings,
    suggestedSlug: settings.slug ? null : await freeSlug(t?.name ?? ""),
    mpEnabled: mpEnabled(),
    account: await accountView(tx),
    acceptCard: t?.acceptCard ?? true,
    inUse: await salonPayWay(tx, tenantId),
    pixMasked: normalizePixKey(t?.pixKey) ? maskPixKey(t!.pixKey!) : null,
    deposit: t?.deposit ?? false,
    depositPct: t?.depositPct ?? 30,
  };
}
