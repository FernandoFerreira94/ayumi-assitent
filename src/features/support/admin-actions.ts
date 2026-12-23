"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { endNotice, insertNotice } from "./admin-write";
import { setSupportPhone } from "./contact";
import { parseSupportPhone } from "./contact-rules";
import { noticeInput } from "./rules";

/** Troca o WhatsApp que os estabelecimentos veem em Ajuda e suporte. O telefone não vai para log nem registro. */
export async function saveSupportPhone(input: { phone: string }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = z.object({ phone: z.string().max(40) }).safeParse(input);
  const e164 = p.success ? parseSupportPhone(p.data.phone) : null;
  if (!e164) return fail("VALIDATION", "phone");
  try {
    await setSupportPhone(e164, userId);
  } catch (e) {
    log("error", "support_phone_save_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: "support_phone_changed" });
  revalidatePath("/admin/suporte");
  revalidatePath("/ajustes/suporte");
  return ok();
}

export async function createPlatformNotice(input: {
  title: string;
  body: string;
  tone: string;
  days: string;
}): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = noticeInput.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  try {
    const id = await insertNotice(p.data, userId);
    await logAdminAccess({ userId, action: "notice_created", target: id });
  } catch (e) {
    log("error", "notice_create_failed", errCode(e));
    return fail("UNKNOWN");
  }
  revalidatePath("/admin/avisos");
  return ok();
}

export async function endPlatformNotice(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = z.string().uuid().safeParse(id);
  if (!p.success || !(await endNotice(p.data))) return fail("NOT_FOUND");
  await logAdminAccess({ userId, action: "notice_ended", target: p.data });
  revalidatePath("/admin/avisos");
  return ok();
}
