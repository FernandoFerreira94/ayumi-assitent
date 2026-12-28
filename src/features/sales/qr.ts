import "server-only";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import type { Tx } from "@/db/client";
import { paymentsOnline, productSales, tenants } from "@/db/schema";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { SaleError } from "./core";
import type { SaleStatus } from "./rules";

export type SaleQr = {
  state: SaleStatus;
  svg: string | null;
  copyPaste: string | null;
  expiresAt: string | null;
  /** true = QR do Mercado Pago, confirma sozinho; false = chave Pix própria, que o Bubbly não enxerga */
  auto: boolean;
};

export async function saleQr(tx: Tx, saleId: string): Promise<SaleQr> {
  const [s] = await tx
    .select({
      status: productSales.status,
      method: productSales.method,
      totalCents: productSales.totalCents,
      pixKey: tenants.pixKey,
      name: tenants.name,
      city: tenants.addressCity,
    })
    .from(productSales)
    .innerJoin(tenants, eq(tenants.id, productSales.tenantId))
    .where(eq(productSales.id, saleId));
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  const auto = s.method === "qr_mp";
  let copyPaste: string | null = null;
  let expiresAt: string | null = null;
  if (s.status === "awaiting") {
    if (auto) {
      const [c] = await tx
        .select({ qr: paymentsOnline.pixQr, expiresAt: paymentsOnline.expiresAt })
        .from(paymentsOnline)
        .where(eq(paymentsOnline.saleId, saleId));
      copyPaste = c?.qr ?? null;
      expiresAt = c?.expiresAt.toISOString() ?? null;
    } else if (s.method === "pix_key") {
      copyPaste = pixCopyPaste({ key: s.pixKey, name: s.name, city: s.city, cents: s.totalCents });
    }
  }
  const svg = copyPaste ? await QRCode.toString(copyPaste, { type: "svg", margin: 1 }) : null;
  return { state: s.status, svg, copyPaste, expiresAt, auto };
}
