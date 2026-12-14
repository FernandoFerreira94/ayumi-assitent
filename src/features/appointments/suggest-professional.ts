import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";

/** Quantas visitas recentes contam: o hábito de agora, não o de anos atrás. */
const LAST_VISITS = 10;

/** Quem mais atende essa cliente entre as ativas; empate = a do atendimento mais recente; sem histórico = null. */
export async function suggestProfessional(tx: Tx, clientId: string, activeIds: string[]): Promise<string | null> {
  if (!activeIds.length) return null;
  const rows = await tx
    .select({ pro: appointments.professionalId })
    .from(appointments)
    .where(
      and(
        eq(appointments.clientId, clientId),
        ne(appointments.status, "cancelled"),
        inArray(appointments.professionalId, activeIds),
      ),
    )
    .orderBy(desc(appointments.startsAt))
    .limit(LAST_VISITS);
  // O Map guarda a ordem da primeira aparição (mais recente primeiro), então o empate já sai certo
  const visits = new Map<string, number>();
  for (const { pro } of rows) visits.set(pro!, (visits.get(pro!) ?? 0) + 1);
  let best: string | null = null;
  for (const [pro, n] of visits) if (best === null || n > visits.get(best)!) best = pro;
  return best;
}
