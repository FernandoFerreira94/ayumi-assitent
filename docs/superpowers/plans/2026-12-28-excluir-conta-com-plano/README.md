# Excluir conta com plano ativo: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Executar em Sonnet, na mesma sessão.

**Goal:** excluir a conta cancela a cobrança, devolve o que a lei manda e avisa do que se perde.
**Architecture:** `exit-rules.ts` (puro) decide; `exit.ts` lê, grava a fila na transação da exclusão e a processa; a folha lê o aviso por uma action.
**Tech Stack:** Next 16, Drizzle/Postgres, pg-boss, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-28-excluir-conta-com-plano-design.md`

## Global Constraints

- Sem preço e sem "Mercado Pago" na folha. Nada de dado pessoal em log ou na fila.
- Migration `0181_billing_exit_tasks.sql`; merge só com ok do Fernando.
- Falha do MP nunca impede a exclusão.

## Review Focus

- MP fora do ar na exclusão: conta some, a tarefa fica e a próxima rodada cancela (Tarefa 2).
- Pagamento aprovado que o aviso ainda não registrou: devolvido se dentro dos 7 dias (Tarefa 2).
- Repetir a tarefa: não devolve duas vezes (Tarefa 2).
- Assinou em outra aba com a folha aberta: a exclusão é recusada até ver o aviso (Tarefa 3).
- Assinatura no teste, ainda sem pagamento: não fala em dias pagos (Tarefa 1).

## Tarefa 1: regras puras

**Files:** Create `src/features/billing/exit-rules.ts`; Test `tests/unit/billing-exit-rules.test.ts`

**Produces:**
```ts
type ExitSub = { id: string; status: SubStatus; mpPreapprovalId: string | null; cancelAtPeriodEnd: boolean; currentPeriodEnd: Date | null; payments: { status: BillingPayStatus; at: Date }[] }
type ExitPack = { mpPaymentId: string | null; status: BillingPackStatus; paidAt: Date | null }
type ExitTask = { mpPreapprovalId: string; refundSince: Date } | { mpPaymentId: string }
type ExitPlan = { renews: boolean; paidUntil: string | null; refund: boolean }
withdrawalStart(now: Date): Date            // 00:00 de Brasília de hoje − 7 dias
exitPlan(subs: ExitSub[], packs: ExitPack[], now: Date): ExitPlan | null
exitTasks(subs: ExitSub[], packs: ExitPack[], now: Date): ExitTask[]
```

- [ ] Testes: sem plano → `null`; ativa paga há 20 dias → `{renews:true, paidUntil, refund:false}` e `refundSince = now`; paga há 7 dias de calendário → `refund:true` e `refundSince = withdrawalStart`; há 8 → não; ativa sem pagamento (teste) → `paidUntil:null` e `refundSince = withdrawalStart`; cancelada com dias por vir → `renews:false`; renovação recente de assinatura antiga → sem devolução; pendente gera tarefa e `exitPlan` `null`; `expired` não gera nada; pacote aprovado de 3 dias → tarefa por pagamento.
- [ ] Implementar, passar, commit.

## Tarefa 2: fila, devolução e worker

**Files:** Create `src/db/migrations/0181_billing_exit_tasks.sql`, `src/features/billing/exit.ts`; Modify `schema.ts`, `gateway.ts`, `mercadopago-billing.ts`, `alert.ts`, `src/worker/index.ts`, `src/features/salon/delete-account.ts`; Test `tests/db/billing-exit.test.ts`, `tests/unit/billing-mercadopago.test.ts`, `tests/db/delete-account.test.ts`

**Produces:**
```ts
BillingGateway.refundPayment(id: string): Promise<void>  // POST /v1/payments/{id}/refunds, corpo vazio, X-Idempotency-Key `refund-{id}`
loadExit(q, tenantIds: string[]): Promise<{ subs: ExitSub[]; packs: ExitPack[] }>
queueExit(tx, tenantIds: string[], now: Date): Promise<string[]>   // trava billingLock de cada um; devolve ids
runExitTasks(gw: BillingGateway, now?: Date, ids?: string[]): Promise<{ done: number; failed: number; open: number }>
deleteAccountData(userId, deps): Promise<string[]>   // ids das tarefas
```

- [ ] Processar uma tarefa de assinatura: `readLink`; `null` conclui; não cancelada → `cancelOrThrow`; lista as cobranças; aprovada com `paidAt >= refund_since` → devolve; com `paymentId` ainda `pending` desde então → fica aberta. Tarefa de pagamento e toda devolução: `getPayment` antes; `refunded`/`charged_back` não devolve de novo.
- [ ] Falha soma `attempts` e a rodada segue; tarefa com mais de 1 h ainda falhando → `reportBillingProblem("billing_exit_failed", id)`.
- [ ] Testes de banco dos três primeiros itens do Review Focus, cobrança depois da exclusão devolvida e cobrança antiga intacta.
- [ ] Worker: na fila `billing-sync`, antes da trava `checkoutOpen` (a fila anda mesmo com o cadastro fechado).
- [ ] Commit.

## Tarefa 3: aviso na folha e textos

**Files:** Modify `salon/actions.ts`, `salon/DeleteAccountSheet.tsx`, `lib/errors.ts`, `suporte-ia/guia/{ajustes,bubbly}.ts`, `site/public/{termos,privacidade}.html`, fichas; Test `tests/unit/delete-account-plan.test.tsx`

**Produces:** `loadDeletionPlan(): Promise<ActionResult<ExitPlan | null>>`; `deleteAccount(confirm: string, sawPlan?: boolean): Promise<ActionResult<{ billing: "none" | "done" | "pending" }>>`

- [ ] Testes da folha: os três textos, link só em Meu perfil, sem plano nada muda, `DELETE_PLAN_ACTIVE` recarrega o aviso, `pending` diz que o cancelamento segue sozinho.
- [ ] Action: espera o MP no máximo 8 s; o resto fica com o worker.
- [ ] Termos §2 e §11 e Privacidade §7 e §10.
- [ ] `pnpm typecheck && pnpm lint && pnpm test`, fichas, `graphify update .`, PR rascunho.
