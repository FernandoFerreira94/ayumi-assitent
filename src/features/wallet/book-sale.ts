import type { Tx } from "@/db/client";
import { getHours } from "@/features/hours/core";
import { lockTenant } from "@/features/blocks/core";
import { checkPackageLinkAt } from "@/features/payments/package-link-schedule";
import type { ErrorCode } from "@/lib/errors";
import { todayStr } from "@/lib/dates";
import { sellPackage } from "./packages";
import type { PackageSalePlan } from "./package-sale";
import { CHECK_FAILURE, linkSaleBlocker, REFUSAL } from "./sale-guards";

export type BookSale =
  | { ok: true; clientPackageId: string; link: "now" | "scheduled" | null }
  | { ok: false; code: ErrorCode; field?: string };

/**
 * Vende o pacote do plano para a cliente, dentro da transação do agendar (nada fica gravado se o horário falhar).
 * `link`: "now" = mandar o link depois do commit; "scheduled" = o varredor manda na data; null = sem link agora.
 * O restante só ganha link agendado com Mercado Pago e telefone; sem eles fica "a receber".
 */
export async function sellWithBooking(
  tx: Tx,
  input: { tenantId: string; clientId: string; plan: PackageSalePlan; createdBy: string | null },
): Promise<BookSale> {
  const { tenantId, clientId, plan, createdBy } = input;
  await lockTenant(tx, tenantId);
  const isLink = plan.via === "link";
  const hours = isLink || plan.restDate ? await getHours(tx) : null;
  const blocked = isLink || plan.restDate ? await linkSaleBlocker(tx, tenantId, clientId) : null;
  if (isLink && blocked) return { ok: false, code: blocked };

  let linkAt: Date | null = null;
  if (plan.mode === "later") {
    const at = checkPackageLinkAt(hours!, plan.linkDate ?? "", plan.linkTime ?? "", Date.now());
    if (!(at instanceof Date)) return { ok: false, code: CHECK_FAILURE[at], field: "linkDate" };
    linkAt = at;
  }
  let balanceLinkAt: Date | null = null;
  if (plan.restDate && !blocked) {
    const at = checkPackageLinkAt(hours!, plan.restDate, plan.restTime ?? "", Date.now());
    if (!(at instanceof Date)) return { ok: false, code: CHECK_FAILURE[at], field: "restDate" };
    balanceLinkAt = at;
  }

  const split = plan.mode === "split" && plan.depositCents !== null;
  const sold = await sellPackage(tx, {
    tenantId,
    clientId,
    templateId: plan.templateId,
    method: isLink ? "link" : plan.method,
    today: todayStr(),
    createdBy,
    priceCents: plan.priceCents,
    ...(isLink ? { link: { chargeCents: split ? plan.depositCents! : plan.priceCents, linkAt } } : {}),
    ...(split ? { split: { depositCents: plan.depositCents!, balanceLinkAt } } : {}),
  });
  if (!sold.ok) return { ok: false, code: REFUSAL[sold.reason], field: sold.reason === "bad_price" ? "priceCents" : undefined };
  return { ok: true, clientPackageId: sold.clientPackageId, link: !isLink ? null : plan.mode === "later" ? "scheduled" : "now" };
}
