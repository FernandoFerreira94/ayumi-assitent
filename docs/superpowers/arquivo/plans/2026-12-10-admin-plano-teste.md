# Plano de teste por conta no admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (execução nesta sessão). Steps em checkbox.

**Goal:** o admin escolhe uma conta e um estado de plano, e só ela passa a ver as telas de cobrança.
**Architecture:** coluna `tenants.billing_test` + `billingEnabledFor(tenantId)` (chave global OU conta de teste) nas leituras da própria conta; uma action de admin grava o estado.
**Tech Stack:** Next.js 16, Drizzle, Postgres, Vitest (tests/db num banco `*_test`).
**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-admin-plano-teste-design.md`

## Global Constraints
- `BILLING_ENABLED` segue desligado; nenhuma chamada ao Mercado Pago pela conta de teste.
- Webhook, worker e checkout continuam na chave global.
- Textos em pt-BR.

## Review Focus
- Conta com assinatura real → recusada, linhas intactas.
- Ligar a chave global depois: conta de teste em só consulta não pode ser avisada nem apagada.
- `off` numa conta que nunca foi de teste → não apaga nada.
- Conta não marcada continua sem ver nada com a chave desligada.
- Quem não é admin não consegue chamar a action.

---

### Task 1: estado no banco e regra
**Files:** Create `src/db/migrations/0135_billing_test.sql`, `src/features/billing/tenant-flag.ts`, `src/features/admin/test-plan-core.ts`, `src/features/admin/test-plan-rules.ts`, `tests/db/admin-test-plan.test.ts`; Modify `src/db/schema.ts`, `src/features/billing/closure-run.ts`.
**Produces:** `billingEnabledFor(tenantId: string, env?): Promise<boolean>`; `TEST_PLAN_STATES`, `TestPlanState`; `setTestPlan(db, tenantId: string, state: TestPlanState, now: Date): Promise<"ok" | "not_found" | "real_subscription">`.
- [ ] Testes que falham: cada estado grava o esperado; `real_subscription` não mexe; `off` limpa só conta de teste; `runAccountClosure` ignora conta de teste; `billingEnabledFor` falso para conta comum.
- [ ] Implementar e passar. Commit.

### Task 2: telas da conta
**Files:** Modify `src/features/billing/view.ts`, `src/features/billing/actions.ts` (cancelar, oferta, sync, recomeçar), `src/features/settings/summary.tsx`, `src/app/(app)/layout.tsx`, `src/app/conta-encerrada/page.tsx`.
**Consumes:** `billingEnabledFor`.
- [ ] Teste que falha: `loadPlanView` de conta de teste com chave desligada devolve `active`; conta comum devolve `off`.
- [ ] Trocar `billingEnabled()` por `billingEnabledFor(tenantId)` nesses pontos. Rodar testes de cobrança. Commit.

### Task 3: admin
**Files:** Create `src/features/admin/test-plan-actions.ts`, `src/features/admin/ui/TestPlanCard.tsx`; Modify `src/features/admin/audit.ts` (`test_plan_set`), `src/features/admin/queries.ts` (`getTestPlanAccounts()`; `getOverview` ignora conta de teste), `src/app/admin/assinantes/page.tsx` (cartão aparece com a chave ligada ou desligada).
**Produces:** `setTestPlanAdminAction({ tenantId, state }): Promise<ActionResult<null>>`.
- [ ] Teste que falha: não admin → 404; admin grava e registra no audit.
- [ ] Implementar: busca por nome/e-mail, select de estado por conta, confirmação em só consulta/encerrada. Commit.

### Task 4: verificação
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`; ver na tela local o admin e a conta; ficha `docs/modulos/assinatura.md` e `admin.md`; `graphify update .`; PR.
