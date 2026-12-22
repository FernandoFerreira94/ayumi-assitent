import "server-only";
import { type WaState, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";
import { bolhaWebhookUrl } from "@/features/messaging/webhook-url";
import { pairInstance, renewOnce } from "@/features/whatsapp/core";

export type SupportWa = { state: WaState; agentEnabled: boolean; phone: string };

export type PairSupportResult =
  { pairingCode: string; qr: string | null } | { connected: true } | { error: "phone" };

type Deps = { webhook?: (instance: string) => string | null; sleep?: (ms: number) => Promise<void> };

/**
 * Código de pareamento para o número de suporte da Bubbly na instância `instance` (decidida pelo servidor).
 * Já conectado não é derrubado. O webhook vai para a rota da Bolha, para as mensagens chegarem ao agente.
 */
export async function pairSupport(
  admin: WhatsAppAdmin,
  instance: string,
  phone: string,
  previous: string | null,
  deps: Deps = {},
): Promise<PairSupportResult> {
  const { webhook = bolhaWebhookUrl, sleep } = deps;
  const r = await renewOnce("bolha", () => pairInstance(admin, instance, phone, { previous, sleep }));
  if (!r.ok) return r.reason === "open" ? { connected: true } : { error: "phone" };
  const url = webhook(instance);
  if (url) await admin.setWebhook(instance, url);
  return { pairingCode: r.pairingCode, qr: r.qr };
}

/** A IA só liga com o número conectado; desligar nunca depende disso. */
export const canEnableAgent = (state: WaState): boolean => state === "open";
