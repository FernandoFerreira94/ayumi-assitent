"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { adminFromEnv, WhatsAppAdminError, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";
import { bolhaWebhookUrl } from "@/features/messaging/webhook-url";
import {
  getSupportAgentEnabled,
  getSupportPhone,
  getTicketAgentSince,
  setSupportAgentEnabled,
} from "@/features/support/contact";
import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { getDb } from "@/db/client";
import { canEnableAgent, pairSupport, type SupportWa } from "./connection";

/** Código de pareamento (só para comparar com o novo; nada disso vai para a Evolution). */
const CODE_RE = /^[A-Z0-9-]{4,16}$/i;

type Setup = { admin: WhatsAppAdmin; instance: string } | { missing: "evolution" };

/** A instância vem do servidor (`SUPPORT_INSTANCE`), nunca do cliente. */
function setup(): Setup {
  const admin = adminFromEnv();
  return admin ? { admin, instance: SUPPORT_INSTANCE } : { missing: "evolution" };
}

function unavailable(action: string, e: unknown) {
  log("error", "support_wa_failed", { action, ...errCode(e), evolution: e instanceof WhatsAppAdminError });
  return fail("WHATSAPP_UNAVAILABLE");
}

/** Situação do número, das duas chaves e do número salvo. Conectado: garante o webhook da Bolha. */
export async function supportWhatsappStatus(): Promise<
  ActionResult<(SupportWa | { missing: "evolution" }) & { ticketAgentOn: boolean }>
> {
  await requireAdmin();
  // O agente dos chamados não depende do WhatsApp: a chave dele vem mesmo sem a Evolution
  const ticketAgentOn = (await getTicketAgentSince()) !== null;
  const s = setup();
  if ("missing" in s) return ok({ missing: s.missing, ticketAgentOn });
  try {
    const [state, agentEnabled, phone] = await Promise.all([
      s.admin.state(s.instance),
      getSupportAgentEnabled(),
      getSupportPhone(),
    ]);
    if (state === "open") {
      const url = bolhaWebhookUrl(s.instance);
      if (url) {
        try {
          await s.admin.setWebhook(s.instance, url);
        } catch (e) {
          log("warn", "support_wa_webhook_failed", errCode(e));
        }
      }
    }
    return ok({ state, agentEnabled, phone, ticketAgentOn });
  } catch (e) {
    return unavailable("status", e);
  }
}

/** Gera o código de pareamento para o número salvo em "número do suporte". */
export async function pairSupportWhatsapp(
  previous?: string | null,
): Promise<ActionResult<{ pairingCode: string; qr: string | null; connected?: boolean }>> {
  const { userId } = await requireAdmin();
  const s = setup();
  if ("missing" in s) return fail("WHATSAPP_UNAVAILABLE");
  const prev = typeof previous === "string" && CODE_RE.test(previous) ? previous : null;
  try {
    const r = await pairSupport(s.admin, s.instance, await getSupportPhone(), prev);
    await logAdminAccess({ userId, action: "support_wa_pair" });
    if ("error" in r) return fail("VALIDATION", "phone");
    if ("connected" in r) return ok({ pairingCode: "", qr: null, connected: true });
    return ok(r);
  } catch (e) {
    return unavailable("pair", e);
  }
}

export async function disconnectSupportWhatsapp(): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const s = setup();
  if ("missing" in s) return fail("WHATSAPP_UNAVAILABLE");
  try {
    await s.admin.logout(s.instance);
  } catch (e) {
    return unavailable("disconnect", e);
  }
  await logAdminAccess({ userId, action: "support_wa_disconnect" });
  revalidatePath("/admin/suporte");
  return ok();
}

/** Liga/desliga a IA de suporte. Ligar exige o número conectado; desligar sempre pode. */
export async function setSupportAgent(on: boolean): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (on) {
    const s = setup();
    if ("missing" in s) return fail("WHATSAPP_UNAVAILABLE");
    try {
      if (!canEnableAgent(await s.admin.state(s.instance))) return fail("VALIDATION", "state");
    } catch (e) {
      return unavailable("agent_state", e);
    }
  }
  try {
    await setSupportAgentEnabled(on, userId);
  } catch (e) {
    log("error", "support_agent_save_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: on ? "support_agent_on" : "support_agent_off" });
  revalidatePath("/admin/suporte");
  return ok();
}

const PHONE_RE = /^\+\d{8,15}$/;

/** Devolve a conversa para a Bubbly: zera o silêncio. O telefone vem da lista do servidor, mas é validado de novo. */
export async function releaseHumanConversation(phone: string): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (typeof phone !== "string" || !PHONE_RE.test(phone)) return fail("VALIDATION", "phone");
  try {
    await getDb().execute(sql`update bolha_contacts set human_until = null where phone = ${phone}`);
  } catch (e) {
    log("error", "support_human_release_failed", errCode(e));
    return fail("UNKNOWN");
  }
  // Sem telefone no registro de acesso
  await logAdminAccess({ userId, action: "support_human_release" });
  revalidatePath("/admin/suporte");
  return ok();
}
