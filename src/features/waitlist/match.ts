import { inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, services } from "@/db/schema";
import { loadFreeSlots } from "@/features/hours/free";
import { toInstant, todayStr } from "@/lib/dates";
import { listWaitlist } from "./core";
import { fits, type WaitlistOpening } from "./rules";

/**
 * Horários livres dos próximos `horizonDays` dias que servem para alguém da lista.
 * A duração é a do agendar: soma dos serviços + o maior intervalo. Por entrada, só o primeiro horário que serve em
 * cada dia (não adianta oferecer o dia inteiro). Entrada com serviço apagado ou pausado não casa.
 * Linhas por horário e conjunto de serviços; dentro delas, as entradas mais antigas primeiro.
 */
export async function matchWaitlist(tx: Tx, now: Date, horizonDays = 14): Promise<WaitlistOpening[]> {
  const entries = await listWaitlist(tx, now);
  if (entries.length === 0) return [];
  const svcs = await tx
    .select()
    .from(services)
    .where(inArray(services.id, [...new Set(entries.flatMap((e) => e.serviceIds))]));
  const svcOf = new Map(svcs.filter((s) => s.active && s.bookable).map((s) => [s.id, s]));
  const people = await tx
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(inArray(clients.id, [...new Set(entries.map((e) => e.clientId))]));
  const nameOf = new Map(people.map((c) => [c.id, c.name]));

  const from = todayStr(now);
  const freeByLength = new Map<number, { date: string; times: string[] }[]>();
  const rows = new Map<string, WaitlistOpening>();
  for (const e of entries) {
    const list = e.serviceIds.map((id) => svcOf.get(id));
    if (list.some((s) => !s)) continue;
    const found = list as NonNullable<(typeof list)[number]>[];
    const length = found.reduce((n, s) => n + s.durationMin, 0) + Math.max(...found.map((s) => s.bufferMin));
    let free = freeByLength.get(length);
    if (!free) {
      free = await loadFreeSlots(tx, { from, days: horizonDays, durationMin: length, now });
      freeByLength.set(length, free);
    }
    for (const day of free) {
      const time = day.times.find((t) => fits(e, day.date, t));
      if (!time) continue;
      const key = `${day.date}T${time}|${e.serviceIds.join(",")}`;
      let row = rows.get(key);
      if (!row) {
        row = {
          slotStart: toInstant(day.date, time),
          date: day.date,
          time,
          serviceId: e.serviceIds[0],
          serviceIds: e.serviceIds,
          serviceName: found.map((s) => s.name).join(" + "),
          entries: [],
        };
        rows.set(key, row);
      }
      row.entries.push({ id: e.id, clientId: e.clientId, clientName: nameOf.get(e.clientId) ?? "Cliente", createdAt: e.createdAt });
    }
  }
  return [...rows.values()].sort((a, b) => a.slotStart.getTime() - b.slotStart.getTime());
}
