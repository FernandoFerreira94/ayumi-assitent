# Produtos, estoque e conta do atendimento — Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** catálogo de produtos com estoque por movimentos e a "conta" que cobra serviço + produto de uma vez, repartindo o pagamento por linha (Parte 1 e Parte 2 de 5).

**Architecture:** módulo novo `src/features/products/` (catálogo, estoque) e `src/features/tabs/` (conta). Estoque e dinheiro são extratos imutáveis (`stock_moves`, `client_ledger`); saldo é sempre soma. Pagamento da conta grava uma linha de `payment` por horário (com `appointment_id`, para o que já existe seguir funcionando) e uma para os produtos (com `tab_payment_id`).

**Tech Stack:** Next.js (App Router, server actions), Drizzle + Postgres (RLS `tenant_isolation`), zod, vitest (unit + db em Postgres `_test`), Playwright.

**Spec:** `/mnt/project-files/produtos/2026-12-04-produtos-vendas-design.md` (copiar para `docs/superpowers/specs/` no 1º PR). Ler as seções 3, 6 e 6.8–6.10 antes de cada task.

**Escopo deste arquivo:** Parte 1 (catálogo + estoque) e Parte 2 (conta + pagamento manual). As Partes 3–5 viram planos próprios quando a anterior estiver na main (ver fim do arquivo).

## Global Constraints

