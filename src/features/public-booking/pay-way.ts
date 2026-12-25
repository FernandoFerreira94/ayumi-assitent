import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenants } from "@/db/schema";
import { receiverOf, type Receiver } from "@/features/payments/receiver";
import { normalizePixKey, pixCopyPaste } from "@/features/wallet/pix-brcode";
import type { PayWay, PixCharge } from "./pay-rules";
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

/** O meio de um atendimento já marcado, por quem de fato recebe. É o que vale na gravação, não o que a tela mostrou. */
export async function appointmentPayWay(
  tx: Tx,
  tenantId: string,
  professionalId: string,
): Promise<{ way: PayWay | null; receiver: Receiver }> {
  const receiver = await receiverOf(tx, professionalId);
  if (receiver.payee === "salon") return { way: await salonPayWay(tx, tenantId), receiver };
  return { way: normalizePixKey(receiver.pixKey) ? "pix" : null, receiver };
}

/** Pix "copia e cola" do que falta, na chave de quem recebe; null = chave ilegível ou nada a pagar. */
export function pixChargeFor(receiver: Receiver, amountCents: number, until: Date): PixCharge | null {
  const code = pixCopyPaste({ key: receiver.pixKey, name: receiver.name, city: receiver.city, cents: amountCents });
  return code ? { code, amountCents, until: until.toISOString() } : null;
}
