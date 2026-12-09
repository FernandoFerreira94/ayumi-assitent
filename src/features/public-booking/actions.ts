"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { whatsappState } from "@/features/shell/status";
import { fail, type ActionResult } from "@/lib/errors";
import { requireWritableTenant } from "@/lib/tenant";
import { savePublicSettings } from "./settings";

const input = z.object({
  on: z.boolean(),
  slug: z.string().max(80),
  needsOk: z.boolean(),
  serviceIds: z.array(z.uuid()).max(200),
});

/** Ajustes > Agendamento online. Ligar confere o WhatsApp ao vivo: sem ele o cliente não recebe o código. */
export async function savePublicSettingsAction(raw: unknown): Promise<ActionResult> {
  const { tenantId } = await requireWritableTenant();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION");
  try {
    if (parsed.data.on) {
      const wa = await whatsappState(tenantId);
      if (wa === "other") return fail("WHATSAPP_REQUIRED");
      if (wa === "unavailable") return fail("WHATSAPP_UNAVAILABLE");
    }
    const res = await withTenant(tenantId, (tx) => savePublicSettings(tx, tenantId, parsed.data));
    if (res.ok) revalidatePath("/ajustes", "layout");
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_settings_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}
