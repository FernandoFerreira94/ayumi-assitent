import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenants } from "@/db/schema";
import { receiverOf } from "@/features/payments/receiver";
import { normalizePixKey } from "@/features/wallet/pix-brcode";
import type { PayWay } from "./pay-rules";
import { payOnlineFor } from "./settings";

/** Por onde o estabelecimento recebe pelo link: Mercado Pago em uso e ativo; senão Pix com chave reconhecida; senão nada. */
export async function salonPayWay(tx: Tx, tenantId: string): Promise<PayWay | null> {
  const [t] = await tx
    .select({ mode: tenants.depositMode, pixKey: tenants.pixKey })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  if (!t) return null;
  if (await payOnlineFor(tx, tenantId, t.mode)) return "mercadopago";
  return normalizePixKey(t.pixKey) ? "pix" : null;
}

/** O meio de um serviço: o próprio de quem aluga e recebe no Pix dele não passa pelo estabelecimento (`receiverOf`). */
export async function servicePayWay(
  tx: Tx,
  service: { ownerProfessionalId: string | null },
  salon: PayWay | null,
): Promise<PayWay | null> {
  if (!service.ownerProfessionalId) return salon;
  const r = await receiverOf(tx, service.ownerProfessionalId);
  if (r.payee !== "professional") return salon;
  return normalizePixKey(r.pixKey) ? "pix" : null;
}
