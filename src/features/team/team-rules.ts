import type { Features } from "@/features/salon/features";

const CLOSE = {
  weekly: "toda semana",
  biweekly: "a cada 2 semanas",
  semimonthly: "por quinzena",
  monthly: "todo mês",
} as const;

/** A linha "Regras da equipe" só faz sentido para o responsável de quem tem (ou pode ter) equipe. */
export const showTeamRules = (a: { owner: boolean; plan: "individual" | "empresa"; activePros: number }) =>
  a.owner && (a.plan === "empresa" || a.activePros >= 2);

export const teamRulesSummary = (f: Pick<Features, "commissionEnabled" | "payrollPeriod">) =>
  f.commissionEnabled ? `Comissão ligada · fecha ${CLOSE[f.payrollPeriod]}` : "Comissão desligada";
