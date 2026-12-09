import { and, eq, max } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, messages } from "@/db/schema";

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
