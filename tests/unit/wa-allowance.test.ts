import { describe, expect, it } from "vitest";
import { allowanceFrom, type AllowanceFacts, type WaAllowance } from "@/features/billing/wa-allowance";

type Sub = NonNullable<AllowanceFacts["sub"]>;

const facts = (over: Partial<AllowanceFacts> = {}): AllowanceFacts => ({
  plan: "empresa",
  closed: false,
  readOnly: false,
  billingOn: true,
  courtesy: false,
  trialActive: false,
  activeProfessionals: 2,
  sub: null,
  ...over,
});
const sub = (planId: Sub["planId"], status: Sub["status"] = "active", periodRunning = true): Sub => ({
  planId,
  status,
  periodRunning,
});
const ok = (franchise: number): WaAllowance => ({ ok: true, franchise });
const no = (reason: Extract<WaAllowance, { ok: false }>["reason"]): WaAllowance => ({ ok: false, reason });

describe("direito do salão a mensagens no mês", () => {
  it.each<[string, Partial<AllowanceFacts>, WaAllowance]>([
    ["conta encerrada vence tudo", { closed: true, readOnly: true, sub: sub("empresa_2_3") }, no("closed")],
    ["só consulta", { readOnly: true, courtesy: true, sub: sub("empresa_2_3") }, no("read_only")],
    ["plano da conta individual", { plan: "individual", trialActive: true }, no("individual")],
    ["assinatura vigente individual", { sub: sub("individual") }, no("individual")],
    ["individual com cobrança desligada", { plan: "individual", billingOn: false }, no("individual")],
    ["assinatura em dia", { sub: sub("empresa_4_6") }, ok(2400)],
    ["cancelada ainda no período pago", { sub: sub("empresa_7_10", "canceled") }, ok(4000)],
    ["cortesia", { courtesy: true }, ok(1200)],
    ["cortesia com 5 profissionais", { courtesy: true, activeProfessionals: 5 }, ok(2400)],
    ["cobrança desligada com mais de 10", { billingOn: false, activeProfessionals: 12 }, ok(4000)],
    [
      "cortesia com pagamento atrasado na faixa 7 a 10",
      { courtesy: true, sub: sub("empresa_7_10", "past_due") },
      ok(4000),
    ],
    ["pagamento atrasado", { sub: sub("empresa_2_3", "past_due"), trialActive: true }, no("past_due")],
    ["teste grátis com 9 profissionais", { trialActive: true, activeProfessionals: 9 }, ok(1200)],
    ["cancelada fora do período e sem teste", { sub: sub("empresa_4_6", "canceled", false) }, no("no_plan")],
    ["sem assinatura, teste, cortesia nem cobrança desligada", {}, no("no_plan")],
  ])("%s", (_caso, over, expected) => {
    expect(allowanceFrom(facts(over))).toEqual(expected);
  });
});
