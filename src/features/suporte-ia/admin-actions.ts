"use server";

import { revalidatePath } from "next/cache";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { adminFromEnv, WhatsAppAdminError, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";
import { bolhaWebhookUrl } from "@/features/messaging/webhook-url";
import { getSupportAgentEnabled, getSupportPhone, setSupportAgentEnabled } from "@/features/support/contact";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { canEnableAgent, pairSupport, type SupportWa } from "./connection";

/** Código de pareamento (só para comparar com o novo; nada disso vai para a Evolution). */
const CODE_RE = /^[A-Z0-9-]{4,16}$/i;

type Setup = { admin: WhatsAppAdmin; instance: string } | { missing: "instance" | "evolution" };

/** A instância vem do servidor (`BOLHA_INSTANCE`), nunca do cliente. */
function setup(): Setup {
  const instance = process.env.BOLHA_INSTANCE;
  if (!instance) return { missing: "instance" };
  const admin = adminFromEnv();
  return admin ? { admin, instance } : { missing: "evolution" };
}

function unavailable(action: string, e: unknown) {
  log("error", "support_wa_failed", { action, ...errCode(e), evolution: e instanceof WhatsAppAdminError });
  return fail("WHATSAPP_UNAVAILABLE");
}

/** Situação do número, da chave e do número salvo. Conectado: garante o webhook da Bolha. */
export async function supportWhatsappStatus(): Promise<ActionResult<SupportWa | { missing: "instance" | "evolution" }>> {
  await requireAdmin();
  const s = setup();
  if ("missing" in s) return ok({ missing: s.missing });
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
    return ok({ state, agentEnabled, phone });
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
