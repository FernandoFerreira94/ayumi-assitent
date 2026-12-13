import { AUTO_AGENDA_AVAILABLE, getPlan, type BillingInterval, type PlanId } from "./plans";

/**
 * Escolha feita no "Contratar" do site (`?plano=&ia=&periodo=`). O proxy guarda num cookie curto até o login,
 * o /entrar leva para Ajustes › Plano e a folha abre já marcada. É só uma sugestão de tela: o preço e a
 * validação continuam no servidor (startSubscriptionAction).
 */
export type SiteChoice = { planId: PlanId; interval: BillingInterval; autoAgenda: boolean };

export const SITE_PLAN_COOKIE = "bubbly_plano";
/** Um dia: dá tempo de criar a conta e confirmar o e-mail, sem a escolha ficar grudada no aparelho. */
export const SITE_PLAN_MAX_AGE = 60 * 60 * 24;

function build(plano: string | null, ia: string | null, periodo: string | null): SiteChoice | null {
  const plan = plano ? getPlan(plano) : null;
  if (!plan || !plan.sellable) return null;
  return {
    planId: plan.id,
    interval: periodo === "a" ? "year" : "month",
    autoAgenda: ia === "1" && AUTO_AGENDA_AVAILABLE,
  };
}

/** Lê a escolha dos parâmetros do link do site; sem plano conhecido e vendável, devolve null. */
export function parseSiteChoice(params: URLSearchParams): SiteChoice | null {
  return build(params.get("plano"), params.get("ia"), params.get("periodo"));
}

/** Valor do cookie: `plano.periodo.ia`, ex.: `individual.m.0`. */
export function encodeSiteChoice(c: SiteChoice): string {
  return `${c.planId}.${c.interval === "year" ? "a" : "m"}.${c.autoAgenda ? 1 : 0}`;
}

export function decodeSiteChoice(value: string | undefined): SiteChoice | null {
  const [plano, periodo, ia] = (value ?? "").split(".");
  return build(plano ?? null, ia ?? null, periodo ?? null);
}

export function planSheetHref(c: SiteChoice): string {
  return `/ajustes/plano?${new URLSearchParams({
    plano: c.planId,
    ia: c.autoAgenda ? "1" : "0",
    periodo: c.interval === "year" ? "a" : "m",
  })}`;
}

/** Depois do login: quem ia para o Painel e trouxe uma escolha do site vai para a folha de assinar (se a cobrança está ligada). */
export function afterLoginTarget(landing: string, choice: SiteChoice | null, billingOn: boolean): string {
  return landing === "/agenda" && choice && billingOn ? planSheetHref(choice) : landing;
}
