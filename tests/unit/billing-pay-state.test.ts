import { describe, expect, it } from "vitest";
import { chargeDay, payState } from "@/features/billing/pay-state";
import { LAUNCH_TRIAL_END } from "@/features/billing/trial";

const owner = { native: false, logged: true, owner: true, accountClosed: false, open: true, returned: false, view: "trial" as const };

describe("payState", () => {
  it.each([
    ["app", { native: true }],
    ["visitor", { logged: false, view: null }],
    ["not_owner", { owner: false, view: null }],
    ["closed", { accountClosed: true }],
    ["soon", { open: false }],
    ["courtesy", { view: "courtesy" as const }],
    ["choose", {}],
    ["confirming", { view: "pending" as const, returned: true }],
    ["active", { view: "active" as const }],
    ["past_due", { view: "past_due" as const }],
  ])("%s", (expected, over) => {
    expect(payState({ ...owner, ...over })).toBe(expected);
  });

  it("no aplicativo da loja nada mais importa", () => {
    expect(payState({ ...owner, native: true, logged: true })).toBe("app");
  });

  it("visitante vê o plano mesmo com o cadastro fechado", () => {
    expect(payState({ ...owner, logged: false, open: false, view: null })).toBe("visitor");
  });

  it("desistiu no Mercado Pago (pendente sem voltar): escolhe de novo", () => {
    expect(payState({ ...owner, view: "pending", returned: false })).toBe("choose");
  });

  it("só consulta: escolhe; na volta do pagamento, confirma", () => {
    expect(payState({ ...owner, view: "read_only" })).toBe("choose");
    expect(payState({ ...owner, view: "read_only", returned: true })).toBe("confirming");
  });

  it.each(["none", "canceled"] as const)("%s: escolhe", (view) => {
    expect(payState({ ...owner, view })).toBe("choose");
  });

  it("cobrança desligada para a conta (off): em breve", () => {
    expect(payState({ ...owner, view: "off" })).toBe("soon");
  });
});

describe("chargeDay", () => {
  const end = LAUNCH_TRIAL_END.toISOString();

  it("no teste: o dia em que ele acaba, no fuso do estabelecimento", () => {
    expect(chargeDay(end, null, new Date("2026-12-26T12:00:00Z"))).toBe("08/01/2027");
  });

  it.each([
    ["sem teste", null],
    ["teste vencido", "2026-12-20T00:00:00Z"],
  ])("%s: cobra hoje", (_, trialEndsAt) => {
    expect(chargeDay(trialEndsAt, null, new Date("2026-12-26T12:00:00Z"))).toBeNull();
  });

  it("período já pago além do teste: cobra quando ele acaba", () => {
    expect(chargeDay(end, "2027-02-10T12:00:00Z", new Date("2026-12-26T12:00:00Z"))).toBe("10/02/2027");
  });

  it("teste que acaba ainda hoje: cobra hoje", () => {
    expect(chargeDay("2026-12-26T18:00:00Z", null, new Date("2026-12-26T12:00:00Z"))).toBeNull();
  });
});
