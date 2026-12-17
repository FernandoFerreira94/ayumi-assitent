import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, professionals, tenants } from "@/db/schema";
import { ownPixKey } from "@/features/team/payout";

export type Receiver = {
  payee: "salon" | "professional";
  mode: "pix_key" | "mercadopago" | null;
  pixKey: string | null;
  name: string;
  city: string | null;
};

/**
 * Quem recebe o sinal ou o link de um atendimento (R2): quem aluga e tem chave Pix em "Como recebe" recebe no
 * Pix dela (sempre chave, nunca Mercado Pago). Qualquer outro caso recebe pelo salão. `mode` é o que o salão
 * escolheu: quem chama ainda confere se o Mercado Pago está ligado (`payoutOf`).
 */
export async function receiverOf(tx: Tx, professionalId: string): Promise<Receiver> {
  const [p] = await tx
    .select({
      bond: professionals.bond,
      method: professionals.payoutMethod,
      details: professionals.payoutDetails,
      displayName: professionals.displayName,
      tenantId: professionals.tenantId,
    })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  const [t] = await tx
    .select({ mode: tenants.depositMode, pixKey: tenants.pixKey, name: tenants.name, city: tenants.addressCity })
    .from(tenants)
    .where(p ? eq(tenants.id, p.tenantId) : undefined);
  const ownKey = p?.method ? ownPixKey(p.bond, { method: p.method, details: p.details }) : null;
  if (ownKey) return { payee: "professional", mode: "pix_key", pixKey: ownKey, name: p!.displayName, city: t?.city ?? null };
  return { payee: "salon", mode: t?.mode ?? null, pixKey: t?.pixKey ?? null, name: t?.name ?? "", city: t?.city ?? null };
}

/** null = atendimento não existe (ou é de outro salão). */
export async function receiverForAppointment(tx: Tx, appointmentId: string): Promise<Receiver | null> {
  const [a] = await tx
    .select({ professionalId: appointments.professionalId })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!a) return null;
  return receiverOf(tx, a.professionalId);
}
