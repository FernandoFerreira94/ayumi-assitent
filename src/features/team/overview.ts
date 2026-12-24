// Regras puras do resumo da Equipe: o "agora" de cada linha, a posição no mês, o gráfico e o valor exibido.
import { shiftMonth } from "@/features/finance/period";
import type { Day } from "@/features/hours/slots";
import { hoursSummary } from "@/features/settings/sections";
import { formatTime } from "@/lib/dates";
import type { CommissionRow } from "./commission";
import type { Role } from "./permissions";

export type NowStatus =
  | { kind: "busy"; client: string; until: string }
  | { kind: "free"; today: number; freeAt: string | null }
  | { kind: "off" }
  | { kind: "invite" }
  | { kind: "inactive" };

export type ProOverview = {
  professionalId: string;
  now: NowStatus;
  done: number;
  donePrev: number;
  occupancyPct: number | null;
  position: number | null;
  /** Concluídos nos últimos 6 meses, do mais antigo ao atual */
  months: number[];
};

/** "15h" / "15h30", no fuso do salão. */
const hourLabel = (d: Date) => formatTime(d).replace(":00", "h").replace(":", "h");

export function nowStatus({
  active,
  hasAccess,
  working,
  today,
  now,
}: {
  active: boolean;
  hasAccess: boolean;
  /** Há expediente hoje (e não está todo bloqueado) */
  working: boolean;
  today: { startsAt: Date; endsAt: Date; client: string }[];
  now: Date;
}): NowStatus {
  if (!active) return { kind: "inactive" };
  const current = today.find((a) => a.startsAt <= now && now < a.endsAt);
  if (current) return { kind: "busy", client: current.client, until: hourLabel(current.endsAt) };
  if (!hasAccess) return { kind: "invite" };
  if (!working && today.length === 0) return { kind: "off" };
  const last = today.reduce((max, a) => (a.endsAt > max ? a.endsAt : max), now);
  return { kind: "free", today: today.length, freeAt: last > now ? hourLabel(last) : null };
}

/** `short`: a linha da lista, que não pode quebrar no celular; o perfil mostra o texto completo. */
export function nowLabel(s: NowStatus, short = false): string {
  switch (s.kind) {
    case "busy":
      return short ? `Atendendo até ${s.until}` : `Atendendo · ${s.client} até ${s.until}`;
    case "free":
      if (s.freeAt) return `${s.today} hoje · livre ${short ? "" : "às "}${s.freeAt}`;
      return s.today === 0 ? "Sem horários hoje" : `${s.today} hoje`;
    case "off":
      return "Folga hoje";
    case "invite":
      return short ? "Sem acesso ao app" : "Ainda sem acesso ao app";
    case "inactive":
      return "Desativado";
  }
}

/** Colocação no mês por concluídos, entre os ativos (empate divide: 1, 1, 3). Sozinho não há colocação. */
export function positions(rows: { id: string; done: number; active: boolean }[]): Map<string, number> {
  const actives = rows.filter((r) => r.active);
  if (actives.length < 2) return new Map();
  return new Map(
    actives.filter((r) => r.done > 0).map((r) => [r.id, 1 + actives.filter((o) => o.done > r.done).length]),
  );
}

export function teamAverage(series: number[][]): number[] {
  return (series[0] ?? []).map((_, i) => Math.round(series.reduce((sum, s) => sum + (s[i] ?? 0), 0) / series.length));
}

/** Variação em % sobre o mês anterior; sem base de comparação, null. */
export const delta = (cur: number, prev: number): number | null =>
  prev === 0 ? null : Math.round(((cur - prev) * 100) / prev);

/** Os `n` meses ("YYYY-MM") que terminam em `ym`, do mais antigo ao atual. */
export const monthsEndingAt = (ym: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => shiftMonth(ym, i - n + 1));

const SHORT_MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const shortMonth = (ym: string) => SHORT_MONTHS[Number(ym.slice(5, 7)) - 1]!;

export type RowMoney = { kind: "pay" | "receive" | "received"; cents: number };

/**
 * O valor do mês de uma pessoa: o acerto (a pagar / a receber) com a comissão ligada; a dona, sem saldo ou sem
 * comissão, o recebido. Sem dados do mês (gerente), nada.
 */
export function rowMoney(
  t: {
    role: Role | null;
    month: (Pick<CommissionRow, "balanceCents" | "direction"> & { receivedCents: number | null }) | null;
  },
  commissionEnabled: boolean,
): RowMoney | null {
  const m = t.month;
  if (!m) return null;
  if (!commissionEnabled || t.role === "owner" || m.balanceCents === 0) {
    // Aluguel: o faturamento é dela, o valor nem sai do servidor (null) e a linha não mostra dinheiro.
    return m.receivedCents == null ? null : { kind: "received", cents: m.receivedCents };
  }
  return { kind: m.direction === "pay_professional" ? "pay" : "receive", cents: Math.abs(m.balanceCents) };
}

/** Barras da ficha: só quando há movimento em 2 meses ou mais. */
export const hasTrend = (months: number[]) => months.filter((n) => n > 0).length >= 2;

/** Cartão do mês: some quando não houve atendimento nem há valor a mostrar ou acertar. */
export const showMonth = (done: number, money: RowMoney | null) => done > 0 || (money != null && money.cents !== 0);

/** Colocação e média do mês, só quando há com quem comparar. */
export function teamLine({
  position,
  average,
  activeCount,
}: {
  position: number | null;
  average: number;
  activeCount: number;
}): string | null {
  if (activeCount < 2 || (!position && average === 0)) return null;
  const count = `${average} ${average === 1 ? "atendimento" : "atendimentos"}`;
  return position ? `${position}º da equipe · média de ${count}` : `Média da equipe: ${count}`;
}

/** Expediente na ficha: os dias e, quando é igual em todos, a faixa de horário. */
export function hoursLine(week: Day[]): string {
  const days = hoursSummary(week);
  const open = week.filter((d) => d != null);
  const first = open[0];
  if (!first || !open.every((d) => d.opens === first.opens && d.closes === first.closes)) return days;
  return `${days} · ${first.opens} às ${first.closes}`;
}
