"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { syncAppointmentSafe } from "@/features/google/server";
import { sendBookingNow } from "@/features/messaging/booking-send";
import { whatsappState } from "@/features/shell/status";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireWritableTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { approvePublicBooking, refusePublicBooking } from "./approval";
import { savePublicSettings, setPublicBookingOn } from "./settings";

const input = z.object({
  on: z.boolean(),
  slug: z.string().max(80),
  needsOk: z.boolean(),
  serviceIds: z.array(z.uuid()).max(200),
  windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
  payFull: z.boolean(),
  waitlistOn: z.boolean(),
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

/** Chave "Receber agendamentos pelo link" sozinha, sem reenviar o resto da folha. Ligar confere o WhatsApp ao vivo. */
export async function togglePublicBookingAction(on: boolean): Promise<ActionResult> {
  const { tenantId } = await requireWritableTenant();
  if (typeof on !== "boolean") return fail("VALIDATION");
  try {
    if (on) {
      const wa = await whatsappState(tenantId);
      if (wa === "other") return fail("WHATSAPP_REQUIRED");
      if (wa === "unavailable") return fail("WHATSAPP_UNAVAILABLE");
    }
    const res = await withTenant(tenantId, (tx) => setPublicBookingOn(tx, tenantId, on));
    if (res.ok) revalidatePath("/ajustes", "layout");
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_toggle_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

const idInput = z.string().uuid();

function refreshAgenda() {
  revalidatePath("/", "layout");
  revalidatePath("/agenda");
  revalidatePath("/pendencias");
}

/**
 * Sino: a dona aprova um agendamento do link que esperava o ok dela. Confirma, manda a confirmação à cliente (pedido
 * dela ao tocar, então sai mesmo com o aviso de agendamento desligado na Central; SAIR e falta de telefone continuam
 * valendo) e atualiza o Google. `messaged` diz se a cliente recebeu a mensagem.
 */
export async function approvePublicBookingAction(id: string): Promise<ActionResult<{ messaged: boolean }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const parsed = idInput.safeParse(id);
  if (!parsed.success) return fail("VALIDATION");
  const { tenantId } = writable;
  try {
    const res = await withTenant(tenantId, (tx) => approvePublicBooking(tx, parsed.data));
    if (!res.ok) return res;
    const sent = await sendBookingNow(tenantId, parsed.data).catch(() => null);
    await syncAppointmentSafe(tenantId, parsed.data);
    refreshAgenda();
    return ok({ messaged: !!sent?.ok });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_approve_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

/** Sino: a dona recusa. Cancela (o horário volta a ficar livre) e, se o aviso de cancelamento está ligado, a cliente é avisada. */
export async function refusePublicBookingAction(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const parsed = idInput.safeParse(id);
  if (!parsed.success) return fail("VALIDATION");
  const { tenantId, userId } = writable;
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const [t] = await tx.select({ on: tenants.cancelNotice }).from(tenants).where(eq(tenants.id, tenantId));
      return refusePublicBooking(tx, parsed.data, new Date(), userId, t?.on !== false);
    });
    if (!res.ok) return res;
    await syncAppointmentSafe(tenantId, parsed.data);
    refreshAgenda();
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_refuse_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}
