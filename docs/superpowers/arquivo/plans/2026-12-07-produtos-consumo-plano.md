# Consumo de produtos no atendimento — Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lançar produto usado/vendido ao concluir o atendimento (tipo Cliente cobrado no link, tipo Salão só baixa estoque), com receita por serviço e registro de quem lançou.

**Architecture:** Duas tabelas novas (`appointment_products` = o lançado no horário, `service_products` = receita) e `stock_moves.appointment_id`. Salão baixa `internal_use` na conclusão (idempotente); Cliente vira `tab_line` na conta (Parte 2) e baixa `sale` só quando a conta fecha. Regras puras em módulo próprio, tela em folha.

**Tech Stack:** Next.js, Drizzle + Postgres (RLS, `lockTenant`), Vitest (unit/db), Playwright (e2e), pnpm.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-07-produtos-consumo-design.md` (estende `2026-12-04-produtos-vendas-design.md` e o plano `2026-12-04-produtos-plano-execucao.md`). Prancha: `Projetos/bubbly/prancha-produtos-consumo.html`.

## Global Constraints

- Estoque = soma de `stock_moves`; correção = nova linha com `reverses_id`; nunca UPDATE/DELETE.
- Dinheiro em centavos; estoque/saldo só dentro de `lockTenant`.
- Migration: número = próxima livre depois de **0110** na main (conferir na hora; chamada `NNNN` abaixo). Idempotente, sem apagar dados, com rollback no cabeçalho.
- Quantidade inteira 1–99 no v1. Estoque zerado/negativo avisa, nunca bloqueia.
- Concluir sem lançar nada continua um toque; receita é sugestão, nunca lança sozinha.
- Fonte ≥ 16 px, ação em folha, toast no topo, máscara de dinheiro; textos pt-BR.
- Tarefas 6–7 dependem da **Parte 2 (conta)** estar na main; 1–5 não.
- Ao fim de cada task que mexa em módulo: atualizar `docs/modulos/produtos.md` e `agenda.md`; rodar `graphify update .` antes de encerrar.

## Review Focus

- Concluir duas vezes (duplo toque, rede lenta) não baixa o estoque duas vezes.
- Reabrir/cancelar horário concluído com consumo Salão devolve o estoque uma vez só.
- Produto arquivado/excluído que está numa receita não quebra a folha de concluir (some da sugestão).
- Quantidade 0, negativa ou 100 recusada com mensagem no campo.
- Dois usuários concluindo o mesmo horário ao mesmo tempo: um vence, o outro recebe "já concluído".

## Mapa de arquivos

- Create `src/db/migrations/NNNN_consumption.sql`; Modify `src/db/schema.ts`.
- Create `src/features/consumption/rules.ts`, `core.ts`, `actions.ts`, `ui/UsedProductsSection.tsx`, `ui/RecipeSection.tsx`.
- Modify `src/features/appointments/AppointmentCard.tsx` (folha Concluir), `src/features/appointments/actions.ts`, `src/features/services/ServiceForm.tsx`, `src/features/products/core.ts` (histórico com autor), `src/features/products/ui/StockMoveSheet.tsx`.
- Tests: `tests/unit/consumption-rules.test.ts`, `tests/db/consumption.test.ts`, `tests/e2e/consumo.spec.ts`.

### Task 1: Banco do consumo

**Files:** Create `NNNN_consumption.sql`; Modify `schema.ts`; Test `tests/db/consumption.test.ts`.

**Interfaces — Produces:**
- `appointment_products(id, tenant_id, appointment_id, product_id, qty int 1..99, kind 'client'|'salon', origin 'manual'|'recipe', state 'pending'|'debited'|'charged'|'cancelled' DEFAULT 'pending', created_by text NULL → "user"(id), created_at)`; UNIQUE parcial `(tenant_id, appointment_id, product_id, kind) WHERE state <> 'cancelled'`; FKs compostas `(tenant_id, appointment_id)` e `(tenant_id, product_id)`; RLS por tenant; GRANT SELECT/INSERT/UPDATE (sem DELETE).
- `service_products(id, tenant_id, service_id, product_id, qty int 1..99, kind 'client'|'salon' DEFAULT 'salon')`; UNIQUE `(tenant_id, service_id, product_id)`; RLS; GRANT completo.
- `stock_moves.appointment_id uuid NULL` (FK composta com `appointments`), índice parcial; UNIQUE parcial `(tenant_id, appointment_id, product_id) WHERE kind='internal_use' AND appointment_id IS NOT NULL AND reverses_id IS NULL` (barra baixa dupla).

- [ ] **Step 1: Failing db tests:** `"tenant B não enxerga lançamento do A"`; `"mesmo produto Salão no mesmo horário não duplica a baixa"` (segundo INSERT de `internal_use` com mesmo `appointment_id`+`product_id` falha com 23505); `"qty 0 e 100 são recusadas"`.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/consumption.test.ts` — FAIL.
- [ ] **Step 3:** migration + `schema.ts` (`appointmentProducts`, `serviceProducts`, `stockMoves.appointmentId`).
- [ ] **Step 4: Run** — PASS; rodar também `tests/db/products.test.ts` (nada quebra).
- [ ] **Step 5: Commit** `feat(consumo): tabelas de consumo, receita e vínculo do estoque com o horário`.

