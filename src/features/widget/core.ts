import { type AtalhoRow, firstName, OPEN, spokenTime } from "@/features/atalhos/core";
import { addDays, dayRange, todayStr } from "@/lib/dates";

/**
 * Agenda do widget Android (só leitura). O payload leva o mínimo: primeiro nome, serviço e horários.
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
export type WidgetDay = { de: number; ate: number; itens: WidgetItem[] };
export type WidgetPayload = { v: 1; visto: string; vistoEm: number; dias: [WidgetDay, WidgetDay] };

function dayOf(rows: AtalhoRow[], date: string): WidgetDay {
  const [from, to] = dayRange(date);
  return {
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
export function buildWidgetPayload(rows: AtalhoRow[], now: Date): WidgetPayload {
  const today = todayStr(now);
  return {
    v: 1,
    visto: spokenTime(now),
    vistoEm: now.getTime(),
    dias: [dayOf(rows, today), dayOf(rows, addDays(today, 1))],
  };
}
