"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { staffAuthor } from "@/db/author";
import { appointments, clients, services, tenants } from "@/db/schema";
import { syncAppointmentSafe } from "@/features/google/server";
import { sendBookingNow } from "@/features/messaging/booking-send";
import { whatsappState } from "@/features/shell/status";
import { formatTime, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireWritableTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { writableOrReadOnly } from "@/lib/writable";
import { approvePublicBooking, refusePublicBooking, type ApprovePay } from "./approval";
import { patchPublicSettings, savePublicSettings, setPublicBookingOn, turnOnPublicBooking } from "./settings";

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
  const me = await requireWritableTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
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
  const me = await requireWritableTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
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

const patchInput = z
  .object({
    needsOk: z.boolean(),
    windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
    deposit: z.boolean(),
    payFull: z.boolean(),
    waitlistOn: z.boolean(),
    serviceIds: z.array(z.uuid()).max(200),
    slug: z.string().max(80),
  })
  .partial()
  .strict();

/** Tela nova de Agendamento online: cada ajuste salva sozinho, só o campo que mudou. */
export async function updatePublicSettingsAction(patch: unknown): Promise<ActionResult> {
  const me = await requireWritableTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = patchInput.safeParse(patch);
  if (!parsed.success) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, (tx) => patchPublicSettings(tx, tenantId, parsed.data));
    if (res.ok) revalidatePath("/ajustes", "layout");
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_patch_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

/** "Ligar meu link" da primeira vez: endereço e chave juntos, conferindo o WhatsApp ao vivo. */
export async function turnOnPublicBookingAction(slug: unknown): Promise<ActionResult> {
  const me = await requireWritableTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (typeof slug !== "string" || slug.length > 80) return fail("VALIDATION", "slug");
  try {
    const wa = await whatsappState(tenantId);
    if (wa === "other") return fail("WHATSAPP_REQUIRED");
    if (wa === "unavailable") return fail("WHATSAPP_UNAVAILABLE");
    const res = await withTenant(tenantId, (tx) => turnOnPublicBooking(tx, tenantId, slug));
    if (res.ok) revalidatePath("/ajustes", "layout");
    return res;
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_turn_on_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}

const idInput = z.string().uuid();
const payInput = z.union([
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("deposit"), cents: z.number() }),
  z.object({ kind: z.literal("full") }),
]);

const WHEN = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function dayLabel(at: Date) {
  const date = todayStr(at);
  const weekday = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][new Date(`${date}T12:00:00Z`).getUTCDay()];
  return `${weekday}, ${date.slice(8, 10)}/${date.slice(5, 7)} às ${formatTime(at)}`;
}

export type ApproveInfo = {
  client: string;
  service: string;
  whenLabel: string;
  /** "Sáb, 26/12 às 14:00", para o destaque no vidro */
  dayLabel: string;
  priceCents: number;
  suggestedDepositCents: number;
};

/** Folha Aprovar do sino: dados do pedido que ainda espera o ok e a forma de receber (sinal sugerido = preço x % do sinal). */
export async function approveInfoAction(id: string): Promise<ApproveInfo | null> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return null;
  const parsed = idInput.safeParse(id);
  if (!parsed.success) return null;
  try {
    if (!(await mayActOnAppointment(writable, parsed.data))) return null;
    return await withTenant(writable.tenantId, async (tx) => {
      const [r] = await tx
        .select({
          client: clients.name,
          service: services.name,
          startsAt: appointments.startsAt,
          price: appointments.priceCents,
          pct: tenants.depositPct,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .innerJoin(tenants, eq(tenants.id, appointments.tenantId))
        .where(and(eq(appointments.id, parsed.data), inArray(appointments.bookedVia, ["public", "ai"]), eq(appointments.awaitingOwner, true)));
      if (!r) return null;
      const when = WHEN.format(r.startsAt).replace("-feira", "").replace(",", "");
      return {
        client: r.client,
        service: r.service,
        whenLabel: when,
        dayLabel: dayLabel(r.startsAt),
        priceCents: r.price,
        suggestedDepositCents: Math.min(r.price, Math.round((r.price * r.pct) / 100)),
      };
    });
  } catch {
    return null;
  }
}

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
export async function approvePublicBookingAction(
  id: string,
  pay: ApprovePay = { kind: "none" },
): Promise<ActionResult<{ messaged: boolean }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const parsed = idInput.safeParse(id);
  const payParsed = payInput.safeParse(pay);
  if (!parsed.success || !payParsed.success) return fail("VALIDATION");
  const { tenantId } = writable;
  try {
    if (!(await mayActOnAppointment(writable, parsed.data))) return fail("FORBIDDEN");
    const res = await withTenant(tenantId, (tx) => approvePublicBooking(tx, parsed.data, payParsed.data), staffAuthor(writable));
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
    if (!(await mayActOnAppointment(writable, parsed.data))) return fail("FORBIDDEN");
    const res = await withTenant(tenantId, async (tx) => {
      const [t] = await tx.select({ on: tenants.cancelNotice }).from(tenants).where(eq(tenants.id, tenantId));
      return refusePublicBooking(tx, parsed.data, new Date(), userId, t?.on !== false);
    }, staffAuthor(writable));
    if (!res.ok) return res;
    await syncAppointmentSafe(tenantId, parsed.data);
    refreshAgenda();
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_refuse_failed", error: e instanceof Error ? e.message : String(e) }));
    return fail("UNKNOWN");
  }
}
