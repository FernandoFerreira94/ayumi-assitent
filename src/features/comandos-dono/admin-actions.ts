"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { getSupportPhone } from "@/features/support/contact";
import { parseSupportPhone } from "@/features/support/contact-rules";
import { supportMessaging } from "@/features/support/messaging";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { isUuid } from "@/lib/uuid";
import { clearOwner, setOwner } from "./owner";
import { sameOwnerPhone } from "./owner-phone";

const NOTICE =
  "Oi! Eu sou a Bubbly 🫧 Este número agora pode me dar comandos: salvar contato, liberar dias grátis e mandar boas-vindas.";

/** O aviso ao número salvo é a conferência de que foi digitado certo. Falhar não desfaz o salvamento. */
async function sendNotice(phone: string): Promise<boolean> {
  try {
    const port = supportMessaging();
    if (!port) return false;
    await port.sendText(phone, NOTICE);
    return true;
  } catch (e) {
    log("warn", "owner_notice_failed", errCode(e));
    return false;
  }
}

/** Número que pode dar comandos pelo WhatsApp de suporte. O telefone não vai para log nem registro. */
export async function saveOwnerPhone(input: { phone: string }): Promise<ActionResult<{ noticeSent: boolean }>> {
  const { userId } = await requireAdmin();
  const p = z.object({ phone: z.string().max(40) }).safeParse(input);
  const e164 = p.success ? parseSupportPhone(p.data.phone) : null;
  if (!e164 || sameOwnerPhone(e164.slice(1), await getSupportPhone())) return fail("VALIDATION", "phone");
  try {
    await setOwner(e164, userId);
  } catch (e) {
    log("error", "owner_phone_save_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: "owner_phone_changed" });
  revalidatePath("/admin/suporte");
  return ok({ noticeSent: await sendNotice(e164) });
}

export async function disableOwnerCommands(): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  try {
    await clearOwner();
  } catch (e) {
    log("error", "owner_commands_off_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: "owner_commands_off" });
  revalidatePath("/admin/suporte");
  return ok();
}

export async function deleteLead(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (!isUuid(id)) return fail("VALIDATION");
  try {
    await getDb().execute(sql`delete from platform_leads where id = ${id}`);
  } catch (e) {
    log("error", "lead_delete_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: "lead_deleted" });
  revalidatePath("/admin/suporte");
  return ok();
}
