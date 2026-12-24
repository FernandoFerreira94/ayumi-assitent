import "server-only";
import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { loadTeamFreeSlots } from "@/features/hours/team-slots";
import { receiverOf } from "@/features/payments/receiver";
import { effectiveFor, whoDoes, type ServiceLite } from "@/features/services/by-professional";
import { loadServiceTeam } from "@/features/services/team-core";
import { addDays, dayRange, todayStr } from "@/lib/dates";

/** Quem faz o serviço pelo link, com o preço e o tempo dele. */
export type ProOffer = { id: string; name: string; priceCents: number; durationMin: number };
type Team = Awaited<ReturnType<typeof loadServiceTeam>>;

/** A equipe do link; null = estabelecimento de uma pessoa só, onde não há o que escolher. */
export async function loadPublicTeam(tx: Tx): Promise<Team | null> {
  const team = await loadServiceTeam(tx);
  return team.pros.filter((p) => p.active).length > 1 ? team : null;
}

/** Ativos que fazem o serviço, na ordem da equipe. Vazio = ninguém faz: o serviço não entra no link. */
export function prosFor(service: ServiceLite, { pros, links }: Team): ProOffer[] {
  return whoDoes(service, links, pros)
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      name: p.name,
      ...effectiveFor(service, links.find((l) => l.serviceId === service.id && l.professionalId === p.id)),
    }));
}

/**
 * O link pode cobrar este serviço pelo Mercado Pago? Serviço próprio de quem aluga e recebe no Pix dele não passa
 * pela conta do estabelecimento (`receiverOf`).
 */
export async function canChargeOnline(tx: Tx, service: { ownerProfessionalId: string | null }, payOnline: boolean): Promise<boolean> {
  if (!payOnline || !service.ownerProfessionalId) return payOnline;
  return (await receiverOf(tx, service.ownerProfessionalId)).payee === "salon";
}

export type AnyDay = { date: string; times: string[]; who: Record<string, string> };

/**
 * "Sem preferência": os horários em que alguém de `pros` está livre e quem fica com cada um (`who`), que é quem tem
 * menos atendimentos no dia; no empate, a ordem da equipe. Cada um conta com o próprio tempo de serviço.
 */
export async function loadAnySlots(
  tx: Tx,
  args: { from: string; days: number; bufferMin: number; now: Date; pros: ProOffer[] },
): Promise<AnyDay[]> {
  const { from, days, bufferMin, now, pros } = args;
  const free = new Map<string, Map<string, Set<string>>>();
  for (const durationMin of new Set(pros.map((p) => p.durationMin))) {
    const professionalIds = pros.filter((p) => p.durationMin === durationMin).map((p) => p.id);
    for (const day of await loadTeamFreeSlots(tx, { from, days, durationMin: durationMin + bufferMin, now, professionalIds })) {
      const times = free.get(day.date) ?? new Map<string, Set<string>>();
      free.set(day.date, times);
      for (const s of day.slots) times.set(s.time, new Set([...(times.get(s.time) ?? []), ...s.free]));
    }
  }
  const load = new Map<string, number>();
  for (const a of await listDay(tx, [dayRange(from)[0], dayRange(addDays(from, days - 1))[1]])) {
    const key = `${todayStr(a.startsAt)}|${a.professionalId}`;
    load.set(key, (load.get(key) ?? 0) + 1);
  }
  return [...free]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, times]) => {
      const booked = (p: ProOffer) => load.get(`${date}|${p.id}`) ?? 0;
      const sorted = [...times].sort(([a], [b]) => a.localeCompare(b));
      return {
        date,
        times: sorted.map(([time]) => time),
        who: Object.fromEntries(
          sorted.map(([time, ids]) => [
            time,
            pros.filter((p) => ids.has(p.id)).reduce((best, p) => (booked(p) < booked(best) ? p : best)).id,
          ]),
        ),
      };
    });
}
