"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { clients } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { loadWaTenant, messagingForTenant } from "./provider";
import { overDailyLimit } from "./quota";
import { isJpeg, MAX_MESSAGE, MAX_PHOTO_BYTES, photoBody, sendDirect, sendDirectImage } from "./send";
import { listConversation, markRead, recordMessage, type ConversationMessage } from "./store";
import { loadHandoff, type Handoff } from "./window";
import { errCode } from "@/lib/log";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import type { Tx } from "@/db/client";
import { agentRuns } from "@/features/agenda-ia/access";
import { standingAside, takeOver } from "@/features/agenda-ia/inbox";
import type { Actor } from "@/features/team/permissions";

/** A conversa é de uma cliente que o login vê (profissional: só as dela). */
const mayTalkTo = async (tx: Tx, me: Actor, clientId: string) => inClientScope(tx, clientId, await scopeFor(tx, me));
import { loadAppointmentMessages, sendConfirmRequestNow, type AppointmentMessages } from "./appointment-messages";
import { requestDepositNow } from "@/features/payments/request-deposit";
import { sendBookingNow } from "./booking-send";

const input = z.object({ clientId: z.string().uuid(), text: z.string().trim().min(1).max(MAX_MESSAGE) });
const clientIdOnly = z.string().uuid();

/**
 * Mensagem da dona para uma cliente, pelo WhatsApp do salão. O número vem do banco (da cliente
 * deste salão), nunca do navegador: assim não dá para usar a ação para escrever a qualquer número.
 */
export async function sendClientMessage(clientId: string, text: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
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
    const agentOn = await agentRuns(tenantId);
    const wa = await loadWaTenant(getDb(), tenantId);
    // Só pelo WhatsApp do próprio estúdio (sem WhatsApp conectado, sendDirect devolve WHATSAPP_OFFLINE)
    const res = await sendDirect(wa ? await messagingForTenant(wa) : null, cli.phone, p.data.text);
    if (!res.ok) {
      console.error(JSON.stringify({ level: "error", msg: "client_message_failed", code: res.code }));
      return res;
    }
    // Já saiu: falha ao gravar não pode virar "não enviada" (ela tentaria de novo e a cliente receberia duas)
    await withTenant(tenantId, async (tx) => {
      await recordMessage(tx, tenantId, { clientId: p.data.clientId, direction: "out", kind: "manual", body: p.data.text, externalId: res.data.id });
      // Escreveu pelo app: a conversa passa a ser da pessoa até ela devolver para a IA
      if (agentOn) await takeOver(tx, tenantId, p.data.clientId, cli.phone!);
    }).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "client_message_record_failed", ...errCode(e) })));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Foto da dona para uma cliente (mesmas regras do texto: número do banco, limite diário, só o WhatsApp do salão).
 * O arquivo não é guardado: o histórico registra "📷 Foto" com a legenda.
 */
export async function sendClientPhoto(clientId: string, form: FormData): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const file = form.get("photo");
  const caption = String(form.get("caption") ?? "").trim();
  const id = clientIdOnly.safeParse(clientId);
  if (!id.success || !(file instanceof File) || caption.length > MAX_MESSAGE) return fail("VALIDATION");
  if (file.size === 0 || file.size > MAX_PHOTO_BYTES) return fail("VALIDATION", "photo");
  const jpeg = new Uint8Array(await file.arrayBuffer());
  if (!isJpeg(jpeg)) return fail("VALIDATION", "photo");
  try {
    const { cli, limited, other } = await withTenant(tenantId, async (tx) => {
      if (!(await mayTalkTo(tx, writable, id.data))) return { cli: undefined, limited: false, other: true };
      const [c] = await tx.select({ phone: clients.phoneE164 }).from(clients).where(eq(clients.id, id.data));
      return { cli: c, limited: c ? await overDailyLimit(tx) : false };
    });
    if (other) return fail("FORBIDDEN");
    if (!cli) return fail("NOT_ALLOWED");
    if (!cli.phone) return fail("NO_PHONE");
    if (limited) return fail("RATE_LIMITED");
    const agentOn = await agentRuns(tenantId);
    const wa = await loadWaTenant(getDb(), tenantId);
    const res = await sendDirectImage(wa ? await messagingForTenant(wa) : null, cli.phone, jpeg, caption);
    if (!res.ok) {
      console.error(JSON.stringify({ level: "error", msg: "client_photo_failed", code: res.code }));
      return res;
    }
    await withTenant(tenantId, async (tx) => {
      await recordMessage(tx, tenantId, { clientId: id.data, direction: "out", kind: "manual", body: photoBody(caption), externalId: res.data.id });
      if (agentOn) await takeOver(tx, tenantId, id.data, cli.phone!);
    }).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "client_photo_record_failed", ...errCode(e) })));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Quem responde a esta conversa agora; null = cliente sem telefone. */
