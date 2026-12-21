import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { rescheduleOffers } from "@/db/schema";

/**
 * O horário mudou (arraste, Editar, Remarcar): as opções abertas eram para o horário antigo e deixam de valer.
 * Chamado onde o estado do horário é zerado; uma resposta "1" que chegar depois não move de novo.
 */
export async function replaceOpenOffers(tx: Tx, appointmentId: string): Promise<void> {
  await tx
    .update(rescheduleOffers)
    .set({ status: "replaced" })
    .where(and(eq(rescheduleOffers.appointmentId, appointmentId), eq(rescheduleOffers.status, "open")));
}
