"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { adminForTenant, loadWaTenant, paidByBubbly } from "@/features/messaging/provider";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { writableOrReadOnly } from "@/lib/writable";
import { connectMeta } from "./meta-connect";
import { usesOfficialWhatsApp } from "./official";

const metaId = z.string().regex(/^\d{5,30}$/);
const inputSchema = z.object({ code: z.string().min(1).max(2000), wabaId: metaId, phoneNumberId: metaId.optional() });

/** Quem pode mexer no WhatsApp oficial do salão; devolve o código do erro quando não pode. */
async function officialOwner(): Promise<{ error: ErrorCode } | { tenantId: string }> {
  const me = await writableOrReadOnly();
  if (!me.ok) return { error: "ACCOUNT_READ_ONLY" as const };
  if (!canAs(me, "salon.settings")) return { error: "FORBIDDEN" as const };
  if (!(await usesOfficialWhatsApp(me.tenantId))) return { error: "NOT_ALLOWED" as const };
  return { tenantId: me.tenantId };
}

function logError(action: string, e: unknown) {
  console.error(
    JSON.stringify({ level: "error", msg: "whatsapp_meta_failed", action, err: e instanceof Error ? e.message : String(e) }),
  );
}

export async function connectOfficial(input: z.input<typeof inputSchema>): Promise<ActionResult> {
  const me = await officialOwner();
  if ("error" in me) return fail(me.error);
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return fail("WHATSAPP_NOT_FINISHED");
  try {
    const t = await loadWaTenant(getDb(), me.tenantId);
    // Conectar pela Meta trocaria o provedor, e o saldo comprado deixaria de valer
    if (t && paidByBubbly(t.provider)) return fail("NOT_ALLOWED");
    const result = await connectMeta(me.tenantId, parsed.data);
    if (result === "not_finished") return fail("WHATSAPP_NOT_FINISHED");
    if (result === "number_in_use") return fail("WHATSAPP_NUMBER_IN_USE");
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch (e) {
    logError("connect", e);
    return fail("WHATSAPP_UNAVAILABLE");
  }
}

export async function disconnectOfficial(): Promise<ActionResult> {
  const me = await officialOwner();
  if ("error" in me) return fail(me.error);
  try {
    const t = await loadWaTenant(getDb(), me.tenantId);
    // Salão ainda no QR code não tem o que desconectar por aqui
    if (t?.provider !== "meta") return ok();
    const admin = adminForTenant(t);
    if (!admin) return fail("WHATSAPP_UNAVAILABLE");
    await admin.disconnect();
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch (e) {
    logError("disconnect", e);
    return fail("WHATSAPP_UNAVAILABLE");
  }
}
