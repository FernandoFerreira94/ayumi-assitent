"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireWritableTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { messagingForTenant } from "@/features/messaging/provider";
import { isDateStr } from "@/lib/dates";
import { errCode } from "@/lib/log";
import { addToWaitlist, removeFromWaitlist } from "./core";
import { offerDraft, sendOffer } from "./offer";

const addInput = z.object({
  clientId: z.uuid(),
  serviceIds: z.array(z.uuid(), "Escolha o serviço").min(1, "Escolha o serviço").max(10),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  shifts: z.array(z.enum(["manha", "tarde", "noite"])).max(3),
});

/** A dona coloca a cliente na lista de espera (a entrada pelo link público é da Task 8). */
export async function addToWaitlistAction(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const me = await requireWritableTenant();
  if (!canAs(me, "agenda.edit")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = addInput.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  try {
    const res = await withTenant(tenantId, (tx) =>
      addToWaitlist(tx, tenantId, { ...parsed.data, source: "owner" }, new Date()),
    );
    if (res.ok) revalidatePath("/clientes");
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "waitlist_add_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

export async function removeFromWaitlistAction(id: string): Promise<ActionResult> {
  const me = await requireWritableTenant();
  if (!canAs(me, "agenda.edit")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!z.uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    const changed = await withTenant(tenantId, (tx) => removeFromWaitlist(tx, id));
    if (!changed) return fail("NOT_FOUND");
    revalidatePath("/clientes");
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "waitlist_remove_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

const slotInput = z.object({
  entryId: z.uuid(),
  date: z.string().refine(isDateStr),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const offerInput = slotInput.extend({ depositCents: z.number().int().min(0).max(10_000_000).nullable() });

/** Rascunho da oferta (sinal sugerido e prévia do texto) para a dona conferir. */
export async function offerDraftAction(raw: unknown): ReturnType<typeof offerDraft> {
  const me = await requireWritableTenant();
  if (!canAs(me, "agenda.edit")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = slotInput.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  try {
    const { entryId, date, time } = parsed.data;
    return await withTenant(tenantId, (tx) => offerDraft(tx, entryId, date, time));
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "waitlist_offer_draft_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

/** A dona oferece a vaga à cliente da lista pelo WhatsApp. */
export async function offerWaitlistSlotAction(raw: unknown): Promise<ActionResult<{ offerId: string }>> {
  const me = await requireWritableTenant();
  if (!canAs(me, "agenda.edit")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = offerInput.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  try {
    const res = await sendOffer(tenantId, parsed.data, { portFor: (t) => messagingForTenant(t), now: new Date() });
    if (res.ok) {
      revalidatePath("/clientes");
      revalidatePath("/vagas");
    }
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "waitlist_offer_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
