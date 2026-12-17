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
  /** Onde cai o dinheiro (§6.3): sempre `payoutToOf(bond)` */
  payoutTo: "salon" | "professional";
  /** 0138: pode criar os próprios pacotes e promoções (null = segue o vínculo, ver `canOwnOffers`) */
  canOwnOffers: boolean | null;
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
  canOwnOffers: null,
};

const pctOk = (v: number) => Number.isFinite(v) && v >= 0 && v <= 100;
const centsOk = (v: number) => Number.isInteger(v) && v >= 0;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Onde cai o dinheiro vem do vínculo: quem aluga recebe na própria conta, os demais na do salão. */
export const payoutToOf = (bond: Bond): Terms["payoutTo"] => (bond === "rent" ? "professional" : "salon");

/** Confere e normaliza: só os campos do vínculo escolhido ficam preenchidos; % com 2 casas. */
export function validateTerms(t: Terms): ActionResult<Terms> {
  if (!(BONDS as readonly string[]).includes(t.bond)) return fail("VALIDATION", "bond");
  const out: Terms = { ...DEFAULT_TERMS, bond: t.bond, payoutTo: payoutToOf(t.bond), canOwnOffers: t.canOwnOffers };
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

/** Quinta-feira (YYYY-MM-DD) da semana ISO de uma data: ela decide o ano e o mês da semana. */
export function isoThursday(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // segunda = 0
  d.setUTCDate(d.getUTCDate() - day + 3);
  return d.toISOString().slice(0, 10);
}

/**
 * Aluguel do período: valor x dias, semanas ISO ou meses em que ela trabalhou (datas YYYY-MM-DD).
 * `period` = [início, fim) em datas do salão: dia e mês contam só os dias dentro dele; a semana conta só se a
 * quinta dela cai no período (cada semana é de um mês só, nunca cobrada em dois). Para a semana, `workedDays` deve
 * trazer também os dias da semana que ficam fora do período (ver `commissionsInRange`).
 */
export function rentDue(t: Terms, workedDays: string[], period?: [string, string]): number {
  if (t.bond !== "rent" || !t.rentCents || !t.rentPeriod) return 0;
  const inside = (d: string) => !period || (d >= period[0] && d < period[1]);
  const keys =
    t.rentPeriod === "week"
      ? workedDays.map(isoThursday).filter(inside)
      : workedDays.filter(inside).map((d) => (t.rentPeriod === "day" ? d : d.slice(0, 7)));
  return t.rentCents * new Set(keys).size;
}
