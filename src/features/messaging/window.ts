import { and, eq, max } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, messages, tenants } from "@/db/schema";
import { isOfficial } from "./official-account";

/** Janela de atendimento do WhatsApp oficial: só dá para mandar texto livre até 24h depois da última mensagem da cliente. */
export const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Aberta enquanto a última recebida tem menos de 24h; exatamente 24h já fecha. */
export function isWindowOpen(lastInboundAt: Date | null, now: Date): boolean {
  return lastInboundAt !== null && now.getTime() - lastInboundAt.getTime() < WINDOW_MS;
}

/** Quando a cliente (pelo telefone, neste salão) escreveu pela última vez; null se nunca escreveu. */
export async function lastInboundAt(tx: Tx, tenantId: string, phoneE164: string): Promise<Date | null> {
  const [row] = await tx
    .select({ at: max(messages.createdAt) })
    .from(messages)
    .innerJoin(clients, eq(clients.id, messages.clientId))
    .where(
      and(
        eq(messages.tenantId, tenantId),
        eq(clients.tenantId, tenantId),
        eq(clients.phoneE164, phoneE164),
        eq(messages.direction, "in"),
      ),
    );
  return row?.at ?? null;
}

/** A conversa precisa sair pelo app do WhatsApp (salão no oficial com a janela fechada). */
export type Handoff = { phoneDigits: string; everWrote: boolean };

/** null = segue pelo campo normal (QR code, sem telefone ou janela aberta). */
export async function loadHandoff(tx: Tx, tenantId: string, clientId: string, now: Date): Promise<Handoff | null> {
  const [row] = await tx
    .select({ provider: tenants.whatsappProvider, phone: clients.phoneE164 })
    .from(clients)
    .innerJoin(tenants, eq(tenants.id, clients.tenantId))
    .where(and(eq(clients.id, clientId), eq(clients.tenantId, tenantId)));
  // Cliente anonimizada guarda "anon:<id>", que não é telefone
  if (!row || !isOfficial(row.provider) || !row.phone || !/^\+\d+$/.test(row.phone)) return null;
  const last = await lastInboundAt(tx, tenantId, row.phone);
  return isWindowOpen(last, now) ? null : { phoneDigits: row.phone.slice(1), everWrote: last !== null };
}
