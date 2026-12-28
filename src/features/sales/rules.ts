import { z } from "zod";

export type SaleStatus = "awaiting" | "paid" | "cancelled" | "expired" | "review" | "refunded";
export type SaleMethod = "qr_mp" | "pix_key" | "pix" | "dinheiro" | "cartao";
export type SaleLine = { qty: number; unitCents: number; unitCostCents: number | null };
export type SaleTotals = { productsCents: number; discountCents: number; serviceCents: number; totalCents: number };

export function saleTotals(lines: SaleLine[], discountCents: number, serviceCents: number): SaleTotals {
  const productsCents = lines.reduce((sum, l) => sum + l.qty * l.unitCents, 0);
  if (discountCents > productsCents) throw new Error("DISCOUNT_TOO_BIG");
  const totalCents = productsCents - discountCents + serviceCents;
  if (totalCents <= 0) throw new Error("TOTAL_ZERO");
  return { productsCents, discountCents, serviceCents, totalCents };
}

/** Lucro bruto dos produtos; item sem custo entra com custo zero (a tela avisa). */
export function saleProfitCents(
  s: { productsCents: number; discountCents: number; feeCents: number },
  lines: SaleLine[],
): number {
  const cost = lines.reduce((sum, l) => sum + l.qty * (l.unitCostCents ?? 0), 0);
  return s.productsCents - s.discountCents - cost - s.feeCents;
}

export type SalePaymentStep = "settle" | "duplicate" | "double" | "review";

/** O que fazer quando chega um pagamento aprovado, com valor exato, de uma venda. */
export function salePaymentStep(
  s: { status: SaleStatus; paidAt: Date | null; paymentId: string | null },
  paymentId: string,
): SalePaymentStep {
  if (s.status === "awaiting") return "settle";
  if (s.status === "paid") return s.paymentId === paymentId ? "duplicate" : "double";
  if ((s.status === "cancelled" || s.status === "expired") && !s.paidAt) return "review";
  return "duplicate";
}

export const saleDraft = z
  .object({
    requestKey: z.uuid(),
    items: z.array(z.object({ productId: z.uuid(), qty: z.number().int().min(1).max(999) })).max(30),
    discountCents: z.number().int().min(0).max(9_999_999),
    clientId: z.uuid().nullable(),
    appointmentId: z.uuid().nullable(),
    chargeService: z.boolean(),
    method: z.enum(["qr_mp", "pix_key", "pix", "dinheiro", "cartao"]),
    expectedTotalCents: z.number().int().min(1),
  })
  .refine((d) => d.items.length > 0 || d.chargeService, { path: ["items"] })
  .refine((d) => new Set(d.items.map((i) => i.productId)).size === d.items.length, { path: ["items"] })
  .refine((d) => !d.chargeService || !!d.appointmentId, { path: ["appointmentId"] });

export type SaleDraft = z.infer<typeof saleDraft>;
