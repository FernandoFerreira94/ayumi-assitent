import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, messages } from "@/db/schema";
import type { Intent } from "./replies";
import { isCourtesy } from "./replies";
import { clientScope } from "@/features/clients/scope";

export type MessageKind = "manual" | "reminder" | "auto_reply" | "phone" | "client" | "waitlist" | "promo" | "ai";

export type NewMessage = {
  clientId: string;
  appointmentId?: string | null;
  direction: "out" | "in";
  kind: MessageKind;
  body: string;
  intent?: Intent | null;
  externalId?: string | null;
  createdAt?: Date;
};

/**
 * Grava uma mensagem; devolve null quando o id do WhatsApp já existe (webhook repetido ou eco do envio).
 * Exceção: o sistema envia antes de gravar, então o eco fromMe pode chegar antes e ficar como 'phone'.
 * A mensagem do sistema assume essa linha (tipo, agendamento, intenção) e mantém o tique já recebido;
 * assim o /admin conta o que o sistema enviou e não o que a dona digitou.
 */
export async function recordMessage(tx: Tx, tenantId: string, m: NewMessage): Promise<string | null> {
  const fromSystem = m.direction === "out" && m.kind !== "phone";
  const insert = tx
    .insert(messages)
    .values({
      tenantId,
      ...m,
      intent: m.intent ?? null,
      externalId: m.externalId ?? null,
      // Enviada por nós: começa "enviando" até o WhatsApp confirmar (webhook messages.update, ver delivery.ts)
      delivery: fromSystem && m.externalId ? "pending" : null,
    });
  const target = [messages.tenantId, messages.externalId];
  const rows = await (
    fromSystem
      ? insert.onConflictDoUpdate({
          target,
          set: {
            kind: sql`excluded.kind`,
            appointmentId: sql`excluded.appointment_id`,
            intent: sql`excluded.intent`,
            delivery: sql`coalesce(${messages.delivery}, excluded.delivery)`,
          },
          setWhere: sql`${messages.kind} = 'phone'`,
        })
      : insert.onConflictDoNothing({ target })
  ).returning({ id: messages.id });
  return rows[0]?.id ?? null;
}

export type ConversationMessage = {
  id: string;
  direction: "out" | "in";
  kind: MessageKind;
  body: string;
  intent: Intent | null;
  createdAt: string;
  /** Áudio do cliente que dá para baixar do WhatsApp do salão (ver audio.ts). */
  audio?: true;
};

/** Como o áudio recebido fica guardado: só o rótulo, o som continua no WhatsApp. */
export const AUDIO_BODY = "[áudio]";

/** Pela API oficial o código do arquivo não é guardado: lá o áudio não tem como ser baixado depois. */
export const playableAudio = sql<boolean>`(${messages.direction} = 'in' and ${messages.body} = ${AUDIO_BODY}
  and ${messages.externalId} is not null
  and exists (select 1 from tenants t where t.id = ${messages.tenantId} and t.whatsapp_provider = 'evolution'))`;

/** As últimas mensagens com a cliente, da mais antiga para a mais nova (como a tela mostra). */
export async function listConversation(tx: Tx, clientId: string, limit = 80): Promise<ConversationMessage[]> {
  const rows = await tx
    .select({
      id: messages.id,
      direction: messages.direction,
      kind: messages.kind,
      body: messages.body,
      intent: messages.intent,
      createdAt: messages.createdAt,
      audio: playableAudio,
    })
    .from(messages)
    .where(eq(messages.clientId, clientId))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.reverse().map(({ audio, ...r }) => ({
    ...r,
    ...(audio ? { audio: true as const } : {}),
    direction: r.direction as "out" | "in",
    kind: r.kind as MessageKind,
    intent: (r.intent as Intent | null) ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** A dona abriu a conversa: as recebidas deixam de ser aviso no sino. */
export const markRead = (tx: Tx, clientId: string) =>
  tx
    .update(messages)
    .set({ readAt: sql`now()` })
    .where(and(eq(messages.clientId, clientId), eq(messages.direction, "in"), isNull(messages.readAt)));

/** Marcar tudo como lido no sino: todas as recebidas ainda não lidas somem dos avisos. */
export const markAllRead = (tx: Tx) =>
  tx
    .update(messages)
    .set({ readAt: sql`now()` })
    .where(and(eq(messages.direction, "in"), isNull(messages.readAt)));

export type Unread = {
  clientId: string;
  clientName: string;
  count: number;
  lastBody: string;
  lastIntent: Intent | null;
  /** Escreveu algo além de cortesia depois da mensagem que deu a intenção. */
  followUp: boolean;
  /** Quando chegou a última. */
  lastAt?: Date;
};

/** Clientes com mensagem nova não lida, com a última recebida (para o sino). `scopeId`: só as clientes da profissional. */
export async function listUnread(tx: Tx, scopeId?: string): Promise<Unread[]> {
  const rows = await tx
    .select({
      clientId: messages.clientId,
      clientName: clients.name,
      body: messages.body,
      intent: messages.intent,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(clients, eq(clients.id, messages.clientId))
    .where(and(eq(messages.direction, "in"), isNull(messages.readAt), clientScope(scopeId)))
    .orderBy(asc(messages.createdAt));
  const by = new Map<string, Unread>();
  for (const r of rows) {
    const u = by.get(r.clientId) ?? {
      clientId: r.clientId,
      clientName: r.clientName,
      count: 0,
      lastBody: "",
      lastIntent: null,
      followUp: false,
    };
    u.count++;
    u.lastBody = r.body;
    u.lastAt = r.createdAt;
    if (r.intent) {
      u.lastIntent = r.intent as Intent;
      u.followUp = false;
    } else if (u.lastIntent && !isCourtesy(r.body)) u.followUp = true;
    by.set(r.clientId, u);
  }
  return [...by.values()];
}
