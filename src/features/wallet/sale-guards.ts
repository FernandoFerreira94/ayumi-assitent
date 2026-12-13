import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, tenants } from "@/db/schema";
import { mpEnabled } from "@/features/payments/accounts";
import type { ErrorCode } from "@/lib/errors";
import type { SellRefusal } from "./packages";

/** Recusa da venda do pacote como código do catálogo. */
export const REFUSAL: Record<SellRefusal, ErrorCode> = {
  not_found: "NOT_FOUND",
  scheduled: "PROMO_NOT_STARTED",
  ended: "PROMO_ENDED",
  sold_out: "PROMO_SOLD_OUT",
  already_bought: "PROMO_ALREADY_BOUGHT",
  paused: "PROMO_PAUSED",
  bad_price: "VALIDATION",
};

/** Horário do link fora do expediente / cedo demais / inválido, como código do catálogo. */
export const CHECK_FAILURE = {
  closed: "PACKAGE_LINK_CLOSED",
  too_soon: "PACKAGE_LINK_TOO_SOON",
  invalid: "VALIDATION",
} as const;

/** Vale para vender "por link": Mercado Pago ligado e cliente com telefone que não pediu SAIR. */
export async function linkSaleBlocker(tx: Tx, tenantId: string, clientId: string): Promise<ErrorCode | null> {
  const [t] = await tx.select({ mode: tenants.depositMode }).from(tenants).where(eq(tenants.id, tenantId));
  if (t?.mode !== "mercadopago" || !mpEnabled()) return "PAY_LINK_OFF";
  const [c] = await tx
    .select({ phone: clients.phoneE164, optedOut: clients.optedOutAt })
    .from(clients)
    .where(eq(clients.id, clientId));
  if (!c) return "NOT_FOUND";
  return c.phone && !c.optedOut ? null : "NO_PHONE";
}
