import { and, asc, eq, gte, inArray, lt, notInArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, professionals } from "@/db/schema";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { AHEAD_DAYS, type RangeFilter } from "./deposit-list";
import { appointmentRows } from "./pendencias";

/** Teto de linhas: 60 dias de agenda cheia ainda cabe com folga. */
export const MAX_ROWS = 600;

/** Atendimentos de hoje até `AHEAD_DAYS` dias à frente, sem cancelados e faltas, por horário. */
export function listAhead(tx: Tx, now: Date) {
  const today = todayStr(now);
  const [from] = dayRange(today);
  const [, to] = dayRange(addDays(today, AHEAD_DAYS));
  return appointmentRows(tx)
    .where(
      and(
        gte(appointments.startsAt, from),
        lt(appointments.startsAt, to),
        notInArray(appointments.status, ["cancelled", "no_show"]),
      ),
    )
    .orderBy(asc(appointments.startsAt))
    .limit(MAX_ROWS);
}

/**
 * Os status que a Gestão conta na agenda (`BOOKED` em management/queries): concluídos, confirmados, pendentes e faltas.
 * A lista é maior que o número "atendimentos" da folha (só concluídos); cada linha mostra o status.
 */
const COUNTED = ["done", "confirmed", "no_show", "pending_confirmation"] as const;

/**
 * Atendimentos de uma profissional no intervalo (fim inclusive), por horário. null se ela não é deste salão:
 * o id vem da URL, então confere o dono além da RLS antes de listar. `truncated`: havia mais que o teto, a lista é
 * só o começo (a tela avisa).
 */
export async function professionalAppointments(tx: Tx, tenantId: string, f: RangeFilter) {
  const [pro] = await tx
    .select({ name: professionals.displayName })
    .from(professionals)
    .where(and(eq(professionals.id, f.professionalId), eq(professionals.tenantId, tenantId)));
  if (!pro) return null;
  const rows = await appointmentRows(tx)
    .where(
      and(
        eq(appointments.professionalId, f.professionalId),
        gte(appointments.startsAt, dayRange(f.from)[0]),
        lt(appointments.startsAt, dayRange(f.to)[1]),
        inArray(appointments.status, [...COUNTED]),
      ),
    )
    .orderBy(asc(appointments.startsAt))
    .limit(MAX_ROWS + 1);
  return { name: pro.name, rows: rows.slice(0, MAX_ROWS), truncated: rows.length > MAX_ROWS };
}