- Trabalho **no PC** (worktree em `Projetos\`, branch nova a partir da main atualizada); testes de banco só em `DATABASE_URL` de Postgres `_test` (docker `bubbly-pg-test` porta 55432). `.env.local` = produção: nunca usar.
- Migrations: **0092** (produtos) e **0093** (conta). Antes de criar, `ls src/db/migrations | tail` na main: se 0092 já existir, usar o próximo livre. Idempotentes (`IF NOT EXISTS`), sem apagar dados, comentário de rollback no topo.
- Toda tabela nova: `tenant_id` + FK composta `(tenant_id, id)` nas referências, `ENABLE`/`FORCE ROW LEVEL SECURITY`, policy `tenant_isolation` igual às existentes, GRANT mínimo a `app_user`.
- Extratos (`stock_moves`, `client_ledger`, `tab_payments`): só SELECT/INSERT; gatilho que recusa UPDATE/DELETE (copiar `client_ledger_no_change` da 0049). Correção = linha com `reverses_id`.
- Dinheiro em centavos (`integer`); taxa em pontos-base (`bp`, 1% = 100).
- Toda escrita de estoque ou dinheiro dentro de `lockTenant(tx, tenantId)` (`features/blocks/core.ts`).
- UI: ação sempre em folha (`components/ui/AdaptiveSheet.tsx`), nunca página; campos R$ com `maskMoney` (`lib/money.ts`); fonte ≥ 16 px; números importantes grandes e coloridos; ícone com fundo cheio; toast Sonner no topo; loading, erro e sucesso visíveis.
- Textos neutros ("o cliente"); termos: Estabelecimento, Financeiro, Despesa, "responsável", grupo de menu "Gestão".
- Ação de servidor no padrão de `features/finance/actions.ts`: `requireTenant()`, zod, `withTenant`, `ok`/`fail` de `lib/errors`, `revalidatePath`.
- Ao terminar cada Parte: atualizar `docs/modulos/` (ficha nova `produtos.md`, README e matriz) e o graphify (`graphify update .`).
- Commits em português, um por step "Commit".

## Review Focus

1. **Arredondamento da divisão:** pagamento de R$ 100,00 repartido em 3 linhas tem que somar exatamente 10000 centavos no extrato (nada some nem sobra).
2. **Dois aparelhos fechando a mesma conta** (ou vendendo o último produto) ao mesmo tempo: uma passa, a outra recebe erro claro; nunca pagamento em dobro.
3. **Horário com sinal ou pacote já pago:** a linha de serviço cobra só o que falta; se não falta nada, a linha não aparece e a conta pode ser só de produto.
4. **Crédito do cliente maior que a conta:** usa só o valor da conta e o resto do crédito continua.
5. **Venda sem cliente:** grava no extrato sem `client_id`, entra no caixa e no Financeiro, e não aparece no crédito de ninguém.

---

# PARTE 1 — Catálogo e estoque

## Mapa de arquivos

- Create `src/db/migrations/0092_products.sql` — tabelas `products`, `stock_moves`.
- Modify `src/db/schema.ts` — `products`, `stockMoves`.
- Create `src/features/products/rules.ts` — regras puras (estoque, margem, rascunhos, sugestões).
- Create `src/features/products/core.ts` — leitura/escrita no banco.
- Create `src/features/products/actions.ts` — ações de servidor.
- Create `src/features/products/ui/` — `ProductsPage.tsx`, `ProductSheet.tsx`, `StockMoveSheet.tsx`, `SuggestionsSheet.tsx`, `ProductsTable.tsx` (desktop).
- Create `src/app/(app)/produtos/page.tsx` e `loading.tsx`.
- Modify `src/components/nav/nav-items.ts` — item Produtos no grupo `negocio`, depois de Pagamentos (ícone novo `produtos` em `components/ui/Icon.tsx`, desenho de caixa).
- Tests: `tests/unit/products-rules.test.ts`, `tests/db/products.test.ts`, `tests/e2e/produtos.spec.ts`.
- Docs: `docs/modulos/produtos.md`, `docs/modulos/README.md`.

### Task 1.1: Banco de produtos e estoque

**Files:** Create `src/db/migrations/0092_products.sql`; Modify `src/db/schema.ts`; Test `tests/db/products.test.ts`.

**Interfaces:**
- Produces: tabelas `products(id, tenant_id, name, category, use_kind, price_cents, cost_cents, min_stock, active, archived_at, position, created_at, updated_at)` e `stock_moves(id, tenant_id, product_id, kind, qty, unit_cost_cents, tab_line_ref, expense_id, reverses_id, reason, created_by, occurred_at, created_at)`; Drizzle `products`, `stockMoves`.
- Regras SQL: `name` 1–60; `category` NULL ou 1–24; `use_kind IN ('sale','internal','both')` padrão `'sale'`; `price_cents` NULL ou 0–9999999 (obrigatório se `use_kind <> 'internal'`); `cost_cents` NULL ou ≥ 0; `min_stock` NULL ou ≥ 0; `stock_moves.kind IN ('purchase','sale','internal_use','loss','count','return')`; `qty <> 0`; `reverses_id UNIQUE`; `tab_line_ref text NULL` (preenchido na Parte 2); índice `(tenant_id, product_id, occurred_at)`; gatilho `stock_moves_no_change`; GRANT `products` SELECT/INSERT/UPDATE/DELETE, `stock_moves` SELECT/INSERT.

- [ ] **Step 1: Write the failing test** `tests/db/products.test.ts` (padrão de `tests/db/expenses.test.ts`: `truncate tenants cascade`, estúdios A e B):
  - `"produto de A não aparece para B"`: insere em A via `withTenant`, `select` em B retorna 0 linhas.
  - `"extrato de estoque não aceita UPDATE nem DELETE"`: `update stock_moves set qty = 5` e `delete from stock_moves` como `app_user` lançam erro.
  - `"produto de revenda exige preço"`: insert com `use_kind='sale'` e `price_cents null` lança erro; com `use_kind='internal'` passa.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/products.test.ts` — Expected: FAIL (`relation "products" does not exist`).
- [ ] **Step 3: Write `0092_products.sql` e o schema Drizzle** seguindo 0049/0072 (RLS, FKs compostas, gatilho).
- [ ] **Step 4: Run** o runner de migrations do repo (ver `package.json`/`tests/setup.ts`) no banco `_test` e o teste — Expected: PASS.
- [ ] **Step 5: Commit** `feat(produtos): tabelas de produtos e extrato de estoque (0092)`.

### Task 1.2: Regras puras

**Files:** Create `src/features/products/rules.ts`; Test `tests/unit/products-rules.test.ts`.

**Interfaces:**
- Produces:
  - `type StockKind = "purchase" | "sale" | "internal_use" | "loss" | "count" | "return"`
  - `stockLevel(moves: { qty: number }[]): number`
  - `stockState(level: number, min: number | null): "ok" | "low" | "out" | "negative"` (low = `level <= min` e > 0; out = 0; negative < 0; sem mínimo só out/negative/ok)
  - `marginPct(priceCents: number | null, costCents: number | null): number | null` (inteiro arredondado; null se faltar um dos dois ou preço 0)
  - `countToMove(current: number, counted: number): number | null` ("Contei 7" com 9 → −2; igual → null)
  - `moveSign(kind: StockKind, qty: number): number` (purchase/return positivos; sale/internal_use/loss negativos; count já vem com sinal)
  - `productDraft` (zod) e `moveDraft` (zod): `qty` inteiro 1–9999; `unitCost` texto em reais opcional; `asExpense` boolean.
  - `suggestionsFor(segments: readonly string[]): { name: string; category: string; useKind: "sale" | "internal" | "both" }[]` — `barbeiro` → Pomada modeladora, Óleo para barba, Balm para barba, Creme de barbear, Pós-barba, Shampoo, Spray texturizador, Colônia, Água, Refrigerante, Café; `nail_designer` → Esmalte, Top coat, Base fortalecedora, Óleo de cutícula, Removedor; `cabeleireiro|colorista|trancista` → Shampoo, Condicionador, Máscara de hidratação, Óleo capilar, Finalizador, Leave-in; demais → Kit presente, Hidratante, Água. Sem repetidos quando há vários segmentos.
- [ ] **Step 1: Write the failing test** com casos: `stockLevel([{qty:10},{qty:-3}]) === 7`; `stockState(2, 3) === "low"`, `stockState(0, 3) === "out"`, `stockState(-1, null) === "negative"`, `stockState(5, null) === "ok"`; `marginPct(8900, 4100) === 54`, `marginPct(8900, null) === null`; `countToMove(9, 7) === -2`, `countToMove(7, 7) === null`; `suggestionsFor(["barbeiro"])` contém "Pomada modeladora"; `suggestionsFor(["barbeiro","cabeleireiro"])` sem nomes repetidos.
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/products-rules.test.ts` — Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement** as funções acima em `rules.ts` (puro, sem import de banco).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(produtos): regras de estoque, margem e sugestões por segmento`.

### Task 1.3: Leitura e escrita no banco

**Files:** Create `src/features/products/core.ts`; Test `tests/db/products.test.ts` (acrescentar).

**Interfaces:**
- Consumes: Task 1.1 (tabelas), 1.2 (`moveSign`, `countToMove`), `lockTenant`, `insertExpense`/`expenseInput` (`features/finance/expenses.ts`, categoria `"produtos"`).
- Produces:
  - `type ProductRow = { id; name; category: string | null; useKind; priceCents: number | null; costCents: number | null; minStock: number | null; stock: number; soldThisMonth: number; active: boolean }`
  - `listProducts(tx: Tx, opts?: { includeArchived?: boolean }): Promise<ProductRow[]>` (estoque por `sum(qty)`; vendidos no mês por `kind='sale'` no mês de Brasília via `finance/period`)
  - `createProduct(tx, tenantId, draft): Promise<string>`; `updateProduct(tx, id, draft): Promise<boolean>`; `archiveProduct(tx, id): Promise<boolean>`; `deleteProduct(tx, id): Promise<"deleted" | "archived">` (sem movimentos → DELETE; com movimentos → arquiva)
  - `addStockMove(tx, input: { tenantId; productId; kind: StockKind; qty: number; unitCostCents?: number | null; asExpense?: boolean; counted?: number; reason?: string | null; createdBy?: string | null; occurredAt?: Date }): Promise<{ moveId: string | null; expenseId: string | null }>` — chama `lockTenant`; `count` usa `counted` e grava a diferença (nada se igual); `purchase` com `unitCostCents` atualiza `products.cost_cents`; com `asExpense` lança despesa "Produtos" de `qty × unitCost` com nota "Compra: <nome>" e guarda `expense_id`.
  - `productHistory(tx, productId): Promise<{ kind; qty; occurredAt; reason }[]>` (mais novo primeiro, sem as anuladas)
- [ ] **Step 1: Write the failing tests:** `"compra soma ao estoque e lança despesa quando pedido"` (compra 12 a R$ 32 com `asExpense` → `listProducts` stock 12, despesa de 38400 na categoria `produtos`, `cost_cents` 3200); `"contagem grava só a diferença"` (estoque 9, contei 7 → um movimento −2; contei 7 de novo → nenhum); `"excluir produto com movimento arquiva"`; `"perda e uso no salão tiram do estoque"`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `core.ts` com as assinaturas acima.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(produtos): catálogo e movimentos de estoque no banco`.

### Task 1.4: Página Produtos (celular)

**Files:** Create `src/features/products/actions.ts`, `ui/ProductsPage.tsx`, `ui/ProductSheet.tsx`, `ui/StockMoveSheet.tsx`, `ui/SuggestionsSheet.tsx`, `src/app/(app)/produtos/page.tsx`, `loading.tsx`; Modify `components/nav/nav-items.ts`, `components/ui/Icon.tsx`; Test `tests/e2e/produtos.spec.ts`.

**Interfaces:**
- Consumes: Task 1.3.
- Produces ações: `saveProductAction(prev, fd)`, `deleteProductAction(prev, fd)`, `stockMoveAction(prev, fd)`, `addSuggestionsAction(prev, fd)` (cria vários de uma vez; preço obrigatório para revenda), todas revalidam `/produtos`.
- Tela (prancha `Projetos\bubbly\prancha-produtos.html`, telas 1 e 4): `PageShell back`, título "Produtos"; topo com 3 números (Vendido no mês, Lucro bruto — nesta Parte mostram R$ 0 até a Parte 2, Estoque baixo = quantidade em `low|out|negative`); abas **Produtos · Estoque** (Vendas entra na Parte 2) com `?aba=`; chips Todos / Revenda / Uso no salão; linha com ícone cheio, nome, "R$ preço · custo R$" e selo de estoque (verde ok, âmbar low, vermelho out/negative). Tocar abre `ProductSheet` (editar, histórico, "Chegou mercadoria", Excluir com `TypeToConfirmSheet`). Aba Estoque: só os `low|out|negative` em cima, depois todos com botão "Contei". Sem produto: estado vazio com "Começar com sugestões" (`SuggestionsSheet`, marca e põe preço) e "Cadastrar produto".
- `StockMoveSheet`: chips Compra / Uso no salão / Perda / Contei; quantidade com − +; custo de cada (só Compra); chave "Lançar como despesa" (ligada por padrão, mostra "Financeiro > Produtos · R$ total"); botão "Somar N ao estoque" / "Tirar N do estoque" / "Ajustar para N".
- [ ] **Step 1: Write the failing e2e** `produtos.spec.ts`: entra, abre Produtos pelo menu, "Começar com sugestões" (segmento do teste), cria "Pomada" R$ 45,00; "Chegou mercadoria" 5 a R$ 18,00 com despesa ligada → selo "5 un." e despesa visível no Financeiro do mês; "Contei" 3 → selo "3 un."; com mínimo 3 → selo âmbar e número "Estoque baixo" = 1.
- [ ] **Step 2: Run** `pnpm playwright test tests/e2e/produtos.spec.ts --trace off` — Expected: FAIL.
- [ ] **Step 3: Implement** ações, telas e item de menu.
- [ ] **Step 4: Run** e2e + `pnpm typecheck` + `pnpm lint` — Expected: PASS, sem erros.
- [ ] **Step 5: Commit** `feat(produtos): página Produtos com estoque, sugestões e entrada de mercadoria`.

### Task 1.5: Desktop e documentação da Parte 1

**Files:** Create `ui/ProductsTable.tsx`, `docs/modulos/produtos.md`; Modify `ProductsPage.tsx`, `docs/modulos/README.md`, `docs/modulos/financeiro.md` (compra vira despesa Produtos).
- No `lg`: `PageShell wide`, 4 números (inclui "Valor em estoque (custo)" = Σ estoque>0 × custo) e tabela Produto · Tipo · Estoque · Custo · Preço · Margem · Vendidos no mês; botões "Chegou mercadoria" e "Vender" (Vender desabilitado com dica "chega na próxima atualização" até a Parte 2 — ou escondido; escolher escondido).
- [ ] **Step 1:** teste unit `valueInStock(rows)` em `rules.ts` (ignora estoque ≤ 0 e custo nulo) — FAIL → implementar → PASS.
- [ ] **Step 2:** tabela desktop; conferir em 1440 px e 390 px sem rolagem horizontal (screenshot Playwright).
- [ ] **Step 3:** ficha `produtos.md` (finalidade, tabelas, regras, ligações) + linha no README e na matriz.
- [ ] **Step 4: Commit** `feat(produtos): tabela no desktop e ficha do módulo`. Abrir PR "Produtos: catálogo e estoque (parte 1/5)".

---

# PARTE 2 — Conta do atendimento e pagamento manual

## Mapa de arquivos

- Create `src/db/migrations/0093_tabs.sql`; Modify `src/db/schema.ts` (`tabs`, `tabLines`, `tabPayments`, `clientLedger.tabPaymentId`, `clientLedger.clientId` opcional, colunas de taxa em `tenants`).
- Create `src/features/tabs/rules.ts` (puro), `core.ts`, `pay.ts`, `actions.ts`, `ui/CloseTabSheet.tsx`, `ui/SellSheet.tsx`, `ui/JoinTabSheet.tsx`, `ui/CardFeesForm.tsx`, `ui/SalesList.tsx`.
- Modify `features/appointments/AppointmentCard.tsx` (botão "Fechar conta" nas ações), `features/clients` ficha (botão "Vender", compras no histórico), `features/payments/statement-rules.ts` + `statement.ts` (origem `tab`/`counter`), `features/finance/summary.ts` (Serviços · Produtos), `features/wallet/rules.ts` (`walletEffect` ignora linha com `tab_payment_id` sem `appointment_id`, como pacote), página Produtos (aba Vendas e números reais), Pagamentos > Configurar (Taxas da maquininha).
- Tests: `tests/unit/tabs-rules.test.ts`, `tests/db/tabs.test.ts`, `tests/e2e/conta.spec.ts`.

### Task 2.1: Banco da conta

**Files:** Create `0093_tabs.sql`; Modify `schema.ts`; Test `tests/db/tabs.test.ts`.

**Interfaces — Produces:**
- `tabs(id, tenant_id, payer_client_id NULL, status 'open'|'paid'|'cancelled' DEFAULT 'open', created_by, created_at, paid_at)`.
- `tab_lines(id, tenant_id, tab_id, position smallint, kind 'service'|'product', appointment_id NULL, client_id NULL, product_id NULL, name text, unit_cents, qty int > 0, discount_cents ≥ 0, amount_cents ≥ 0, cost_cents NULL)` com CHECK `kind='service' ⇒ appointment_id NOT NULL` e `kind='product' ⇒ product_id NOT NULL`; GRANT SELECT/INSERT/UPDATE/DELETE (linhas mudam enquanto a conta está aberta; a ação confere `status='open'`).
- `tab_payments(id, tenant_id, tab_id, method 'dinheiro'|'pix'|'cartao'|'credito'|'maquininha'|'link', card_kind 'debit'|'credit'|'credit_installments' NULL, installments smallint NULL, amount_cents > 0, fee_cents ≥ 0, external_id text UNIQUE NULL, reverses_id UNIQUE NULL, created_by, occurred_at)`; só SELECT/INSERT + gatilho.
- `client_ledger`: `ADD COLUMN tab_payment_id uuid NULL` (FK composta); `ALTER client_id DROP NOT NULL`; `CHECK (client_id IS NOT NULL OR tab_payment_id IS NOT NULL)`; índice parcial em `tab_payment_id`.
- `tenants`: `fee_debit_bp`, `fee_credit_bp`, `fee_installments_bp`, `fee_pix_bp` (int NULL, 0–2000), `installments_paid_by text NOT NULL DEFAULT 'client' CHECK IN ('client','salon')`.
- [ ] **Step 1: Write failing db tests:** `"extrato aceita venda sem cliente só com pagamento de conta"` (insert `payment` sem `client_id` e sem `tab_payment_id` falha; com `tab_payment_id` passa); `"tab_payments não aceita UPDATE"`; `"conta de A invisível para B"`.
- [ ] **Step 2: Run** — FAIL. **Step 3:** migration + schema. **Step 4:** Run — PASS (rodar também `tests/db/wallet.test.ts` e `payments-*.test.ts`: nada pode quebrar com `client_id` opcional).
- [ ] **Step 5: Commit** `feat(conta): tabelas da conta, pagamentos da conta e taxa do estabelecimento (0093)`.

### Task 2.2: Regras puras da conta

**Files:** Create `src/features/tabs/rules.ts`; Test `tests/unit/tabs-rules.test.ts`.

**Interfaces — Produces:**
- `type Line = { id: string; kind: "service" | "product"; amountCents: number; appointmentId?: string; clientId?: string | null; productId?: string; costCents?: number | null; qty: number }`
- `lineAmount(unitCents: number, qty: number, discountCents: number): number` (nunca < 0)
- `tabTotal(lines: Line[]): number`; `remaining(total: number, paid: number[]): number`
- `allocate(amountCents: number, lines: Line[], alreadyCovered: Record<string, number>): Record<string, number>` — reparte entre as linhas o que ainda falta de cada uma, proporcional ao que falta, **maior resto** para fechar os centavos; nunca passa do que falta da linha. Ex.: 10000 em três linhas de 3333/3333/3334 → soma 10000.
- `feeFor(input: { method; cardKind?: "debit" | "credit" | "credit_installments"; amountCents: number; rates: { debitBp; creditBp; installmentsBp; pixBp }; installmentsPaidBy: "client" | "salon" }): number` — dinheiro/crédito do cliente = 0; parcelado com `client` = 0 (juros do cliente); arredonda para cima.
- `creditDefault(balanceCents: number, totalCents: number): number` (= min; crédito vem marcado por padrão).
- `productProfit(line: Line, feeShareCents: number): number | null` (preço − custo×qtd − taxa; null sem custo).
- [ ] **Step 1: Failing tests** com: `allocate(10000, três linhas de 3333/3333/3334, {})` soma 10000 e nenhuma passa do valor; `allocate(5000, [serviço 14000, produto 8900], {})` proporcional (3057/1943 pelo maior resto, soma 5000); com `alreadyCovered` da linha cheia ela recebe 0; `feeFor` crédito 3,49% de 22900 = 800 (arredondado para cima: 799,21 → 800); parcelado com `client` = 0; `creditDefault(4000, 22900) === 4000`, `creditDefault(30000, 22900) === 22900`.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(conta): divisão do pagamento por linha, taxa e crédito`.

### Task 2.3: Abrir conta, linhas e conta conjunta

**Files:** Create `src/features/tabs/core.ts`; Test `tests/db/tabs.test.ts`.

**Interfaces:**
- Consumes: `appointmentPaidCents` (`wallet/core.ts`), `clientBalance`, Parte 1 (`products`).
- Produces:
  - `openTabForAppointment(tx, tenantId, appointmentId, createdBy): Promise<string>` — se o horário já está numa conta aberta, devolve ela; senão cria com `payer_client_id` = cliente do horário e uma linha `service` por horário **do mesmo cliente no mesmo dia** ainda não pago e não cancelado/faltou, `amount_cents` = preço do atendimento − `appointmentPaidCents`; linhas com 0 não entram.
  - `openCounterTab(tx, tenantId, clientId: string | null, createdBy): Promise<string>`
  - `addProductLine(tx, tabId, { productId, qty, discountCents }): Promise<string>` (copia nome, preço, custo)
  - `setLineQty`, `removeLine(tx, lineId)`
  - `joinableAppointments(tx, tabId): Promise<{ appointmentId; clientName; label; amountCents }[]>` — horários de hoje, de outros clientes, com algo a pagar e fora de conta aberta.
  - `joinAppointment(tx, tabId, appointmentId)` / `separateClient(tx, tabId, clientId)` (só conta `open`; não remove o pagador)
  - `loadTab(tx, tabId): Promise<{ id; status; payer: { id; name } | null; groups: { clientId; clientName; lines: Line[] }[]; totalCents; paidCents; remainingCents; creditAvailableCents }>`
- [ ] **Step 1: Failing tests:** `"conta do horário com sinal cobra só o que falta"` (serviço 20000, sinal 6000 → linha 14000); `"junta os horários do mesmo cliente no dia"`; `"horário já numa conta aberta reusa a conta"`; `"juntar outra cliente traz as linhas dela agrupadas"`; `"separar tira as linhas da outra cliente"`.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(conta): abrir conta do atendimento, produtos e conta conjunta`.

### Task 2.4: Pagar a conta (manual) e baixa de estoque

**Files:** Create `src/features/tabs/pay.ts`; Test `tests/db/tabs.test.ts`.

**Interfaces:**
- Consumes: 2.2 (`allocate`, `feeFor`), 2.3 (`loadTab`), `recordPayment` (`wallet/core.ts`, ganhar parâmetro opcional `tabPaymentId` e aceitar `clientId: string | null`), `addStockMove` (Parte 1, `kind 'sale'`, `tab_line_ref` = id da linha).
- Produces: `payTab(tx, input: { tenantId; tabId; method: "dinheiro" | "pix" | "cartao" | "credito"; amountCents: number; cardKind?; installments?; useCreditCents: number; createdBy; externalId?: string }): Promise<{ status: "paid" | "partial"; remainingCents: number; feeCents: number }>` — dentro de `lockTenant`:
  1. recarrega a conta (`open`, senão erro `TAB_NOT_OPEN`); `amountCents + useCreditCents` ≤ falta (senão `VALIDATION`).
  2. crédito: `useCredit` do pagador até `useCreditCents`, aplicado primeiro nas linhas de serviço do pagador (`credit_use` com `appointment_id`), resto nos produtos (`credit_use` com `tab_payment_id`).
  3. grava `tab_payments` (taxa = `feeFor` com as taxas do `tenants`).
  4. `allocate` o valor entre as linhas; para cada horário, `recordPayment` com `appointment_id` e o `client_id` dele; para os produtos, um `recordPayment` com `tab_payment_id` e `client_id` = pagador ou null. `externalId` com sufixo por parte (`<id>:a:<appointmentId>`, `<id>:p`) quando vier.
  5. se falta 0: `status='paid'`, `paid_at`, e uma saída `sale` por linha de produto.
- Comportamento existente que precisa continuar: horário pago pela conta mostra pago no cartão; concluir não lança de novo (`AUTO_DONE_REASON` só grava o que falta).
- [ ] **Step 1: Failing tests:** `"conta paga no dinheiro reparte e entra no caixa"` (serviço 14000 + produto 8900 → `cashInRange` +22900, `appointmentPaidCents` +14000, estoque −1); `"crédito marcado por padrão abate antes"`; `"dois pagamentos: crédito + cartão fecham a conta"` com `feeCents` só no cartão; `"venda de balcão sem cliente"` (extrato sem `client_id`, saldo de crédito de ninguém muda); `"conta conjunta grava cada horário no cliente certo"`; `"pagar duas vezes ao mesmo tempo"` (duas transações em paralelo com o valor total → uma `paid`, outra `VALIDATION`/`TAB_NOT_OPEN`); `"concluir depois não cobra de novo"`.
- [ ] **Step 2–4:** FAIL → implementar → PASS; rodar também `tests/db/wallet.test.ts`, `auto-done.test.ts`, `payments-statement.test.ts`.
- [ ] **Step 5: Commit** `feat(conta): pagar a conta, repartir no extrato e baixar o estoque`.

### Task 2.5: Financeiro, Pagamentos e Produtos enxergam a venda

**Files:** Modify `finance/summary.ts`, `finance/insights.ts` (se preciso), `payments/statement-rules.ts`, `payments/statement.ts`, `wallet/rules.ts`, `products/core.ts` (números do topo); Tests `tests/unit/payments-statement.test.ts`, `tests/db/payments-statement.test.ts`, `tests/db/tabs.test.ts`.

**Interfaces — Produces:**
- `MoveSource` ganha `"tab"` (pagamento de conta com horário) e `"counter"` (balcão); rótulos "Conta" e "Venda no balcão".
- `productSales(tx, [from, to]): Promise<{ revenueCents; costCents; feeCents; profitCents; top: { name; qty; revenueCents }[] }>` em `products/core.ts` (receita = pagamentos com `tab_payment_id` sem `appointment_id` − anulações; custo = `cost_cents × qty` das linhas pagas; taxa = parte proporcional).
- Financeiro: Ganhos mostra "Serviços R$ X · Produtos R$ Y" (Ganhos de serviço continua = concluídos, D3); card "Produtos no mês".
- [ ] **Step 1: Failing tests:** `ledgerSource` de linha com `tab_payment_id` e sem horário = `"counter"`; `productSales` do mês com uma venda de 8900 e custo 4100, taxa 311 → lucro 4489; `walletEffect` ignora pagamento de produto.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5: Commit** `feat(conta): vendas no Financeiro, em Pagamentos e no topo de Produtos`.

### Task 2.6: Telas: Fechar conta, Vender, taxas

**Files:** Create `tabs/actions.ts`, `ui/CloseTabSheet.tsx`, `ui/SellSheet.tsx`, `ui/JoinTabSheet.tsx`, `ui/CardFeesForm.tsx`, `ui/SalesList.tsx`; Modify `AppointmentCard.tsx`, ficha do cliente, `ProductsPage.tsx` (aba Vendas, FAB "Vender"), Pagamentos > Configurar; Test `tests/e2e/conta.spec.ts`.

**Interfaces — Produces ações:** `openTabAction`, `addProductLineAction`, `removeLineAction`, `joinAppointmentAction`, `separateClientAction`, `payTabAction`, `saveCardFeesAction`; revalidam `/agenda`, `/produtos`, `/financeiro`, `/pagamentos`.

Tela (prancha telas 2 e 3, regras do design 6.2, 6.8–6.10):
- **Fechar conta** (ação do cartão do horário, nome exato "Fechar conta"): grupos por cliente; linhas de serviço ("Progressiva · sinal pago R$ 60 · falta R$ 140") e produto (− +); "+ Adicionar produto" (busca + grade); "+ Juntar com outra pessoa" (`JoinTabSheet`, até 4 pessoas na tela); linha **"Usar crédito do cliente R$ X"** com interruptor **ligado por padrão**; total "Falta pagar" grande roxo; chips Dinheiro / Pix / Cartão (débito, crédito, parcelado) ; botão "Receber R$ X". Maquininha e WhatsApp aparecem nas Partes 3–4.
- Resultado: toast "Conta paga · R$ 229,00" (ou "Recebido R$ X · falta R$ Y"); cartão do horário com selo "Pago" e "+ 1 produto".
- **Vender** (FAB em Produtos, botão na ficha): mesma folha sem horário; cliente opcional ("Sem cliente").
- **Taxas da maquininha** (Pagamentos > Configurar): débito %, crédito à vista %, crédito parcelado %, Pix %; "Quem paga os juros do parcelado" (Cliente — padrão / Estabelecimento); "Como funciona" com exemplo "Cartão de crédito R$ 229,00 · taxa 3,49% = R$ 8,00 · você recebe R$ 221,00".
- Aba **Vendas** em Produtos: lista do mês (`SalesList`) com total, cliente ou "Venda no balcão", forma.
- [ ] **Step 1: Failing e2e** `conta.spec.ts`: horário com sinal → "Fechar conta" mostra "falta R$ 140,00"; adiciona Pomada; crédito do cliente ligado abate; paga no Pix → toast "Conta paga"; Financeiro mostra Produtos R$ 45,00; estoque da Pomada −1; venda de balcão sem cliente aparece em Vendas como "Venda no balcão"; conta conjunta com 2 clientes paga uma vez e cada horário fica pago.
- [ ] **Step 2–4:** FAIL → implementar → PASS + `pnpm typecheck` + `pnpm lint`; screenshots 390 px e 1440 px.
- [ ] **Step 5:** atualizar `docs/modulos/produtos.md`, `carteira.md` (client_id opcional, `tab_payment_id`), `financeiro.md`, `agenda.md` (Fechar conta), README/matriz. **Commit** `feat(conta): Fechar conta, Vender e taxas da maquininha`. Abrir PR "Conta do atendimento e venda (parte 2/5)".

---

# Próximos planos (escritos quando a parte anterior estiver na main)

- **Parte 3 — Link da conta no WhatsApp:** `payments_online` ganha `tab_id` (CHECK um entre horário e conta); `/p/<token>` mostra a conta por linha; `applyProviderPayment` chama `payTab` com `externalId = mp:<order>`; recibo "Recebi R$ X" (liga/desliga em Ajustes > Mensagens) e push ao responsável. Sinal continua igual.
- **Parte 4 — Maquininha Point:** `payment_terminals` (id MP, nome, caixa/loja criados pelo Bubbly, padrão por profissional depois); Ajustes > Pagamentos > Maquininha (listar, nomear, modo PDV); guia "Confira seus ajustes" ao conectar o MP; `createPointOrder` no adaptador (type `point`, `terminal_id`, `default_type`, expiração 15 min, idempotência); tela de espera com Cancelar; "Point Balcão está cobrando…" (uma cobrança por Point); webhook `order` → `payTab`. Precisa de uma Point real para teste.
- **Parte 5 — Empresa (na `claude/empresa`):** `professionals.product_commission_pct`, `card_fee_mode ('salon'|'proportional'|'fixed')` + `card_fee_pct`, bloqueado para `bond='employee'`; comissão de produto e linha de taxa no fechamento do mês (`team/commission.ts`); permissões (dono/gerente cobram tudo, profissional os seus); aviso de recebido ao dono e ao profissional.
- **Depois:** estoque baixo no Painel e no push do bom-dia; cancelar conta paga e estorno no Mercado Pago.
