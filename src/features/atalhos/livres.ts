import "server-only";
import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import type { Span } from "@/features/appointments/timeline";
import { listBlocks } from "@/features/blocks/core";
import { getHours } from "@/features/hours/core";
import { type Day, weekdayOf } from "@/features/hours/slots";
import { listProfessionals } from "@/features/team/core";
import { dayRange } from "@/lib/dates";
import { livresDoDia } from "./core";

/** Expediente e espaços livres do dia. "varios": sem profissional escolhido, somar as agendas não diz quem está livre. */
export async function loadLivres(
  tx: Tx,
  date: string,
  professionalId: string | undefined,
  now: Date,
): Promise<{ day: Day; livres: Span[] } | "varios"> {
  let prof = professionalId;
  if (!prof) {
    const active = (await listProfessionals(tx)).filter((p) => p.active);
    if (active.length > 1) return "varios";
    prof = active[0]?.id;
  }
  const range = dayRange(date);
  const day = (await getHours(tx, prof))[weekdayOf(date)] ?? null;
  const appts = (await listDay(tx, range, prof)).filter((r) => r.status !== "no_show");
  const busy = [
    ...appts.map((r) => ({ startsAt: r.startsAt, endsAt: r.blockedUntil })),
    ...(await listBlocks(tx, range, prof)),
  ];
  return { day, livres: livresDoDia(date, day, busy, now) };
}
