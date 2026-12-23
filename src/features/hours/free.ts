import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { listBlocks } from "@/features/blocks/core";
import { firstProfessionalId } from "@/features/team/professional";
import { addDays, dayRange } from "@/lib/dates";
import { getHours } from "./core";
import { freeSlots, weekdayOf } from "./slots";

/** Expediente e ocupados (atendimentos com o intervalo + bloqueios) da agenda, nos termos de `loadFreeSlots`. */
export async function loadBusy(tx: Tx, args: { from: string; days: number; professionalId?: string; ignoreId?: string }) {
  const { from, days, ignoreId } = args;
  const range: [Date, Date] = [dayRange(from)[0], dayRange(addDays(from, days - 1))[1]];
  const pro = args.professionalId ?? (await firstProfessionalId(tx)) ?? undefined;
  const [appts, blks, week] = await Promise.all([
    listDay(tx, range, pro),
    listBlocks(tx, range, pro),
    getHours(tx, pro),
  ]);
  // o intervalo depois de cada atendimento também ocupa a agenda
  const taken = appts.filter((a) => a.id !== ignoreId).map((a) => ({ startsAt: a.startsAt, endsAt: a.blockedUntil }));
  return { week, busy: [...taken, ...blks] };
}

/**
 * Horários livres de `days` dias a partir de `from` (YYYY-MM-DD) para um atendimento de `durationMin`.
 * Fonte única da regra "o que está livre": usada pela página Vagas e por quem precisa oferecer horário.
 * Vale a agenda de `professionalId` ou, sem ele, a da profissional padrão (quem recebe o horário quando ninguém é escolhida);
 * a equipe toda é `team-slots`. `ignoreId` é o atendimento que está sendo mudado: ele não ocupa o próprio lugar.
 * Ocupado = agendamentos não cancelados (com o intervalo depois deles) + bloqueios + pausa do dia.
 * Só devolve dias com pelo menos um horário; horários antes de `now` não entram.
 */
export async function loadFreeSlots(
  tx: Tx,
  args: { from: string; days: number; durationMin: number; now: Date; professionalId?: string; ignoreId?: string },
): Promise<{ date: string; times: string[] }[]> {
  const { from, days, durationMin, now } = args;
  const { week, busy } = await loadBusy(tx, args);
  return Array.from({ length: days }, (_, i) => addDays(from, i))
    .map((date) => ({
      date,
      times: freeSlots({ date, day: week[weekdayOf(date)], durationMin, busy, notBefore: now }),
    }))
    .filter((d) => d.times.length > 0);
}
