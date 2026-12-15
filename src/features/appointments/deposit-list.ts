import { addDays, isDateStr, todayStr } from "@/lib/dates";
import type { PaymentView } from "./payment";

/**
 * Lista de agendamentos com o sinal (tela /agendamentos). Regras puras, sem banco: em que grupo cada atendimento
 * cai, o resumo do topo e os filtros. O estado do pagamento vem de `paymentView` (mesma regra do selo do card).
 */

/** sinal pago (falta o resto) · sinal pedido (aguardando a cliente) · sem sinal (nada pago) · pago (tudo) */
export type DepositGroup = "deposit" | "requested" | "none" | "paid";
export const DEPOSIT_GROUPS: readonly DepositGroup[] = ["deposit", "requested", "none", "paid"];
export const GROUP_LABEL: Record<DepositGroup, string> = {
  deposit: "Sinal pago",
  requested: "Sinal pedido",
  none: "Sem sinal",
  paid: "Pago",
};

export type Period = "hoje" | "semana" | "proximos";
export const PERIODS: readonly Period[] = ["hoje", "semana", "proximos"];
export const PERIOD_LABEL: Record<Period, string> = { hoje: "Hoje", semana: "7 dias", proximos: "Próximos" };
/** "Próximos" = hoje até este tanto de dias à frente (a consulta traz só isso). */
export const AHEAD_DAYS = 60;

export const isPeriod = (v: unknown): v is Period => typeof v === "string" && (PERIODS as readonly string[]).includes(v);
export const isGroup = (v: unknown): v is DepositGroup =>
  typeof v === "string" && (DEPOSIT_GROUPS as readonly string[]).includes(v);

/** Atendimentos de uma profissional num intervalo (fim inclusive): o "Ver atendimentos" da Gestão. */
export type RangeFilter = { professionalId: string; from: string; to: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Mesmo teto do `?p=` da Gestão: um ano. */
const MAX_RANGE_DAYS = 366;

/**
 * Lê `?profissional=&de=&ate=`. Qualquer parte inválida devolve null (a lista normal). Não prova que a profissional
 * é do salão: a página confere no banco, dentro do estúdio.
 */
export function rangeFilter(sp: Record<string, string | string[] | undefined>): RangeFilter | null {
  const { profissional: id, de: from, ate: to } = sp;
  if (typeof id !== "string" || typeof from !== "string" || typeof to !== "string") return null;
  if (!UUID.test(id) || !isDateStr(from) || !isDateStr(to)) return null;
  if (from > to || to > addDays(from, MAX_RANGE_DAYS - 1)) return null;
  return { professionalId: id, from, to };
}

export function depositGroup(p: Pick<PaymentView, "state">): DepositGroup {
  switch (p.state) {
    case "deposit":
      return "deposit";
    case "deposit_requested":
      return "requested";
    case "unpaid":
      return "none";
    default:
      return "paid";
  }
}

export type DepositItem = {
  id: string;
  startsAt: Date;
  clientName: string;
  serviceName: string;
  professionalId: string;
  payment: PaymentView;
};

/** Profissional que vira chip e coluna em /agendamentos. */
export type ProOption = { id: string; name: string; color: string | null };

/** Último dia (AAAA-MM-DD, inclusive) do período, contado a partir de hoje no fuso do estúdio. */
export function periodEnd(period: Period, today: string): string {
  return addDays(today, period === "hoje" ? 0 : period === "semana" ? 6 : AHEAD_DAYS);
}

/** Sem acento e minúsculo, para a busca achar "Júlia" digitando "julia". */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Só a busca (intervalo já filtrado no servidor). */
export function inSearch<T extends DepositItem>(items: T[], q: string): T[] {
  const needle = fold(q);
  return needle ? items.filter((x) => fold(x.clientName).includes(needle)) : items;
}

/** Só o período e a busca (o resumo do topo conta antes do filtro de grupo). */
export function inPeriod<T extends DepositItem>(items: T[], period: Period, q: string, now: Date): T[] {
  const end = periodEnd(period, todayStr(now));
  return inSearch(items, q).filter((x) => todayStr(x.startsAt) <= end);
}

export type GroupSummary = { count: number; cents: number };

/**
 * Resumo por grupo: sinal pago = quanto já entrou de sinal; pedido = quanto falta a cliente mandar do sinal;
 * sem sinal = quanto há a receber; pago = total pago.
 */
export function summarize(items: DepositItem[]): Record<DepositGroup, GroupSummary> {
  const out = Object.fromEntries(DEPOSIT_GROUPS.map((g) => [g, { count: 0, cents: 0 }])) as Record<
    DepositGroup,
    GroupSummary
  >;
  for (const x of items) {
    const g = depositGroup(x.payment);
    const p = x.payment;
    out[g].count += 1;
    out[g].cents +=
      g === "deposit"
        ? p.paidCents
        : g === "requested"
          ? Math.max(0, p.requestedCents - p.paidCents)
          : g === "none"
            ? p.remainingCents
            : p.paidCents;
  }
  return out;
}

/** Só os atendimentos de uma profissional (null = todas). */
export function inProfessional<T extends DepositItem>(items: T[], id: string | null): T[] {
  return id ? items.filter((x) => x.professionalId === id) : items;
}

export type ProColumn<T> = {
  pro: ProOption;
  items: T[];
  count: number;
  /** Total dos atendimentos (o que já entrou mais o que falta). */
  cents: number;
  depositCents: number;
  requestedCents: number;
};

/** Uma coluna por profissional, na ordem recebida, inclusive as sem nada no período (o dono vê quem tem vaga). */
export function byProfessional<T extends DepositItem>(items: T[], pros: ProOption[]): ProColumn<T>[] {
  return pros.map((pro) => {
    const own = inProfessional(items, pro.id);
    const sum = summarize(own);
    return {
      pro,
      items: own,
      count: own.length,
      cents: own.reduce((total, x) => total + x.payment.paidCents + x.payment.remainingCents, 0),
      depositCents: sum.deposit.cents,
      requestedCents: own
        .filter((x) => depositGroup(x.payment) === "requested")
        .reduce((total, x) => total + x.payment.requestedCents, 0),
    };
  });
}

/** `?quem=` só vale se for de uma profissional da lista. */
export const isProParam = (v: unknown, pros: ProOption[]): v is string =>
  typeof v === "string" && pros.some((p) => p.id === v);

/** Junta por dia, na ordem (a consulta já vem por horário). */
export function byDay<T extends DepositItem>(items: T[]): { date: string; items: T[] }[] {
  const days: { date: string; items: T[] }[] = [];
  for (const x of items) {
    const d = todayStr(x.startsAt);
    const last = days.at(-1);
    if (last?.date === d) last.items.push(x);
    else days.push({ date: d, items: [x] });
  }
  return days;
}

/** "Hoje", "Amanhã" ou "Quarta, 25/11". */
export function dayHeading(date: string, now: Date): string {
  const today = todayStr(now);
  if (date === today) return "Hoje";
  if (date === addDays(today, 1)) return "Amanhã";
  const s = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${date}T12:00:00-03:00`));
  return s.charAt(0).toUpperCase() + s.slice(1).replace("-feira", "");
}
