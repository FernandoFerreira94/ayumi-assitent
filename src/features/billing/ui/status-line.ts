import { getPlan } from "../plans";
import type { PlanView } from "../view";

/** Texto curto do estado do plano para a linha de Ajustes e para o título do cartão. */
export function planStatusLine(v: PlanView): string {
  const name = v.planId ? (getPlan(v.planId)?.name ?? "Plano") : null;
  switch (v.state) {
    case "courtesy":
      return "Cortesia";
    case "trial":
      return v.trialEndsAt ? `Teste grátis até ${fmtPlanDay(v.trialEndsAt)}` : "Teste grátis";
    case "active":
      return `${name} · Ativo`;
    case "past_due":
      return `${name} · Cobrança recusada`;
    case "pending":
      return "Confirmando o pagamento";
    case "canceled":
      return `${name} · Cancelado`;
    case "read_only":
      return v.readOnlyUntil ? `Só consulta até ${fmtPlanDay(v.readOnlyUntil)}` : "Só consulta";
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

/** "07/01", dia e mês no fuso do estabelecimento (linhas do tempo do cancelamento). */
export function fmtPlanDay(iso: string | Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}
