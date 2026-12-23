# Tarefa 3: direito do salão no mês

**Files:** Create `src/features/billing/wa-allowance.ts`, `tests/unit/wa-allowance.test.ts`, `tests/db/wa-allowance.test.ts`. Modify `src/features/billing/entitlements.ts` (tirar o comentário sobre `BILLING_ENFORCE`).

**Interfaces**
- Consome: `entitlementsFor`, `liveSubscription`, `loadSubscriptions` e `tenantInCourtesy` (`view.ts`), `activeCourtesy`, `billingEnabled`, `trialInfo`.
- Produz:

```ts
export type WaAllowance =
  | { ok: true; franchise: number }
  | { ok: false; reason: "past_due" | "read_only" | "closed" | "individual" | "no_plan" };
export type AllowanceFacts = {
  plan: "individual" | "empresa"; closed: boolean; readOnly: boolean; billingOn: boolean;
  courtesy: boolean; trialActive: boolean; activeProfessionals: number;
  sub: { planId: PlanId; status: "active" | "past_due" | "canceled"; periodRunning: boolean } | null;
};
export function allowanceFrom(f: AllowanceFacts): WaAllowance;
export async function loadAllowance(tenantId: string, now: Date, env?: Env): Promise<WaAllowance>;
```

**Ordem da regra (a primeira que casa vale):**
1. `closed` → `closed`.
2. `readOnly` → `read_only`.
3. `plan === "individual"`, ou `sub` vigente com `planId === "individual"` → `individual`.
4. `sub` `active`, ou `canceled` com `periodRunning` → franquia da faixa contratada.
5. `courtesy` ou `!billingOn` → faixa da `sub` `past_due`, se houver; senão a menor faixa que comporta `activeProfessionals` (acima de 10, a maior).
6. `sub.status === "past_due"` → `past_due`.
7. `trialActive` → `empresa_2_3`.
8. Senão → `no_plan`.

"Vigente" = `active`, `past_due` ou `canceled` com `periodRunning`. `loadAllowance` monta os fatos: `billingOn` = chave global ou `billing_test`; `courtesy` = `activeCourtesy` ou, fora da conta de teste, `tenantInCourtesy`; `sub` = `liveSubscription`, senão a cancelada mais nova. Assinatura `pending` não conta: quem está no teste e abriu o checkout continua no teste.

- [ ] **Step 1: testes que falham.**
  - Unit: `it.each` com uma linha por caso acima, mais: cortesia com 5 profissionais = 2.400; cortesia com `past_due` na faixa 7 a 10 = 4.000; teste com 9 profissionais = 1.200; cancelada fora do período e sem teste = `no_plan`; Individual com cobrança desligada = `individual` (nunca `Infinity`).
  - DB: conta em teste com assinatura `pending` = 1.200; `billing_test` com assinatura `past_due` = `past_due`, mesmo com a chave global desligada; só profissionais ativas contam.
- [ ] **Step 2:** rodar, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar junto com `tests/unit/billing-entitlements.test.ts`, PASS.
- [ ] **Step 5:** commit `feat(billing): direito mensal de mensagens por plano`.
