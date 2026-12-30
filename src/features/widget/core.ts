import { type AtalhoRow, firstName, OPEN, spokenTime } from "@/features/atalhos/core";
import { hhmm, type Span } from "@/features/appointments/timeline";
import type { Day } from "@/features/hours/slots";
import { addDays, dayRange, todayStr, toInstant } from "@/lib/dates";

/**
 * Agenda do widget no Android e no iPhone (só leitura). O payload leva o mínimo: primeiro nome, serviço e horários.
 * Nunca sobrenome, telefone, valor, observação nem id.
 */
export type WidgetItem = {
  /** início e fim em ms */
  i: number;
  f: number;
  hora: string;
  fim: string;
  cliente: string;
  servico: string;
  /** false = já atendido (fechado) */
  aberto: boolean;
};
export type WidgetDay = {
  de: number;
  ate: number;
  itens: WidgetItem[];
  /** Expediente e livres do dia inteiro (o aparelho corta o que já passou). Falta sem expediente ou com vários profissionais. */
  turno?: { i: number; f: number; livres: { i: number; f: number }[] };
};
export type WidgetTurno = { day: Day; livres: Span[] } | "varios";
export type WidgetPayload = { v: 1; visto: string; vistoEm: number; dias: [WidgetDay, WidgetDay] };

function turnoOf(date: string, turno: WidgetTurno | undefined): Pick<WidgetDay, "turno"> {
  if (!turno || turno === "varios" || !turno.day) return {};
  const { opens, closes } = turno.day;
  const livres = turno.livres.map((g) => ({
    i: toInstant(date, hhmm(g.start)).getTime(),
    f: toInstant(date, hhmm(g.end)).getTime(),
  }));
  return { turno: { i: toInstant(date, opens).getTime(), f: toInstant(date, closes).getTime(), livres } };
}

function dayOf(rows: AtalhoRow[], date: string, turno?: WidgetTurno): WidgetDay {
  const [from, to] = dayRange(date);
  return {
    ...turnoOf(date, turno),
    de: from.getTime(),
    ate: to.getTime(),
    itens: rows
      .filter((r) => r.status !== "no_show" && r.startsAt >= from && r.startsAt < to)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((r) => ({
        i: r.startsAt.getTime(),
        f: r.endsAt.getTime(),
        hora: spokenTime(r.startsAt),
        fim: spokenTime(r.endsAt),
        cliente: firstName(r.clientName),
        servico: r.serviceName,
        aberto: OPEN.includes(r.status),
      })),
  };
}

/** `rows`: atendimentos de hoje e amanhã (sem cancelados). */
export function buildWidgetPayload(rows: AtalhoRow[], now: Date, turnos: WidgetTurno[] = []): WidgetPayload {
  const today = todayStr(now);
  return {
    v: 1,
    visto: spokenTime(now),
    vistoEm: now.getTime(),
    dias: [dayOf(rows, today, turnos[0]), dayOf(rows, addDays(today, 1), turnos[1])],
  };
}
