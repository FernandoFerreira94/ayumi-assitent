"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { paymentAccounts, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { canOpenPath } from "@/features/team/access";
import { canAs } from "@/features/team/permissions";
import { cancelOpenCharges, disconnect, mpEnabled } from "./accounts";
import { payoutOf, type PayoutFor } from "./payout";

const done = () => {
  revalidatePath("/pagamentos");
  revalidatePath("/ajustes");
  return ok();
};

/** Como o sinal é cobrado: Pix próprio (chave) ou Mercado Pago (só com a conta conectada e ativa). */
export async function setDepositModeAction(mode: unknown): Promise<ActionResult> {
  if (mode !== "pix_key" && mode !== "mercadopago") return fail("VALIDATION", "mode");
  if (mode === "mercadopago" && !mpEnabled()) return fail("VALIDATION", "mode");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    const okMode = await withTenant(tenantId, async (tx) => {
      if (mode === "mercadopago") {
        const [a] = await tx
          .select({ status: paymentAccounts.status })
          .from(paymentAccounts)
          .where(eq(paymentAccounts.tenantId, tenantId));
        if (a?.status !== "active") return false;
      }
      if (mode === "pix_key") await cancelOpenCharges(tx, tenantId);
      await tx.update(tenants).set({ depositMode: mode }).where(eq(tenants.id, tenantId));
      return true;
    });
    return okMode ? done() : fail("VALIDATION", "account");
  } catch {
    return fail("UNKNOWN");
  }
}

/** Página de pagamento oferece cartão além do Pix. */
export async function setAcceptCardAction(on: unknown): Promise<ActionResult> {
  if (typeof on !== "boolean") return fail("VALIDATION", "acceptCard");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    await withTenant(tenantId, (tx) => tx.update(tenants).set({ acceptCard: on }).where(eq(tenants.id, tenantId)));
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Desliga o Mercado Pago aqui: apaga os tokens e o sinal volta para o Pix próprio. */
export async function disconnectMercadoPagoAction(): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    await withTenant(tenantId, (tx) => disconnect(tx, tenantId));
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Por onde o estabelecimento recebe o sinal/link agora (chip nas telas que pedem pagamento). Só leitura. */
export async function payoutAction(): Promise<PayoutFor | null> {
  const { tenantId, role } = await requireTenant();
  try {
    return await withTenant(tenantId, async (tx) => {
      const [t] = await tx
        .select({ mode: tenants.depositMode, pixKey: tenants.pixKey, account: paymentAccounts.status })
        .from(tenants)
        .leftJoin(paymentAccounts, eq(paymentAccounts.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      const p = payoutOf({ mode: t?.mode, pixKey: t?.pixKey, mpOn: mpEnabled(), accountActive: t?.account === "active" });
      // Quem não abre Pagamentos (a profissional) vê o aviso sem o atalho
      return { ...p, canSetup: canOpenPath(role, "/pagamentos") };
    });
  } catch {
    return null;
  }
}