### Task 2: Regras puras

**Files:** Create `src/features/consumption/rules.ts`; Test `tests/unit/consumption-rules.test.ts`.

**Interfaces — Produces:**
- `type UsedItem = { productId: string; qty: number; kind: "client" | "salon"; origin: "manual" | "recipe"; priceCents: number | null }`
- `recipeToItems(recipe: { productId; qty; kind }[], products: Map<string, { active: boolean; archived: boolean; priceCents: number | null }>): UsedItem[]` — descarta produto inativo/arquivado; `kind` "client" sem preço vira "salon" não: é descartado com a linha marcada (retorna só os válidos).
- `chargedTotal(items: UsedItem[]): number` (soma `qty × priceCents` só de `client`).
- `splitByKind(items): { client: UsedItem[]; salon: UsedItem[] }`
- `usedItemsDraft` (zod): `qty` int 1–99, `kind` enum, mensagem "Quantidade de 1 a 99".
- [ ] **Step 1: Failing tests:** `recipeToItems` descarta arquivado; cliente sem preço descartado; `chargedTotal([{client,2,4500},{salon,1,null}]) === 9000`; `usedItemsDraft` recusa 0 e 100 com a mensagem.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(consumo): regras puras de receita e total cobrado`.

### Task 3: Confirmar e desfazer consumo (Salão baixa)

**Files:** Create `src/features/consumption/core.ts`; Test `tests/db/consumption.test.ts`.

**Interfaces — Consumes:** `addStockMove` (`products/core.ts`, `kind 'internal_use'`, ganhar `appointmentId?: string`), Task 1–2. **Produces:**
- `confirmConsumption(tx, input: { tenantId; appointmentId; items: UsedItem[]; createdBy: string }): Promise<{ debited: number; pendingClient: number }>` — em `lockTenant`: grava `appointment_products`; para `salon`, `internal_use` negativo com `reason` "Atendimento <cliente> · <serviço>", `created_by`, `appointment_id`, e `state='debited'`; para `client`, `state='pending'` (a conta/link entram na Task 6). Rodar de novo com os mesmos itens não baixa de novo (ON CONFLICT DO NOTHING no índice da Task 1).
- `undoConsumption(tx, tenantId, appointmentId, createdBy): Promise<number>` — anula cada `internal_use` do horário com `reverses_id`; `state='cancelled'`.
- [ ] **Step 1: Failing db tests:** `"concluir baixa o Salão e guarda quem lançou"` (estoque −1, `created_by`); `"confirmar duas vezes baixa uma"`; `"desfazer devolve uma vez"`; `"duas confirmações simultâneas: estoque −1"`.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(consumo): baixar uso do salão ao concluir, idempotente`.

### Task 4: Folha Concluir com "Produtos usados" e extrato com autor

**Files:** Create `consumption/actions.ts`, `ui/UsedProductsSection.tsx`; Modify `AppointmentCard.tsx`, `appointments/actions.ts`, `products/core.ts` (`stockHistory` devolve `createdByName`, `appointmentLabel`), `StockMoveSheet.tsx`; Test `tests/e2e/consumo.spec.ts`.

**Interfaces — Produces:** `concludeWithProductsAction(input: { appointmentId: string; items: UsedItem[] }): Promise<ActionResult<{ debited: number }>>` — valida com `usedItemsDraft`, chama `confirmConsumption` e depois `setStatus(tx, id, "done", …, createdBy)` na mesma transação; revalida `/agenda`, `/produtos`.
- [ ] **Step 1: Failing e2e:** concluir horário com receita marcada baixa o Balm; trocar quantidade para 2 baixa 2; "Concluir sem produtos" não grava nada; extrato do produto mostra "Lucas · Ana Souza, Corte + Barba"; erro de estoque zerado só avisa.
- [ ] **Step 2–4:** FAIL → implementar (seção com chips, alternador Cliente/Salão, "+ Adicionar produto" reutilizando a busca de `ProductsPage`) → PASS; `pnpm typecheck && pnpm lint`; screenshots 390 px e 1440 px.
- [ ] **Step 5: Commit** `feat(consumo): produtos usados na folha de concluir e autor no extrato`.

