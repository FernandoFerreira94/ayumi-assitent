"use server";

import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@/db/client";
import { isWhatsAppConnected, loadWaTenant } from "@/features/messaging/provider";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { writableOrReadOnly } from "@/lib/writable";
import { agentAccess } from "./access";
import { saveAgentConfig, saveAgentRules } from "./config";
import { agentPatchSchema } from "./config-rules";

/** Cada ajuste da tela salva sozinho. Só quem mexe nos Ajustes do salão, e só com o pacote liberado. */
export async function saveAgentAction(input: unknown): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const p = agentPatchSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  const { tenantId, userId } = me;
  try {
    if ((await agentAccess(tenantId)) !== "ready") return fail("NOT_ALLOWED");
    if (p.data.enabled) {
      const wa = await loadWaTenant(getDb(), tenantId);
      if (!wa || !isWhatsAppConnected(wa)) return fail("WHATSAPP_OFFLINE");
    }
    const { rules, ...config } = p.data;
    if (rules !== undefined) await saveAgentRules(tenantId, rules);
    if (Object.keys(config).length) await withTenant(tenantId, (tx) => saveAgentConfig(tx, tenantId, userId, config));
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch (e) {
    log("error", "agenda_ai_save_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
