import { describe, expect, it } from "vitest";
import { addonEndsAt, agentAddonSchema } from "@/features/admin/agenda-ia-rules";
import { agentPatchSchema } from "@/features/agenda-ia/config-rules";
import { AGENT_LIMITS, billingMonth } from "@/features/agenda-ia/limits";

const ID = "7b0e8d3e-4a0a-4f0e-9b39-9a1d7c6d2a11";

describe("Agenda automática: limites e prazo", () => {
  it("usa os números da spec", () => {
    expect(AGENT_LIMITS).toMatchObject({ conversationsPerMonth: 150, repliesPerConversation: 5, repliesPerHour: 20, readsPerContactPerDay: 30, proposalMinutes: 30 });
  });
  it("o mês vira à meia-noite de São Paulo", () => {
    expect(billingMonth(new Date("2030-06-01T02:59:00Z"))).toBe("2030-05-01");
    expect(billingMonth(new Date("2030-06-01T03:00:00Z"))).toBe("2030-06-01");
  });
  it("prazo em dias e em meses, sem estourar o fim do mês", () => {
    const now = new Date("2030-01-31T12:00:00Z");
    expect(addonEndsAt(now, 10, "days").toISOString()).toBe("2030-02-10T12:00:00.000Z");
    expect(addonEndsAt(now, 1, "months").toISOString()).toBe("2030-02-28T12:00:00.000Z");
    expect(addonEndsAt(now, 3, "months").toISOString()).toBe("2030-04-30T12:00:00.000Z");
  });
  it("recusa prazo fora do limite e aceita sem prazo", () => {
    expect(agentAddonSchema.safeParse({ tenantId: ID, on: true }).success).toBe(true);
    expect(agentAddonSchema.safeParse({ tenantId: ID, on: true, amount: 731, unit: "days" }).success).toBe(false);
    expect(agentAddonSchema.safeParse({ tenantId: ID, on: true, amount: 25, unit: "months" }).success).toBe(false);
    expect(agentAddonSchema.safeParse({ tenantId: ID, on: true, amount: 0 }).success).toBe(false);
  });
  it("a tela não grava campo desconhecido nem vazio", () => {
    expect(agentPatchSchema.safeParse({}).success).toBe(false);
    expect(agentPatchSchema.safeParse({ addon: true }).success).toBe(false);
    expect(agentPatchSchema.safeParse({ rules: "a".repeat(1001) }).success).toBe(false);
    expect(agentPatchSchema.safeParse({ levels: { cancel: "auto" } }).success).toBe(true);
  });
});