### Task 5: Receita do serviço

**Files:** Create `ui/RecipeSection.tsx`; Modify `consumption/core.ts` (`getRecipe`, `saveRecipe`), `consumption/actions.ts`, `services/ServiceForm.tsx`; Test `tests/db/consumption.test.ts`, `tests/e2e/consumo.spec.ts`.

**Interfaces — Produces:** `getRecipe(tx, serviceId): Promise<{ productId; name; qty; kind }[]>`; `saveRecipe(tx, tenantId, serviceId, rows: { productId; qty; kind }[]): Promise<void>` (substitui a receita; só dono/gerente); `saveRecipeAction`. A folha de concluir (Task 4) passa a chamar `getRecipe` + `recipeToItems` para pré-marcar.
- [ ] **Step 1: Failing tests:** `saveRecipe` substitui sem duplicar; produto arquivado sai da pré-marcação; profissional comum recebe `NOT_ALLOWED` ao salvar; e2e: serviço com receita abre a folha com o chip marcado.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(consumo): receita do serviço pré-marca produtos ao concluir`.

### Task 6: Cliente na conta e no link do restante (depende da Parte 2)

**Files:** Modify `payments/charges.ts` (`balanceDue`), `payments/balance-text.ts`, `payments/pay-page.ts`, `consumption/core.ts`, `tabs/pay.ts`; Tests `tests/db/consumption.test.ts`, `tests/unit/balance-text.test.ts`.

**Interfaces — Consumes:** `loadTab`, `addProductLine`, `payTab` (Parte 2). **Produces:** `confirmConsumption` passa a chamar `addProductLine` para itens `client` (estado `charged`); `balanceDue` soma `chargedProducts(tx, appointmentId)`; `balanceText` lista as linhas (formato da prancha); `payTab` fechando a conta marca `appointment_products.state='charged'` e grava `sale` com `appointment_id`.
- [ ] **Step 1: Failing tests:** `"link do restante soma o produto cobrado"` (70 + 45 = 115); `"mensagem lista Corte, Pomada e Total"`; `"pagar a conta baixa o produto Cliente uma vez"`; `"horário sem produto cobrado mantém o link como hoje"` (regressão).
- [ ] **Step 2–4:** FAIL → implementar → PASS; rodar `tests/db/payments-*.test.ts` inteiros.
- [ ] **Step 5: Commit** `feat(consumo): produto do cliente soma ao link do restante e baixa ao pagar`.

### Task 7: Registrar pagamento e custo do consumo

**Files:** Modify `AppointmentCard.tsx` (botão "Registrar pagamento"), `tabs/actions.ts`, `finance/summary.ts`; Tests `tests/e2e/consumo.spec.ts`, `tests/db/consumption.test.ts`.

**Interfaces — Produces:** botão chama `payTabAction` (Parte 2) com dinheiro/Pix/cartão; `consumptionCostByService(tx, [from, to]): Promise<{ serviceId; costCents }[]>` (custo do Salão = `unit_cost_cents × qty` dos `internal_use` com `appointment_id`).
- [ ] **Step 1: Failing tests:** e2e "registrar pagamento no dinheiro fecha a conta e baixa a Pomada"; db `consumptionCostByService` soma só Salão do período.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck + lint.
- [ ] **Step 5:** atualizar fichas `docs/modulos/produtos.md`, `agenda.md`, `financeiro.md`; `graphify update .`. **Commit** `feat(consumo): registrar pagamento e custo do consumo por serviço`. Abrir PR "Consumo de produtos (parte 2b)".

---

## Auto-revisão

- Cobertura do spec: 5.1→T1/T3, 5.2→T5, 5.3→T4, 5.4→T6/T7, 5.5→T4/T7, 5.6 (permissão da receita)→T5. Entregas do spec (1–5) = T1–T7.
- Tipos: `UsedItem`, `confirmConsumption`, `getRecipe`/`saveRecipe` usados com as mesmas assinaturas nas tasks seguintes.
- Proporção: plano mais curto que o spec de código a escrever; corpos ficam com quem constrói.
