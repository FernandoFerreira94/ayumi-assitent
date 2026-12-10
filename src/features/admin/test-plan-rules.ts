import { z } from "zod";

/** Estados que o admin pode pôr numa conta de teste. "off" = conta normal. */
export const TEST_PLAN_STATES = [
  "off",
  "individual",
  "empresa_2_3",
  "empresa_4_6",
  "empresa_7_10",
  "read_only",
  "closed",
] as const;

export type TestPlanState = (typeof TEST_PLAN_STATES)[number];

export const TEST_PLAN_LABEL: Record<TestPlanState, string> = {
  off: "Normal (sem teste)",
  individual: "Plano Individual",
  empresa_2_3: "Empresa, 2 a 3 pessoas",
  empresa_4_6: "Empresa, 4 a 6 pessoas",
  empresa_7_10: "Empresa, 7 a 10 pessoas",
  read_only: "Só consulta",
  closed: "Conta encerrada",
};

export type TestPlanAccount = {
  tenantId: string;
  name: string;
  ownerEmail: string;
  state: TestPlanState;
  /** Está marcada como conta de teste. */
  test: boolean;
  /** Tem cobrança de verdade: o teste não pode mexer. */
  locked: boolean;
};

export const testPlanSchema = z.object({ tenantId: z.string().uuid(), state: z.enum(TEST_PLAN_STATES) });
