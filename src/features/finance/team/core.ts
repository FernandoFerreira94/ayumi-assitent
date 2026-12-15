// Regra pura da aba Equipe: monta o painel a partir da comissão e das consultas. Dinheiro em centavos.
import type { CommissionRow } from "@/features/team/commission";
import type { Bond } from "@/features/team/terms";
import type { ServiceRevenue, WeekRevenue } from "./queries";

type TopService = { name: string; cents: number; count: number };

export type TeamPro = {
  professionalId: string;
  name: string;
  color: string;
  bond: Bond;
  isOwner: boolean;
  active: boolean;
  services: number;
  receivedCents: number;
  /** null: dona ou comissão desligada */
  shareCents: number | null;
  /** null: comissão desligada */
  salonCents: number | null;
  /** 0 fora do aluguel */
  rentCents: number;
  ticketCents: number | null;
  /** Participação no faturado do mês, 0..100 */
  sharePct: number;
  prevReceivedCents: number;
  weeks: number[];
  topServices: TopService[];
};

export type TeamFinanceView = {
  ym: string;
  label: string;
  commissionEnabled: boolean;
  weekLabels: string[];
  total: {
    receivedCents: number;
    shareCents: number | null;
    salonCents: number | null;
    ticketCents: number | null;
    prevReceivedCents: number;
    prevTicketCents: number | null;
    services: number;
    weeks: number[];
    topServices: TopService[];
  };
  /** Por semana: total da semana ÷ profissionais com faturado nela */
  teamWeekAvg: number[];
  pros: TeamPro[];
};

/** Faixas do mês: 1–7, 8–14, 15–21, 22–28 e o que sobrar (fevereiro de 28 dias não tem a quinta). */
export function weekLabelsOf(ym: string): string[] {
  const [year, month] = ym.split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const labels = ["1–7", "8–14", "15–21", "22–28"];
  if (lastDay > 28) labels.push(`29–${lastDay}`);
  return labels;
}

const ticket = (cents: number, services: number) => (services ? Math.round(cents / services) : null);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const top = (rows: ServiceRevenue[], n: number): TopService[] =>
  rows.slice(0, n).map(({ name, cents, count }) => ({ name, cents, count }));

export function buildTeamView(input: {
  ym: string;
  label: string;
  commissionEnabled: boolean;
  ownerProfessionalId: string | null;
  rows: CommissionRow[];
  prevRows: CommissionRow[];
  meta: Map<string, { color: string | null; active: boolean }>;
  weekly: WeekRevenue[];
  services: { all: ServiceRevenue[]; byPro: Map<string, ServiceRevenue[]> };
}): TeamFinanceView {
  const { rows, prevRows, commissionEnabled } = input;
  const weekLabels = weekLabelsOf(input.ym);
  const totalReceived = sum(rows.map((r) => r.receivedCents));
  const prevById = new Map(prevRows.map((r) => [r.professionalId, r.receivedCents]));

  const split = (r: CommissionRow, isOwner: boolean) => {
    if (!commissionEnabled) return { shareCents: null, salonCents: null, rentCents: 0 };
    if (isOwner) return { shareCents: null, salonCents: r.receivedCents, rentCents: 0 };
    if (r.bond === "rent")
      return { shareCents: r.receivedCents - r.rentCents, salonCents: r.rentCents, rentCents: r.rentCents };
    return { shareCents: r.professionalCents, salonCents: r.salonCents, rentCents: 0 };
  };

  const pros: TeamPro[] = rows
    .map((r) => {
      const isOwner = r.professionalId === input.ownerProfessionalId;
      const meta = input.meta.get(r.professionalId);
      return {
        professionalId: r.professionalId,
        name: r.name,
        color: meta?.color ?? "lav",
        bond: r.bond,
        isOwner,
        active: meta?.active ?? true,
        services: r.services,
        receivedCents: r.receivedCents,
        ...split(r, isOwner),
        ticketCents: ticket(r.receivedCents, r.services),
        sharePct: totalReceived ? Math.round((r.receivedCents * 100) / totalReceived) : 0,
        prevReceivedCents: prevById.get(r.professionalId) ?? 0,
        weeks: weekLabels.map((_, week) =>
          sum(input.weekly.filter((w) => w.professionalId === r.professionalId && w.week === week).map((w) => w.cents)),
        ),
        topServices: top(input.services.byPro.get(r.professionalId) ?? [], 3),
      };
    })
    .sort((a, b) => b.receivedCents - a.receivedCents || a.name.localeCompare(b.name, "pt-BR"));

  const totalServices = sum(rows.map((r) => r.services));
  const prevReceived = sum(prevRows.map((r) => r.receivedCents));
  const weeks = weekLabels.map((_, i) => sum(pros.map((p) => p.weeks[i]!)));

  return {
    ym: input.ym,
    label: input.label,
    commissionEnabled,
    weekLabels,
    total: {
      receivedCents: totalReceived,
      shareCents: commissionEnabled ? sum(pros.map((p) => p.shareCents ?? 0)) : null,
      salonCents: commissionEnabled ? sum(pros.map((p) => p.salonCents ?? 0)) : null,
      ticketCents: ticket(totalReceived, totalServices),
      prevReceivedCents: prevReceived,
      prevTicketCents: ticket(prevReceived, sum(prevRows.map((r) => r.services))),
      services: totalServices,
      weeks,
      topServices: top(input.services.all, 4),
    },
    teamWeekAvg: weeks.map((cents, i) => {
      const working = pros.filter((p) => p.weeks[i]! > 0).length;
      return working ? Math.round(cents / working) : 0;
    }),
    pros,
  };
}
