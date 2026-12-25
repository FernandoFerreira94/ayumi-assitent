import { describe, expect, it } from "vitest";
import { seatLimit } from "@/features/billing/seat-limit";

describe("seatLimit", () => {
  it("sem assinatura, vale o plano da conta", () => {
    expect(seatLimit({ plan: "individual", live: null })).toBe(1);
    expect(seatLimit({ plan: "empresa", live: null })).toBe(10);
  });
  it("com assinatura, vale a faixa assinada", () => {
    expect(seatLimit({ plan: "empresa", live: { planId: "empresa_4_6", pendingPlanId: null } })).toBe(6);
  });
  it("descida agendada já conta; subida agendada ainda não", () => {
    expect(seatLimit({ plan: "empresa", live: { planId: "empresa_4_6", pendingPlanId: "empresa_2_3" } })).toBe(3);
    expect(seatLimit({ plan: "empresa", live: { planId: "empresa_2_3", pendingPlanId: "empresa_7_10" } })).toBe(3);
  });
  it("link de pagamento ainda pagável de um plano menor já vale o menor", () => {
    expect(seatLimit({ plan: "empresa", live: null, pending: "individual" })).toBe(1);
    expect(seatLimit({ plan: "empresa", live: null, pending: "empresa_4_6" })).toBe(6);
    expect(seatLimit({ plan: "empresa", live: { planId: "empresa_4_6", pendingPlanId: null }, pending: "empresa_2_3" })).toBe(3);
  });
  it("pendente de um plano maior não aumenta; sem pendente nada muda", () => {
    expect(seatLimit({ plan: "individual", live: null, pending: "empresa_2_3" })).toBe(1);
    expect(seatLimit({ plan: "empresa", live: null, pending: null })).toBe(10);
  });
});
