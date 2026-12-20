// Aba Equipe de Pagamentos: formato da tela e as regras de situação (puro: serve ao servidor e às telas).
import type { Payout } from "@/features/team/payout";
import type { Bond } from "@/features/team/terms";
import { addDays } from "@/lib/dates";
import type { Direction, DraftLine } from "./compute";
import { dayLabel, weekdayMon0, type Period } from "./period";
import type { ClosingLine } from "./queries";

export type TeamStatus = "due_today" | "due_soon" | "open" | "closed_due" | "receive";

/** Linha de um fechamento com o período dele (a lista junta linhas de vários fechamentos). */
export type TeamLine = ClosingLine & { closingId: string; period: Period };

export type TeamRow = {
  professionalId: string;
  name: string;
  bond: Bond;
  periodLabel: string;
  period: Period;
  status: TeamStatus;
  totalCents: number;
  direction: Direction;
  /** Só com o período fechado: é o que o Pix e o "Já paguei" usam */
  lineId: string | null;
  /** Período em aberto: a conta calculada agora. Null depois de fechado (aí vale `closed`) */
  draft: DraftLine | null;
  /** O período já terminou, então dá para fechar */
  closable: boolean;
  /** "comissão 40%" do período em aberto; o fechado não guarda a porcentagem */
  rate: string | null;
  closed: TeamLine | null;
};

export type TeamPaymentsView = {
  today: string;
  totalPayCents: number;
  dueThisWeek: number;
  openCount: number;
  rows: TeamRow[];
  paidThisMonth: TeamLine[];
  /** Linhas dos últimos fechamentos, mais novo primeiro ("Histórico") */
  history: TeamLine[];
  payouts: Record<string, Payout>;
};

export const BOND_SHORT: Record<Bond, string> = { employee: "Funcionária", partner: "Parceira", rent: "Aluguel" };

const SOON_DAYS = 7;
const WEEKDAYS = ["seg.", "ter.", "qua.", "qui.", "sex.", "sáb.", "dom."];

/** Situação de um período ainda em aberto. Quem paga o salão (aluguel) é sempre "a receber". */
export function openStatus(direction: Direction, periodEnd: string, today: string): TeamStatus {
  if (direction === "receive") return "receive";
  if (periodEnd <= today) return "due_today";
  return periodEnd <= addDays(today, SOON_DAYS) ? "due_soon" : "open";
}

export type ChipTone = "due" | "open" | "receive";

export function chipOf(row: Pick<TeamRow, "status" | "period">, today: string): { text: string; tone: ChipTone } {
  const { end } = row.period;
  switch (row.status) {
    case "due_today":
      return { text: end === today ? "Vence hoje" : `Venceu ${dayLabel(end, today)}`, tone: "due" };
    case "due_soon":
      return { text: `Vence ${WEEKDAYS[weekdayMon0(end)]}`, tone: "due" };
    case "open":
      return { text: dayLabel(end, today), tone: "open" };
    case "closed_due":
      return { text: "A pagar", tone: "due" };
    case "receive":
      return { text: "A receber", tone: "receive" };
  }
}

export function teamTotals(rows: Pick<TeamRow, "status" | "direction" | "totalCents">[]) {
  const pay = rows.filter((r) => r.direction === "pay");
  return {
    totalPayCents: pay.reduce((s, r) => s + r.totalCents, 0),
    dueThisWeek: pay.filter((r) => r.status !== "open").length,
    openCount: pay.filter((r) => r.status === "open").length,
  };
}
