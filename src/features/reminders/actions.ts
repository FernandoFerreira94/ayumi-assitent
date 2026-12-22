"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { getMessageSettings, MESSAGE_KEYS, saveMessageSettings, type MessageKey, type MessageSettings } from "./core";
import {
  DEFAULT_BOOKING,
  DEFAULT_CANCEL,
  DEFAULT_DEPOSIT_DUE,
  DEFAULT_REMINDER,
  DEFAULT_REPLY,
  DEFAULT_RESCHEDULE,
  DEFAULT_SECOND,
  TEMPLATE_MAX,
} from "./text";

const hours = z.coerce.number().int().min(1).max(72);
const template = z
  .string()
  .transform((s) => s.replace(/\r\n?/g, "\n").trim())
  .pipe(z.string().max(TEMPLATE_MAX));

/** Texto igual ao padrão (ou em branco) = null: quando o padrão do app mudar, ela recebe o novo. */
const own = (value: string, fallback: string) => (value && value !== fallback ? value : null);

/** Liga/desliga de cada mensagem. O 2º aviso desligado é `secondHours = null` (volta com 3 h ou menos que o 1º). */
function onPatch(key: MessageKey, on: boolean, s: MessageSettings): Partial<MessageSettings> {
  switch (key) {
    case "booking":
      return { bookingOn: on };
    case "first":
      return { first: on };
    case "second":
      return { secondHours: on ? (s.secondHours ?? Math.max(1, Math.min(3, s.hours - 1))) : null };
    case "deposit":
      return { depositOn: on };
    case "reschedule":
      return { rescheduleOn: on };
    case "cancel":
      return { cancelOn: on };
    case "replies":
      return { replyOn: on };
  }
}

/** Como responder à cliente que escolhe um dos horários oferecidos: remarcar sozinho ou só avisar a profissional. */
export async function setRescheduleOfferAuto(auto: boolean): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (typeof auto !== "boolean") return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) => saveMessageSettings(tx, tenantId, { rescheduleOfferAuto: auto }));
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

const done = () => {
  revalidatePath("/ajustes", "layout");
  return ok();
};

/** Switch da linha na Central: liga ou desliga uma mensagem sem abrir o editor. */
export async function setMessageOn(key: MessageKey, on: boolean): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!MESSAGE_KEYS.includes(key) || typeof on !== "boolean") return fail("VALIDATION");
  try {
    await withTenant(tenantId, async (tx) =>
      saveMessageSettings(tx, tenantId, onPatch(key, on, await getMessageSettings(tx))),
    );
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Preferências do topo da Central: como chamar a cliente e a linha da sessão do pacote. */
export async function saveMessagePrefs(prefs: { fullName: boolean; packageLine: boolean }): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = z.object({ fullName: z.boolean(), packageLine: z.boolean() }).safeParse(prefs);
  if (!p.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) => saveMessageSettings(tx, tenantId, p.data));
    return done();
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Editor de uma mensagem (sheet no celular, painel no desktop): ligada ou não, texto(s) e, nos avisos, as horas.
 * Texto em branco = volta ao padrão do app.
 */
export async function saveMessage(key: MessageKey, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!MESSAGE_KEYS.includes(key)) return fail("VALIDATION");
  const on = fd.get("on") === "1";
  const text = (field: string, fallback: string) => {
    const p = template.safeParse(fd.get(field) ?? "");
    return p.success ? own(p.data, fallback) : undefined;
  };
  try {
    return await withTenant(tenantId, async (tx) => {
      const s = await getMessageSettings(tx);
      let patch: Partial<MessageSettings>;
      if (key === "first" || key === "second") {
        const h = hours.safeParse(fd.get("hours"));
        if (!h.success) return fail("VALIDATION", "hours");
        const body = text("template", key === "first" ? DEFAULT_REMINDER : DEFAULT_SECOND);
        if (body === undefined) return fail("VALIDATION", "template");
        if (key === "first") {
          // Com o 2º ligado, o 1º tem de sair antes dele (mais horas de antecedência)
          if (on && s.secondHours !== null && h.data <= s.secondHours) return fail("VALIDATION", "hours");
          // O 2º aviso não tem editor ("Igual ao 1º aviso"): leva o mesmo texto
          patch = { first: on, hours: h.data, reminderTemplate: body, secondTemplate: body };
        } else {
          if (on && s.first && h.data >= s.hours) return fail("VALIDATION", "hours");
          patch = { secondHours: on ? h.data : null, secondTemplate: body };
        }
      } else if (key === "replies") {
        const confirm = text("confirm", DEFAULT_REPLY.confirm);
        const reschedule = text("reschedule", DEFAULT_REPLY.reschedule);
        const cancel = text("cancel", DEFAULT_REPLY.cancel);
        if (confirm === undefined || reschedule === undefined || cancel === undefined)
          return fail("VALIDATION", "template");
        patch = { replyOn: on, replyConfirm: confirm, replyReschedule: reschedule, replyCancel: cancel };
      } else {
        const fallback = {
          booking: DEFAULT_BOOKING,
          deposit: DEFAULT_DEPOSIT_DUE,
          reschedule: DEFAULT_RESCHEDULE,
          cancel: DEFAULT_CANCEL,
        }[key];
        const body = text("template", fallback);
        if (body === undefined) return fail("VALIDATION", "template");
        patch =
          key === "booking"
            ? { bookingOn: on, bookingTemplate: body }
            : key === "deposit"
              ? { depositOn: on, depositTemplate: body }
              : key === "reschedule"
                ? { rescheduleOn: on, rescheduleTemplate: body }
                : { cancelOn: on, cancelTemplate: body };
      }
      await saveMessageSettings(tx, tenantId, patch);
      return done();
    });
  } catch {
    return fail("UNKNOWN");
  }
}
