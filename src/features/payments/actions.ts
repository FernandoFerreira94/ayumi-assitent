"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { paymentAccounts, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { canAs } from "@/features/team/permissions";
import { cancelOpenCharges, disconnect, mpEnabled } from "./accounts";
import { isUuid } from "@/lib/uuid";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { saveDepositPct, savePixKey } from "@/features/wallet/core";
import { normalizePixKey } from "@/features/wallet/pix-brcode";
import { hasPixKey, payoutOf, type Payout } from "./payout";
import { receiverForAppointment } from "./receiver";

const done = () => {
  revalidatePath("/pagamentos");
  revalidatePath("/ajustes", "layout");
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

/** Cadastrar a chave e passar a receber nela num toque só (tela de Agendamento online). */
export async function savePixKeyAction(key: unknown): Promise<ActionResult> {
  if (typeof key !== "string" || key.trim().length > 140 || !normalizePixKey(key)) return fail("VALIDATION", "pixKey");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    await withTenant(tenantId, async (tx) => {
      await savePixKey(tx, tenantId, key.trim());
      await cancelOpenCharges(tx, tenantId);
      await tx.update(tenants).set({ depositMode: "pix_key" }).where(eq(tenants.id, tenantId));
    });
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Percentual do sinal (o banco aceita de 5 a 100). */
export async function setDepositPctAction(pct: unknown): Promise<ActionResult> {
  if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 5 || pct > 100) return fail("VALIDATION", "depositPct");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    await withTenant(tenantId, (tx) => saveDepositPct(tx, tenantId, pct));
    return done();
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
export async function payoutAction(): Promise<Payout | null> {
  const { tenantId } = await requireTenant();
  try {
    return await withTenant(tenantId, async (tx) => {
      const [t] = await tx
        .select({ mode: tenants.depositMode, pixKey: tenants.pixKey, account: paymentAccounts.status })
        .from(tenants)
        .leftJoin(paymentAccounts, eq(paymentAccounts.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      return payoutOf({ mode: t?.mode, pixKey: t?.pixKey, mpOn: mpEnabled(), accountActive: t?.account === "active" });
    });
  } catch {
    return null;
  }
}

/** Quem recebe este atendimento tem chave Pix? Alimenta a linha sob "Receber o resto". null = não deu para ver. */
export async function pixKeyStatusAction(appointmentId: unknown): Promise<{ has: boolean } | null> {
  if (!isUuid(appointmentId)) return null;
  const me = await requireTenant();
  if (!(await mayActOnAppointment(me, appointmentId))) return null;
  try {
    const r = await withTenant(me.tenantId, (tx) => receiverForAppointment(tx, appointmentId));
    return r ? { has: hasPixKey(r) } : null;
  } catch {
    return null;
  }
}
