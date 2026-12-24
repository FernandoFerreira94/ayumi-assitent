"use server";

import { and, eq, gte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { billingMessagePacks } from "@/db/schema";
import { loadWaTenant, paidByBubbly } from "@/features/messaging/provider";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { createMercadoPagoBilling } from "./mercadopago-billing";
import { openPackCheckout, syncPendingPacks } from "./pack-purchase";
import { getPack } from "./packs";
import { canCheckout } from "./tenant-flag";
import { loadAllowance } from "./wa-allowance";

/** Quanto tempo depois do pagamento a volta à tela ainda confirma a compra. */
const CONFIRM_WINDOW_MS = 30 * 60_000;

const buyInput = z.object({ packId: z.string(), method: z.enum(["pix", "card"]) });

/** Compra um pacote. Do navegador vêm só o id do pacote e a forma de pagamento; o valor é o do plans.json. */
export async function buyPackAction(input: { packId: unknown; method: unknown }): Promise<ActionResult<{ url: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    const p = buyInput.safeParse(input);
    if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
    const pack = getPack(p.data.packId);
    if (!pack) return fail("VALIDATION", "packId");

    if (!(await canCheckout(tenantId))) return fail("BILLING_UNAVAILABLE");
    const db = getDb();
    const wa = await loadWaTenant(db, tenantId);
    if (!wa || !paidByBubbly(wa.provider)) return fail("BILLING_UNAVAILABLE");
    const now = new Date();
    // Plano sem direito ao saldo deixa o pacote parado: não se vende
    if (!(await loadAllowance(tenantId, now)).ok) return fail("WA_PACK_PLAN_INACTIVE");

    const r = await openPackCheckout(db, createMercadoPagoBilling(), { tenantId, pack, method: p.data.method }, now);
    return "url" in r ? ok({ url: r.url }) : fail(r.code);
  } catch (e) {
    log("error", "billing_pack_buy_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Na volta do MP: procura o pagamento das compras pendentes do salão, sem esperar o aviso. */
export async function syncMyPacksAction(): Promise<ActionResult<{ confirmed: boolean }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await canCheckout(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const db = getDb();
    const now = new Date();
    await syncPendingPacks(db, createMercadoPagoBilling(), now, tenantId);
    const [paid] = await db
      .select({ id: billingMessagePacks.id })
      .from(billingMessagePacks)
      .where(
        and(
          eq(billingMessagePacks.tenantId, tenantId),
          eq(billingMessagePacks.status, "approved"),
          gte(billingMessagePacks.paidAt, new Date(now.getTime() - CONFIRM_WINDOW_MS)),
        ),
      )
      .limit(1);
    if (paid) revalidatePath("/ajustes/whatsapp");
    return ok({ confirmed: !!paid });
  } catch (e) {
    log("warn", "billing_pack_sync_mine_failed", errCode(e));
    return fail("BILLING_UNAVAILABLE");
  }
}
