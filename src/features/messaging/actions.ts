"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { clients, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { requireTenant } from "@/lib/tenant";
import { messagingForInstance } from "./evolution";
import { overDailyLimit } from "./quota";
import { MAX_MESSAGE, sendDirect } from "./send";
import { listConversation, markRead, recordMessage, type ConversationMessage } from "./store";
import { errCode } from "@/lib/log";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import type { Tx } from "@/db/client";
import type { Actor } from "@/features/team/permissions";

/** A conversa é de uma cliente que o login vê (profissional: só as dela). */
const mayTalkTo = async (tx: Tx, me: Actor, clientId: string) => inClientScope(tx, clientId, await scopeFor(tx, me));
import { loadAppointmentMessages, sendConfirmRequestNow, type AppointmentMessages } from "./appointment-messages";
import { sendBookingNow } from "./booking-send";

const input = z.object({ clientId: z.string().uuid(), text: z.string().trim().min(1).max(MAX_MESSAGE) });
const clientIdOnly = z.string().uuid();

/**
 * Mensagem da dona para uma cliente, pelo WhatsApp do salão. O número vem do banco (da cliente
 * deste salão), nunca do navegador: assim não dá para usar a ação para escrever a qualquer número.
 */
export async function sendClientMessage(clientId: string, text: string): Promise<ActionResult> {
  const me = await requireTenant();
  const { tenantId } = me;
  const p = input.safeParse({ clientId, text });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  try {
    const { cli, limited } = await withTenant(tenantId, async (tx) => {
      if (!(await mayTalkTo(tx, me, p.data.clientId))) return { cli: undefined, limited: false };
      const [c] = await tx.select({ phone: clients.phoneE164 }).from(clients).where(eq(clients.id, p.data.clientId));
      return { cli: c, limited: c ? await overDailyLimit(tx) : false };
    });
    if (!cli) return fail("NOT_ALLOWED");
    if (!cli.phone) return fail("NO_PHONE");
    if (limited) return fail("RATE_LIMITED");
    const [t] = await getDb().select({ i: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
    // Só pelo WhatsApp do próprio estúdio (sem instância, sendDirect devolve WHATSAPP_OFFLINE)
    const res = await sendDirect(t?.i ? messagingForInstance(t.i) : null, cli.phone, p.data.text);
    if (!res.ok) {
      console.error(JSON.stringify({ level: "error", msg: "client_message_failed", code: res.code }));
      return res;
    }
    // Já saiu: falha ao gravar não pode virar "não enviada" (ela tentaria de novo e a cliente receberia duas)
    await withTenant(tenantId, (tx) =>
      recordMessage(tx, tenantId, { clientId: p.data.clientId, direction: "out", kind: "manual", body: p.data.text, externalId: res.data.id }),
    ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "client_message_record_failed", ...errCode(e) })));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Conversa com a cliente para a folha; abrir marca as recebidas como lidas (somem do sino). */
export async function loadConversation(clientId: string): Promise<ActionResult<ConversationMessage[]>> {
  const me = await requireTenant();
  const id = clientIdOnly.safeParse(clientId);
  if (!id.success) return fail("VALIDATION");
  try {
    const conversation = await withTenant(me.tenantId, async (tx) => {
      if (!(await mayTalkTo(tx, me, id.data))) return null;
      await markRead(tx, id.data);
      return listConversation(tx, id.data);
    });
    return conversation ? ok(conversation) : fail("NOT_ALLOWED");
  } catch {
    return fail("UNKNOWN");
  }
}

/** Nome e telefone da cliente para abrir a conversa a partir de uma notificação (só clientes deste salão). */
export async function loadChatClient(clientId: string): Promise<ActionResult<{ name: string; phone: string }>> {
  const me = await requireTenant();
  const id = clientIdOnly.safeParse(clientId);
  if (!id.success) return fail("VALIDATION");
  try {
    const [cli] = await withTenant(me.tenantId, async (tx) =>
      (await mayTalkTo(tx, me, id.data))
        ? tx.select({ name: clients.name, phone: clients.phoneE164 }).from(clients).where(eq(clients.id, id.data))
        : [],
    );
    if (!cli) return fail("NOT_ALLOWED");
    return ok({ name: cli.name, phone: cli.phone ? maskPhone(cli.phone) : "" });
  } catch {
    return fail("UNKNOWN");
  }
}

const appointmentMessageInput = z.object({ id: z.string().uuid(), which: z.enum(["booking", "confirm"]) });

/** Folha "Mensagens ao cliente" do cartão: o que já saiu, o que sai sozinho e a prévia de cada mensagem. */
export async function loadAppointmentMessagesAction(
  appointmentId: string,
): Promise<ActionResult<AppointmentMessages>> {
  const { tenantId } = await requireTenant();
  const id = clientIdOnly.safeParse(appointmentId);
  if (!id.success) return fail("VALIDATION");
  try {
    return await loadAppointmentMessages(tenantId, id.data);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "appointment_messages_load_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

/**
 * "Enviar agora" da folha: mensagem de agendamento ou pedido de confirmação (1º aviso), com o texto da Central.
 * Respeita o limite diário de mensagens manuais do estabelecimento (protege o número de bloqueio).
 */
export async function sendAppointmentMessageAction(
  appointmentId: string,
  which: "booking" | "confirm",
): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  const p = appointmentMessageInput.safeParse({ id: appointmentId, which });
  if (!p.success) return fail("VALIDATION");
  try {
    if (await withTenant(tenantId, (tx) => overDailyLimit(tx))) return fail("RATE_LIMITED");
    return p.data.which === "booking"
      ? await sendBookingNow(tenantId, p.data.id)
      : await sendConfirmRequestNow(tenantId, p.data.id);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "appointment_message_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
