import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { teamInvites, tenants } from "@/db/schema";
import { messagingForInstance } from "@/features/messaging/evolution";
import { adminFromEnv } from "@/features/messaging/evolution-admin";
import { phoneCandidates } from "@/features/messaging/replies";
import { sendDirect } from "@/features/messaging/send";
import type { ErrorCode } from "@/lib/errors";

export type InviteSend = { status: "sent" | "failed"; code: ErrorCode | null; externalId: string | null };

const salonRow = async (tenantId: string) => {
  const [t] = await getDb()
    .select({ instance: tenants.whatsappInstance, businessPhone: tenants.businessPhone })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return t;
};

/** Instância do WhatsApp do salão (null = sem WhatsApp conectado). */
export const salonInstance = async (tenantId: string) => (await salonRow(tenantId))?.instance ?? null;

/** O número é o do próprio estabelecimento (telefone comercial ou WhatsApp conectado)? */
export async function isSalonPhone(tenantId: string, phoneE164: string): Promise<boolean> {
  const t = await salonRow(tenantId);
  if (t?.businessPhone === phoneE164) return true;
  const admin = t?.instance ? adminFromEnv() : null;
  // Evolution fora do ar não impede o cadastro
  const connected = admin ? await admin.number(t!.instance!).catch(() => null) : null;
  return !!connected && phoneCandidates(connected).includes(phoneE164);
}

/** Manda o convite pelo WhatsApp do salão e grava o resultado no convite (o webhook atualiza a entrega). */
export async function sendInviteWhatsapp(
  tenantId: string,
  inviteId: string,
  phoneE164: string,
  message: string,
): Promise<InviteSend> {
  const instance = (await salonRow(tenantId))?.instance;
  const res = await sendDirect(instance ? messagingForInstance(instance) : null, phoneE164, message);
  const out: InviteSend = res.ok
    ? { status: "sent", code: null, externalId: res.data.id }
    : { status: "failed", code: res.code, externalId: null };
  if (!res.ok) console.error(JSON.stringify({ level: "error", msg: "invite_send_failed", code: res.code }));
  // Falha ao gravar não desfaz o envio: a pessoa não pode receber o convite duas vezes
  await withTenant(tenantId, (tx) =>
    tx
      .update(teamInvites)
      .set({ externalId: out.externalId, delivery: out.status, deliveryAt: new Date() })
      .where(eq(teamInvites.id, inviteId)),
  ).catch(() => console.error(JSON.stringify({ level: "warn", msg: "invite_record_failed" })));
  return out;
}
