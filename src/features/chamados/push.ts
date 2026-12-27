// Push de novidade num chamado. Fora das actions porque o worker também usa.
import { withTenant } from "@/db/client";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { pushTargets } from "./admin-write";
import { ticketPush } from "./texts";

/** Avisa nos aparelhos do salão. `awaits`: a equipe espera uma resposta. */
export async function pushTicketNews(
  t: { number: number; tenantId: string; openedBy: string | null },
  awaits: boolean,
): Promise<void> {
  const push = pushFromEnv();
  if (!push) return;
  const only = await pushTargets(t.tenantId, t.openedBy, awaits);
  await withTenant(t.tenantId, (tx) => sendToAll(tx, push, ticketPush(t.number, awaits), only));
}