async function whoAttends(tx: Tx, clientId: string): Promise<"ai" | "human" | null> {
  const [c] = await tx.select({ phone: clients.phoneE164 }).from(clients).where(eq(clients.id, clientId));
  if (!c?.phone) return null;
  return (await standingAside(tx, clientId, c.phone, new Date())) ? "human" : "ai";
}

/** Conversa com a cliente para a folha; abrir marca as recebidas como lidas (somem do sino). */
export async function loadConversation(
  clientId: string,
): Promise<ActionResult<{ messages: ConversationMessage[]; handoff: Handoff | null; attending: "ai" | "human" | null }>> {
  const me = await requireTenant();
  const id = clientIdOnly.safeParse(clientId);
  if (!id.success) return fail("VALIDATION");
  try {
    const agentOn = await agentRuns(me.tenantId);
    const conversation = await withTenant(me.tenantId, async (tx) => {
      if (!(await mayTalkTo(tx, me, id.data))) return null;
      await markRead(tx, id.data);
      return {
        messages: await listConversation(tx, id.data),
        handoff: await loadHandoff(tx, me.tenantId, id.data, new Date()),
        attending: agentOn ? await whoAttends(tx, id.data) : null,
      };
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

const appointmentMessageInput = z
  .object({
    id: z.string().uuid(),
    which: z.enum(["booking", "confirm", "deposit"]),
    depositCents: z.number().int().positive().optional(),
  })
  .refine((v) => v.which !== "deposit" || v.depositCents !== undefined);

/** Folha "Mensagens ao cliente" do cartão: o que já saiu, o que sai sozinho e a prévia de cada mensagem. */
export async function loadAppointmentMessagesAction(
  appointmentId: string,
): Promise<ActionResult<AppointmentMessages>> {
  const me = await requireTenant();
  const { tenantId } = me;
  const id = clientIdOnly.safeParse(appointmentId);
  if (!id.success) return fail("VALIDATION");
  try {
    if (!(await mayActOnAppointment(me, id.data))) return fail("FORBIDDEN");
    return await loadAppointmentMessages(tenantId, id.data);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "appointment_messages_load_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

/**
 * "Enviar agora" da folha: agendamento, pedido de confirmação ou "Pedir sinal" (grava o valor e manda a cobrança).
 * Respeita o limite diário de mensagens manuais do estabelecimento (protege o número de bloqueio).
 */
export async function sendAppointmentMessageAction(
  appointmentId: string,
  which: "booking" | "confirm" | "deposit",
  depositCents?: number,
): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = appointmentMessageInput.safeParse({ id: appointmentId, which, depositCents });
  if (!p.success) return fail("VALIDATION");
  try {
    if (!(await mayActOnAppointment(writable, p.data.id))) return fail("FORBIDDEN");
    if (await withTenant(tenantId, (tx) => overDailyLimit(tx))) return fail("RATE_LIMITED");
    if (p.data.which === "deposit") return await requestDepositNow(tenantId, p.data.id, p.data.depositCents!);
    return p.data.which === "booking"
      ? await sendBookingNow(tenantId, p.data.id)
      : await sendConfirmRequestNow(tenantId, p.data.id);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "appointment_message_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
