import { describe, expect, it } from "vitest";
import { showTeamRules, teamRulesSummary } from "@/features/team/team-rules";

describe("regras da equipe", () => {
  it("resumo: comissão desligada ou ligada com o fechamento", () => {
    expect(teamRulesSummary({ commissionEnabled: false, payrollPeriod: "weekly" })).toBe("Comissão desligada");
    const on = (payrollPeriod: "weekly" | "biweekly" | "semimonthly" | "monthly") =>
      teamRulesSummary({ commissionEnabled: true, payrollPeriod });
    expect(on("weekly")).toBe("Comissão ligada · fecha toda semana");
    expect(on("biweekly")).toBe("Comissão ligada · fecha a cada 2 semanas");
    expect(on("semimonthly")).toBe("Comissão ligada · fecha por quinzena");
    expect(on("monthly")).toBe("Comissão ligada · fecha todo mês");
  });

  it("só o responsável vê, no plano Empresa ou com 2+ pessoas", () => {
    expect(showTeamRules({ owner: true, plan: "empresa", activePros: 1 })).toBe(true);
    expect(showTeamRules({ owner: true, plan: "individual", activePros: 1 })).toBe(false);
    expect(showTeamRules({ owner: true, plan: "individual", activePros: 2 })).toBe(true);
    expect(showTeamRules({ owner: false, plan: "empresa", activePros: 5 })).toBe(false);
  });
});
