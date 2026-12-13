import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { messages, teamInvites, tenants } from "@/db/schema";
import { advances, deliveryFromEvolution, type Delivery } from "./delivery-state";

export type DeliveryUpdate = { instance: string; externalId: string; delivery: Delivery };

type UpdateBody = {
  event?: unknown;
  instance?: unknown;
  data?: unknown;
};
type UpdateData = { keyId?: unknown; key?: { id?: unknown; fromMe?: unknown }; fromMe?: unknown; status?: unknown };

/**
 * Evento messages.update da Evolution (2.3.x manda `data` com keyId, fromMe e status). Só as mensagens que nós
 * enviamos (fromMe). null = não é esse evento (segue para as mensagens novas).
 */
export function parseDeliveryUpdate(body: unknown): DeliveryUpdate[] | null {
  const b = body as UpdateBody | null;
  if (!b || (b.event !== "messages.update" && b.event !== "MESSAGES_UPDATE")) return null;
  if (typeof b.instance !== "string") return [];
  const list = (Array.isArray(b.data) ? b.data : [b.data]) as (UpdateData | null | undefined)[];
  const out: DeliveryUpdate[] = [];
  for (const d of list) {
    if (!d) continue;
    const fromMe = d.fromMe ?? d.key?.fromMe;
    const id = d.keyId ?? d.key?.id;
    const delivery = deliveryFromEvolution(d.status);
    if (fromMe !== true || typeof id !== "string" || !id || !delivery) continue;
    out.push({ instance: b.instance, externalId: id, delivery });
  }
  return out;
}

/**
 * Grava a situação nova se ela avança (avisos repetidos ou fora de ordem não voltam atrás). Devolve se a mensagem
 * existe aqui: o aviso pode chegar antes de gravarmos o envio, aí o chamador tenta de novo.
 */
export async function applyDelivery(u: DeliveryUpdate, now = new Date()): Promise<"saved" | "kept" | "unknown"> {
  const [t] = await getDb().select({ id: tenants.id }).from(tenants).where(eq(tenants.whatsappInstance, u.instance));
  if (!t) return "unknown";
  return withTenant(t.id, async (tx) => {
    const [m] = await tx
      .select({ id: messages.id, delivery: messages.delivery })
      .from(messages)
      .where(and(eq(messages.externalId, u.externalId), eq(messages.direction, "out")))
      .for("update");
    if (!m) return applyInviteDelivery(tx, u, now);
    if (!advances((m.delivery as Delivery | null) ?? null, u.delivery)) return "kept";
    await tx.update(messages).set({ delivery: u.delivery, deliveryAt: now }).where(eq(messages.id, m.id));
    return "saved";
  });
}

/** O convite da equipe sai pelo mesmo WhatsApp, fora de `messages` (não é conversa de cliente). */
async function applyInviteDelivery(tx: Tx, u: DeliveryUpdate, now: Date): Promise<"saved" | "kept" | "unknown"> {
  const [i] = await tx
    .select({ id: teamInvites.id, delivery: teamInvites.delivery })
    .from(teamInvites)
    .where(eq(teamInvites.externalId, u.externalId))
    .for("update");
  if (!i) return "unknown";
  if (!advances(i.delivery, u.delivery)) return "kept";
  await tx.update(teamInvites).set({ delivery: u.delivery, deliveryAt: now }).where(eq(teamInvites.id, i.id));
  return "saved";
}

/** Espera antes da 2ª tentativa: o WhatsApp confirma em milissegundos, às vezes antes de o envio ser gravado. */
export const RETRY_UNKNOWN_MS = 1500;

/** Aplica os avisos do webhook; mensagem ainda não gravada ganha uma 2ª tentativa depois de um instante. */
export async function applyDeliveries(
  updates: DeliveryUpdate[],
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms)),
): Promise<number> {
  let saved = 0;
  for (const u of updates) {
    let r = await applyDelivery(u);
    // Só o 1º aviso (WhatsApp recebeu) corre com a gravação do envio; entregue/lida chegam bem depois. Mensagem que
    // não é nossa (conversa da dona no celular) também cai aqui: uma espera curta, sem custo para o cliente
    if (r === "unknown" && (u.delivery === "sent" || u.delivery === "pending")) {
      await wait(RETRY_UNKNOWN_MS);
      r = await applyDelivery(u);
    }
    if (r === "saved") saved++;
  }
  return saved;
}

/** Envios de um horário com a situação de cada um (a tela escolhe qual é o agendamento, a confirmação e o link). */
export async function outgoingOf(tx: Tx, appointmentId: string) {
  return tx
    .select({
      createdAt: messages.createdAt,
      delivery: messages.delivery,
      isPayLink: sql<boolean>`${messages.body} like '%/p/%'`,
    })
    .from(messages)
    .where(and(eq(messages.appointmentId, appointmentId), eq(messages.direction, "out")))
    .orderBy(messages.createdAt);
}

export type Outgoing = Awaited<ReturnType<typeof outgoingOf>>[number];

/** A mensagem que saiu no momento marcado (agendamento/1º aviso gravam a hora do envio; a conversa, logo depois). */
export function sentAt(list: Outgoing[], at: Date | null): Outgoing | null {
  if (!at) return null;
  return list.find((m) => m.createdAt.getTime() >= at.getTime() - 5_000) ?? null;
}

/** O último link de pagamento enviado (Reenviar troca o link: vale o mais novo). */
export const lastPayLink = (list: Outgoing[]): Outgoing | null => list.filter((m) => m.isPayLink).at(-1) ?? null;
