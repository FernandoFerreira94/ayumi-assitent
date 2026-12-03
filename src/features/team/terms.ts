import { fail, ok, type ActionResult } from "@/lib/errors";

/**
 * Vínculo de cada profissional (§6.1) e a divisão do valor recebido (§6.2). Funções puras.
 * - employee (funcionária): salário (só informativo) + comissão opcional em %.
 * - partner (parceira, Lei 13.352/2016): o salão fica com `salonPct` de cada serviço, ela com o resto.
 * - rent (aluguel de espaço): valor fixo por dia, semana ou mês; os serviços são dela.
 */
export const BONDS = ["employee", "partner", "rent"] as const;
export type Bond = (typeof BONDS)[number];
export const RENT_PERIODS = ["day", "week", "month"] as const;
export type RentPeriod = (typeof RENT_PERIODS)[number];

export type Terms = {
  bond: Bond;
  commissionPct: number | null;
  salaryCents: number | null;
  salonPct: number | null;
  rentCents: number | null;
  rentPeriod: RentPeriod | null;
  /** Onde cai o dinheiro (§6.3). "professional" pede o Mercado Pago dela (segmento 5). */
  payoutTo: "salon" | "professional";
};

/** Vínculo de quem nunca teve um salvo (padrão da 0080). */
export const DEFAULT_TERMS: Terms = {
  bond: "employee",
  commissionPct: null,
  salaryCents: null,
  salonPct: null,
  rentCents: null,
  rentPeriod: null,
  payoutTo: "salon",
};

const pctOk = (v: number) => Number.isFinite(v) && v >= 0 && v <= 100;
const centsOk = (v: number) => Number.isInteger(v) && v >= 0;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Confere e normaliza: só os campos do vínculo escolhido ficam preenchidos; % com 2 casas. */
export function validateTerms(t: Terms): ActionResult<Terms> {
  if (!(BONDS as readonly string[]).includes(t.bond)) return fail("VALIDATION", "bond");
  if (t.payoutTo === "professional") return fail("NEEDS_MERCADO_PAGO", "payoutTo");
  if (t.payoutTo !== "salon") return fail("VALIDATION", "payoutTo");
  const out: Terms = { ...DEFAULT_TERMS, bond: t.bond, payoutTo: t.payoutTo };
  if (t.bond === "employee") {
    if (t.commissionPct != null && !pctOk(t.commissionPct)) return fail("VALIDATION", "commissionPct");
    if (t.salaryCents != null && !centsOk(t.salaryCents)) return fail("VALIDATION", "salaryCents");
    out.commissionPct = t.commissionPct == null ? null : round2(t.commissionPct);
    out.salaryCents = t.salaryCents;
  } else if (t.bond === "partner") {
    if (t.salonPct == null || !pctOk(t.salonPct)) return fail("VALIDATION", "salonPct");
    out.salonPct = round2(t.salonPct);
  } else {
    if (t.rentCents == null || !centsOk(t.rentCents) || t.rentCents === 0) return fail("VALIDATION", "rentCents");
    if (t.rentPeriod == null || !(RENT_PERIODS as readonly string[]).includes(t.rentPeriod))
      return fail("VALIDATION", "rentPeriod");
    out.rentCents = t.rentCents;
    out.rentPeriod = t.rentPeriod;
  }
  return ok(out);
}

/**
 * Divide o valor recebido entre profissional e salão. A parte da profissional é arredondada (`Math.round`) e o
 * salão fica com o resto, então a soma é sempre o recebido.
 */
export function shareOf(t: Terms, receivedCents: number): { professionalCents: number; salonCents: number } {
  const pct = t.bond === "rent" ? 100 : t.bond === "partner" ? 100 - (t.salonPct ?? 0) : (t.commissionPct ?? 0);
  const professionalCents = Math.round((receivedCents * pct) / 100);
  return { professionalCents, salonCents: receivedCents - professionalCents };
}

/** Semana ISO (ano-semana) de uma data YYYY-MM-DD. */
function isoWeek(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // segunda = 0
  d.setUTCDate(d.getUTCDate() - day + 3); // quinta da mesma semana decide o ano
  const year = d.getUTCFullYear();
  const week = 1 + Math.floor((d.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 / 7);
  return `${year}-${week}`;
}

/** Aluguel do período: valor x dias, semanas ISO ou meses em que ela trabalhou (datas YYYY-MM-DD). */
export function rentDue(t: Terms, workedDays: string[]): number {
  if (t.bond !== "rent" || !t.rentCents || !t.rentPeriod) return 0;
  const key = t.rentPeriod === "day" ? (d: string) => d : t.rentPeriod === "week" ? isoWeek : (d: string) => d.slice(0, 7);
  return t.rentCents * new Set(workedDays.map(key)).size;
}
