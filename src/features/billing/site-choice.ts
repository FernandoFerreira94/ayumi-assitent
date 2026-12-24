import { canBuy, type AccountPlan } from "./buyable";
import { AUTO_AGENDA_AVAILABLE, getPlan, type BillingInterval, type PlanId } from "./plans";

/**
 * Plano escolhido no "Contratar" do site (`?plano=&ia=&periodo=`), que abre a página de pagamento (/assinar).
 * Quem precisa entrar antes passa pelo /login com os mesmos parâmetros: o proxy os guarda num cookie curto e o
 * /entrar devolve a pessoa ao /assinar. É só uma sugestão de tela: o preço e a validação continuam no servidor
 * (startSubscriptionAction).
 */
export type SiteChoice = { planId: PlanId; interval: BillingInterval; autoAgenda: boolean };

export const SITE_PLAN_COOKIE = "bubbly_plano";
/** Um dia: dá tempo de criar a conta e confirmar o e-mail, sem a escolha ficar grudada no aparelho. */
export const SITE_PLAN_MAX_AGE = 60 * 60 * 24;

function build(
  plano: string | null,
  ia: string | null,
  periodo: string | null,
  accountPlan: AccountPlan = "individual",
): SiteChoice | null {
  const plan = plano ? getPlan(plano) : null;
  if (!plan || !canBuy(plan, accountPlan)) return null;
  return {
    planId: plan.id,
    interval: periodo === "a" ? "year" : "month",
    autoAgenda: ia === "1" && AUTO_AGENDA_AVAILABLE,
  };
}

/** Lê a escolha dos parâmetros do link; sem plano que a conta possa pagar, devolve null. O cookie só guarda o que está à venda. */
export function parseSiteChoice(params: URLSearchParams, accountPlan: AccountPlan = "individual"): SiteChoice | null {
  return build(params.get("plano"), params.get("ia"), params.get("periodo"), accountPlan);
}

/** Valor do cookie: `plano.periodo.ia`, ex.: `individual.m.0`. */
export function encodeSiteChoice(c: SiteChoice): string {
  return `${c.planId}.${c.interval === "year" ? "a" : "m"}.${c.autoAgenda ? 1 : 0}`;
}

export function decodeSiteChoice(value: string | undefined): SiteChoice | null {
  const [plano, periodo, ia] = (value ?? "").split(".");
  return build(plano ?? null, ia ?? null, periodo ?? null);
}

/** A escolha de volta a parâmetros, montados só de valores já validados (nunca da URL crua). */
export function siteChoiceQuery(c: SiteChoice): string {
  return new URLSearchParams({
    plano: c.planId,
    ia: c.autoAgenda ? "1" : "0",
    periodo: c.interval === "year" ? "a" : "m",
  }).toString();
}

export function payHref(c?: SiteChoice): string {
  return c ? `/assinar?${siteChoiceQuery(c)}` : "/assinar";
}

export function loginHref(c: SiteChoice): string {
  return `/login?${siteChoiceQuery(c)}`;
}

/**
 * Destino depois do login. `stop` é a parada antes do app (/sem-acesso, /primeiro-acesso ou null): sem
 * estabelecimento não há o que pagar, mas a entrada pendente espera, porque quem escolheu um plano paga antes dela.
 */
export function afterLoginTarget(o: {
  landing: string;
  stop: string | null;
  choice: SiteChoice | null;
  canPay: boolean;
}): string {
  if (o.landing !== "/agenda") return o.landing;
  if (o.stop === "/sem-acesso") return o.stop;
  if (o.choice && o.canPay) return payHref(o.choice);
  return o.stop ?? o.landing;
}
