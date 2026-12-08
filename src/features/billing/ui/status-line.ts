import { getPlan } from "../plans";
import type { PlanView } from "../view";

/** Texto curto do estado do plano para a linha de Ajustes e para o título do cartão. */
export function planStatusLine(v: PlanView): string {
  const name = v.planId ? (getPlan(v.planId)?.name ?? "Plano") : null;
  switch (v.state) {
    case "courtesy":
      return "Cortesia";
    case "active":
      return `${name} · Ativo`;
    case "past_due":
      return `${name} · Cobrança recusada`;
    case "pending":
      return "Confirmando o pagamento";
    case "canceled":
      return `${name} · Cancelado`;
    default:
      return "Escolher plano";
  }
}

/** "04/01/2027", no fuso do estabelecimento. */
export function fmtPlanDate(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}
