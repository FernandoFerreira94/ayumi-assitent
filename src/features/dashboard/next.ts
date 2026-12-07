import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import type { listDay } from "@/features/appointments/core";
import { clientSummary } from "@/features/clients/core";
import { dayRange, todayStr } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import { pickNext } from "./rules";

export type DayRow = Awaited<ReturnType<typeof listDay>>[number];

/**
 * Próxima cliente do dia `date` (a que está em atendimento ou a próxima; em outro dia, a primeira dele),
 * com o resumo da cliente. Usada pela caixa do desktop e pela gaveta do celular.
 * `now` é a hora real: em outro dia a escolha parte do começo do dia, mas o resumo continua contado de agora.
 */
export async function loadNext(tx: Tx, dayRows: DayRow[], date: string, now: Date) {
  const ref = date === todayStr(now) ? now : dayRange(date)[0];
  const picked = pickNext(dayRows, ref);
  if (!picked) return null;
  const r = picked.row;
  const [summary, [extra]] = await Promise.all([
    clientSummary(tx, r.clientId, now),
    tx.select({ notes: clients.notes }).from(clients).where(eq(clients.id, r.clientId)),
  ]);
  return {
    appointmentId: r.id,
    clientId: r.clientId,
    clientName: r.clientName,
    phone: phoneLabel(r.clientPhone),
    serviceId: r.serviceId,
    serviceName: r.serviceName,
    serviceColor: r.serviceColor,
    priceCents: r.priceCents,
    status: r.status,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    current: picked.current,
    after: picked.after ? { name: picked.after.clientName, startsAt: picked.after.startsAt } : null,
    visits: summary.visits,
    spentCents: summary.spentCents,
    noShows: summary.noShows,
    lastVisit: summary.history.find((h) => todayStr(h.startsAt) < date) ?? null,
    clientNotes: extra?.notes ?? null,
    appointmentNotes: r.notes,
  };
}

export type NextInfo = NonNullable<Awaited<ReturnType<typeof loadNext>>>;
