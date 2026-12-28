# Tarefa 2: banco e pontos de troca
**Files:** criar `src/db/migrations/0180_plan_before.sql`, `src/features/billing/plan-before.ts`, `src/features/billing/plan-notice-actions.ts`, `tests/db/plan-before.test.ts`; mudar `schema.ts`, `admin/account-plan-core.ts`, `billing/apply.ts`, `billing/actions.ts`, `tests/unit/writable-guard.test.ts` (se pedir).

**Produces:** `planKeySql` (fragmento SQL, tabela `tenants` com alias `t`), `rememberPlan(tx, tenantId)` (grava a chave atual só se `plan_before` é null), `dismissPlanNoticeAction(shown: unknown): Promise<ActionResult<null>>`.

- [ ] Testes no Postgres: troca do admin guarda o anterior; A→B→C guarda A; "Entendi" limpa; com `shown` diferente do atual não limpa e devolve ok; gerente recebe `FORBIDDEN` e não limpa; ativação pelo Mercado Pago guarda `gratis:individual` e o aviso repetido depois do "Entendi" não grava de novo; descida efetivada guarda a faixa antiga.
- [ ] Chamar `rememberPlan` **antes** da escrita em `setAccountPlan`, na ativação de `applyPreapproval`, em `settlePendingChange` e na subida de `actions.ts`.
- [ ] A ação usa `requireTenant` + `canAs(me, "billing.manage")` + zod com `PLAN_KEYS` + `withTenant`. Commit.
