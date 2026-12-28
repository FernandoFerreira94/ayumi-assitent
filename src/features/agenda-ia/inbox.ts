import "server-only";
import { and, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { aiConversations, aiGuestMessages, messages } from "@/db/schema";
import { OWNER_QUIET_HOURS } from "@/features/messaging/ai-policy";
import { AGENT_LIMITS } from "./limits";

/** Folga para o eco da própria resposta, que pode voltar pelo webhook. */
const ECHO_GRACE_MS = 2 * 60_000;

/** Marca a conversa para a IA olhar daqui a alguns segundos; mensagens seguidas empurram o prazo. */
export async function enqueue(
  tx: Tx,
  tenantId: string,
  i: { phone: string; clientId: string | null; media: boolean; now: Date },
): Promise<string> {
  const due = new Date(i.now.getTime() + AGENT_LIMITS.debounceMs);
  const [row] = await tx
    .insert(aiConversations)
    .values({ tenantId, phone: i.phone, clientId: i.clientId, lastInAt: i.now, replyDueAt: due, audios: i.media ? 1 : 0 })
    .onConflictDoUpdate({
      target: [aiConversations.tenantId, aiConversations.phone],
      set: {
        clientId: sql`coalesce(excluded.client_id, ${aiConversations.clientId})`,
        lastInAt: i.now,
        replyDueAt: due,
        audios: i.media ? sql`${aiConversations.audios} + 1` : sql`${aiConversations.audios}`,
      },
    })
    .returning({ id: aiConversations.id });
  return row!.id;
}

/** Guarda a mensagem de quem ainda não é cliente. Falso = webhook repetido. */
export async function keepGuestMessage(
  tx: Tx,
  tenantId: string,
  conversationId: string,
  m: { direction: "in" | "out"; body: string; externalId: string; now: Date },
): Promise<boolean> {
  const rows = await tx
    .insert(aiGuestMessages)
    .values({ tenantId, conversationId, direction: m.direction, body: m.body, externalId: m.externalId, createdAt: m.now })
    .onConflictDoNothing()
    .returning({ id: aiGuestMessages.id });
  return rows.length > 0;
}

/** A dona escrevendo para quem não é cliente: guarda só número e hora. O eco da IA não conta. */
export async function noteOwnerWrote(tx: Tx, tenantId: string, phone: string, now: Date, echo: { externalId: string; text: string }) {
  const [convo] = await tx.select({ id: aiConversations.id }).from(aiConversations).where(eq(aiConversations.phone, phone));
  if (convo) {
    const [ours] = await tx
      .select({ id: aiGuestMessages.id })
      .from(aiGuestMessages)
      .where(
        and(
          eq(aiGuestMessages.conversationId, convo.id),
          eq(aiGuestMessages.direction, "out"),
          or(
            eq(aiGuestMessages.externalId, echo.externalId),
            and(eq(aiGuestMessages.body, echo.text), gt(aiGuestMessages.createdAt, new Date(now.getTime() - ECHO_GRACE_MS))),
          ),
        ),
      )
      .limit(1);
    if (ours) return;
  }
  await tx
    .insert(aiConversations)
    .values({ tenantId, phone, ownerWroteAt: now })
    .onConflictDoUpdate({ target: [aiConversations.tenantId, aiConversations.phone], set: { ownerWroteAt: now } });
}

/** A pessoa (pelo celular ou pelo app) escreveu nas últimas 12 h e não devolveu a conversa: a IA se cala. */
export async function ownerSpoke(
  tx: Tx,
  convo: { ownerWroteAt: Date | null; clientId: string | null; givenBackAt: Date | null },
  now: Date,
): Promise<boolean> {
  const since = new Date(Math.max(now.getTime() - OWNER_QUIET_HOURS * 3_600_000, convo.givenBackAt?.getTime() ?? 0));
  if (convo.ownerWroteAt && convo.ownerWroteAt > since) return true;
  if (!convo.clientId) return false;
  const [row] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.clientId, convo.clientId),
        eq(messages.direction, "out"),
        inArray(messages.kind, ["phone", "manual"]),
        gt(messages.createdAt, since),
        // Eco do que o próprio sistema mandou (gravado como "phone" antes da gravação certa) não é a pessoa
        sql`not exists (select 1 from ${messages} e where e.client_id = ${convo.clientId} and e.direction = 'out'
          and e.kind in ('auto_reply', 'ai', 'reminder') and e.body = "messages"."body"
          and abs(extract(epoch from (e.created_at - "messages"."created_at"))) < 120)`,
      ),
    )
    .limit(1);
  return !!row;
}

/** Conversa com a pessoa (passada pela IA ou porque ela escreveu): a mensagem segue o caminho de sempre, com aviso. */
export async function standingAside(tx: Tx, clientId: string, phone: string, now: Date): Promise<boolean> {
  const [convo] = await tx
    .select({ state: aiConversations.state, ownerWroteAt: aiConversations.ownerWroteAt, givenBackAt: aiConversations.givenBackAt })
    .from(aiConversations)
    .where(eq(aiConversations.phone, phone));
  return convo?.state === "human" || ownerSpoke(tx, { ownerWroteAt: convo?.ownerWroteAt ?? null, givenBackAt: convo?.givenBackAt ?? null, clientId }, now);
}

/**
 * A última coisa que o cliente recebeu foi uma proposta da IA ainda valendo ("Posso confirmar?")? Então a resposta é
 * para ela, mesmo com um lembrete em aberto: o "sim" não pode confirmar presença em outro horário.
 */
export async function answersProposal(tx: Tx, clientId: string, phone: string, now: Date): Promise<boolean> {
  const [convo] = await tx
    .select({ at: aiConversations.proposalAt })
    .from(aiConversations)
    .where(and(eq(aiConversations.phone, phone), sql`${aiConversations.proposal} is not null`));
  if (!convo?.at || now.getTime() - convo.at.getTime() > AGENT_LIMITS.proposalMinutes * 60_000) return false;
  const [last] = await tx
    .select({ kind: messages.kind })
    .from(messages)
    .where(and(eq(messages.clientId, clientId), eq(messages.direction, "out")))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return last?.kind === "ai";
}

/** A pessoa fica com a conversa: a IA para, inclusive uma resposta que já estava pensando. */
export async function takeOver(tx: Tx, tenantId: string, clientId: string, phone: string): Promise<void> {
  const mine = { clientId, state: "human" as const, proposal: sql`null`, proposalAt: null, replyDueAt: null, notifyAt: null };
  await tx
    .insert(aiConversations)
    .values({ tenantId, phone, ...mine })
    .onConflictDoUpdate({ target: [aiConversations.tenantId, aiConversations.phone], set: mine });
}

/** Volta para a IA na hora, mesmo que a pessoa tenha acabado de escrever. */
export async function giveBack(tx: Tx, tenantId: string, clientId: string, phone: string, now: Date): Promise<void> {
  const back = {
    clientId,
    state: "ai" as const,
    givenBackAt: now,
    ownerWroteAt: null,
    misses: 0,
    audios: 0,
    replies: 0,
    fallbackSent: false,
    handoffReason: null,
    notifyAt: null,
  };
  await tx
    .insert(aiConversations)
    .values({ tenantId, phone, ...back })
    .onConflictDoUpdate({ target: [aiConversations.tenantId, aiConversations.phone], set: back });
}
