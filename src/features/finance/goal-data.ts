import type { Tx } from "@/db/client";
import { listDay, ownerMoneyRows } from "@/features/appointments/core";
import { addDays, dayRange } from "@/lib/dates";
import { getMonthlyGoal } from "./goal";
import { summarize } from "./summary";

/** Janela do ticket de apoio: mês vazio ou com poucos atendimentos usa a média dos últimos 90 dias. */
const TICKET_DAYS = 90;

/** Meta do mês e ticket médio de apoio (0 quando não há concluído nos últimos 90 dias). Sem meta, nem consulta os atendimentos. */
export async function loadGoal(tx: Tx, today: string): Promise<{ goalCents: number | null; fallbackTicketCents: number }> {
  const goalCents = await getMonthlyGoal(tx);
  if (goalCents === null) return { goalCents, fallbackTicketCents: 0 };
  // Sem quem aluga: o ticket e a meta são da dona (D1)
  const rows = ownerMoneyRows(await listDay(tx, [dayRange(addDays(today, -TICKET_DAYS))[0], dayRange(today)[1]]));
  return { goalCents, fallbackTicketCents: summarize(rows).averageCents };
}
