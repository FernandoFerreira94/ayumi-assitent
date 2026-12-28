"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { setPlatformAgent } from "@/features/agenda-ia/platform";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { addonEndsAt, agentAddonSchema } from "./agenda-ia-rules";
import { logAdminAccess } from "./audit";
import { requireAdmin } from "./guard";

/** Admin liga (com ou sem prazo) ou desliga a Agenda automática de um estabelecimento. */
export async function setAgentAddonAdminAction(input: {
  tenantId: unknown;
  on: unknown;
  amount?: unknown;
  unit?: unknown;
}): Promise<ActionResult<{ until: string | null }>> {
  const { userId } = await requireAdmin();
  const p = agentAddonSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  const { tenantId, on, amount, unit } = p.data;
  const until = on && amount ? addonEndsAt(new Date(), amount, unit) : null;
  try {
    const rows = await getDb()
      .update(tenants)
      .set({ addonAgendaAutomatica: on, addonAgendaAte: until })
      .where(eq(tenants.id, tenantId))
      .returning({ id: tenants.id });
    if (!rows.length) return fail("NOT_FOUND");
    await logAdminAccess({ userId, action: on ? "agent_addon_on" : "agent_addon_off", target: tenantId });
    revalidatePath("/", "layout");
    return ok({ until: until?.toISOString() ?? null });
  } catch (e) {
    log("error", "admin_agent_addon_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Chave geral: desligada, a IA não roda em conta nenhuma a partir da próxima mensagem. */
export async function setAgentPlatformAdminAction(input: { on: unknown }): Promise<ActionResult<null>> {
  const { userId } = await requireAdmin();
  const p = z.object({ on: z.boolean() }).safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    await setPlatformAgent(p.data.on, userId);
    await logAdminAccess({ userId, action: p.data.on ? "agent_platform_on" : "agent_platform_off" });
    revalidatePath("/admin/suporte");
    return ok(null);
  } catch (e) {
    log("error", "admin_agent_platform_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
