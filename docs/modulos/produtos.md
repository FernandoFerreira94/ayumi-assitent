# Produtos

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o controle do que o estabelecimento vende e usa: cadastra o produto, registra o que chegou, o que usou e o que perdeu, avisa quando está acabando e, ao concluir um atendimento, pode baixar do estoque os produtos usados. A venda pela conta da cliente ainda não existe.


**Finalidade:** catálogo do que o estabelecimento vende (revenda) e usa no atendimento (uso no salão), com estoque por extrato (entrada de mercadoria, uso, perda, contagem). Menu > Gestão > Produtos. Spec: `docs/superpowers/specs/2026-12-04-produtos-vendas-design.md`. Parte 1 (04/12) = catálogo e estoque; Parte 2 = vendas (conta do cliente, aba Vendas, "Vendido no mês" e "Lucro bruto").

## Arquivos
- `features/products/rules.ts` (puro): `valueInStock` (Σ estoque × custo, ignora estoque ≤ 0 e custo vazio), `stockState` (ok/low/out/negative; sem mínimo nunca fica "low"), `marginPct` (sobre o preço), `countToMove`, `moveSign`, `expenseTooBig` (qty × custo ≥ `EXPENSE_LIMIT_CENTS` = 10.000.000), `productDraft`/`moveDraft` (zod; revenda exige preço), `suggestionsFor(segments)` (listas por segmento, sem repetir nome).
- `features/products/core.ts` (banco): `listProducts` (estoque = soma do extrato; vendidos no mês), `createProduct`/`updateProduct`/`archiveProduct`, `deleteProduct` (sem movimento apaga, com movimento arquiva), `addStockMove` (trava `blocks/core.lockTenant`; compra grava o custo no produto e, com `asExpense`, lança gasto "produtos" no Financeiro), `productHistory(tx, id, { limit })` (limite na consulta). `toCents` lança `InvalidMoneyError` com `field` price|cost.
- `features/products/actions.ts`: `saveProductAction`, `deleteProductAction`, `stockMoveAction` (compra com "Lançar como despesa" exige o custo de cada e total até R$ 99.999,99 → erro no campo `unitCost`; só aceita produto ativo, arquivado = NOT_FOUND), `addSuggestionsAction` (vários de uma vez; erro como `<índice>.price`), `productHistoryAction` (extrato ao abrir a folha, 30 linhas). Todas revalidam `/produtos` (a compra com despesa também `/financeiro`).
- UI em `features/products/ui/`: `ProductsPage.tsx` (3 números (4 no desktop, com Valor em estoque), abas Produtos · Estoque com `?aba=estoque`, chips Todos/Revenda/Uso no salão, selo de estoque), `ProductsTable.tsx` (tabela do desktop), `ProductSheet.tsx` (cadastro/edição, margem, histórico, "Chegou mercadoria", "Tirar do estoque", Excluir com `TypeToConfirmSheet`), `StockMoveSheet.tsx` ("Chegou mercadoria" = só Compra, soma; "Tirar do estoque" = Uso no salão / Perda ou vencido / Contei, só tira; quantidade com − +, custo de cada e chave "Lançar como despesa"), `SuggestionsSheet.tsx`. Tela: `app/(app)/produtos`.

## Dados
- `products` (nome 1–60, categoria opcional, `use_kind` sale/internal/both, preço obrigatório fora do uso interno, custo, `min_stock`, `active`/`archived_at`, `position`) e `stock_moves` (só inserção; `qty` com sinal, `kind`, `unit_cost_cents`, `expense_id`, `reverses_id`, `created_by`). Migration 0092. RLS por estúdio.
- Índices de `stock_moves`: `stock_moves_product` (tenant_id, product_id, occurred_at) e, nas FKs, parciais `stock_moves_expense` (tenant_id, expense_id) WHERE expense_id IS NOT NULL e `stock_moves_created_by` (created_by) WHERE created_by IS NOT NULL.
- Não há coluna de saldo: estoque = `sum(stock_moves.qty)`.

## Ligações
- **Usa:** finance (`insertExpense`, `monthRange`), blocks (`lockTenant`), salon (`Segment` nas sugestões), `lib/money`.
- **Financeiro:** compra com "Lançar como despesa" (padrão ligado) vira uma Despesa do dia na categoria padrão **Produtos** (`category: "produtos"`, nota "Compra: <produto>", valor = quantidade × custo de cada); o movimento guarda o `expense_id`. Limite: total até **R$ 99.999,99** (CHECK de `expenses.amount_cents`, 0014); acima disso a folha mostra "Despesa acima de R$ 99.999,99: lance em partes ou desligue a chave".
- **Usado por:** nav (item Produtos no grupo Gestão: `nav-items.ts` e `AppMenu.tsx`).

## Cadastro (06-07/12)
- O cadastro tem "Quantidade inicial (opcional)" (0–9999, campo `initialQty` em `saveProductAction`) e a categoria é um seletor das já usadas, com opção de criar nova ali mesmo (`ProductSheet`, #364). Vender (conta da cliente, aba Vendas, "Vendido no mês" e "Lucro bruto" com valores reais) segue **(planejado, não está no código)**: os dois números mostram R$ 0.

## Tela (Parte 1)
- Topo: **Vendido no mês** e **Lucro bruto** mostram R$ 0 até a Parte 2; **Estoque baixo** = produtos em low/out/negative.
- Selo: verde ok, âmbar abaixo do mínimo, vermelho zerado ou negativo (`data-estado` no selo).
- Aba Estoque: "Precisa repor" em cima, depois todos, cada um com "Contei".
- Sem produto: "Começar com sugestões" (marca e põe o preço) ou "Cadastrar produto".
- Botão "Vender" e aba Vendas ficam para a Parte 2 (escondidos, não desabilitados).

## Tablet/desktop (04/12)
- `PageShell wide`. No `lg`: 4 números (entra **Valor em estoque (custo)** = `valueInStock`, `hidden lg:grid` no celular) e, na aba Produtos, `ProductsTable` no lugar da lista: Produto · Tipo · Estoque (selo) · Custo · Preço · Margem · Vendidos no mês + botão "Chegou mercadoria" por linha. Tocar no nome abre a folha do produto.
- A tabela tem `overflow-x-auto` por segurança, mas cabe em 1024 px e 1440 px (e2e `largura.spec.ts` confere página e tabela sem rolagem). Aba Estoque igual ao celular.

## Card "Entrou de mercadoria" (10/12)
- Abaixo dos números de cima (só com produto cadastrado): custo das compras do mês (sem lucro) com barras por semana (1–7, 8–14, 15–21, 22+), "Usado no salão" (custo líquido de `internal_use`), "Parado no estoque" (só celular; no desktop vira "Perdas do mês") e "Lucro na revenda" (média de `marginPct` dos produtos de revenda com preço e custo). Perdas aparecem como linha só se houver. "Ver compras" abre a folha com as compras do mês e o valor de venda.
- Código: `core.monthStock` (mês de Brasília; baixa sem custo usa o custo atual do produto), `rules.monthSummary` / `resaleMarginPct`, `ui/MonthCard.tsx`. Sem migration.

## Cuidados
- Entrada e saída não se cruzam (10/12): `stockSheetKinds("in"|"out")` em `rules.ts`. "Contei" da folha só abaixa (máximo = estoque atual); o servidor manda `lowerOnly` e `countToMove` lança `CountAboveStockError` → erro no campo `qty`. A contagem do cadastro (quantidade inicial) continua livre.
- Campos da folha são controlados e as escolhas são botões `role=radio`/`checkbox`: o `<form action>` do React reinicia os campos nativos depois de enviar.
- Dinheiro em centavos; campos R$ com `maskMoney`.
- Testes: `tests/unit/products-rules.test.ts`, `tests/db/products.test.ts`, e2e `tests/e2e/produtos.spec.ts` (celular, inclui 390 px sem rolagem) e `tests/e2e/largura.spec.ts` (tabela no tablet/desktop).

## Consumo no atendimento (07/12, migration 0114)
- **Dados:** `appointment_products` (o que foi usado num horário: `kind` client/salon, `origin` manual/recipe, `state` pending/debited/charged/cancelled, `created_by`; sem DELETE, desfazer = `cancelled`), `service_products` (receita do serviço, uma linha por produto) e `stock_moves.appointment_id` (liga a baixa ao horário). Função `stock_author_name(uid)` devolve só o nome de quem lançou, do estúdio da sessão (app_user não lê a tabela `user`).
- **Código:** `features/consumption/` — `rules.ts` (receita → sugestão, total cobrado, `usedItemsDraft` 1–99), `core.ts` (`confirmConsumption`, `undoConsumption`, `getRecipe`, `saveRecipe` em `recipe-access.ts`), `conclude.ts` (`concludeWithProducts`: conclui e lança na mesma transação), `actions.ts`, `ui/UsedProductsSection.tsx` (folha "Concluir com produtos usados"), `ui/RecipeSection.tsx` (em Editar serviço).
- **Regras:** Salão baixa `internal_use` ao concluir (reason "Atendimento <cliente> · <serviço>", `created_by`, `appointment_id`); concluir de novo não baixa de novo (um lançamento ativo por horário/produto/tipo + `lockTenant`). Sair de concluído (reabrir, cancelar, faltou) estorna a baixa uma vez só (`setStatus` chama `undoConsumption`). Estoque zerado só avisa. Não há índice único em `stock_moves` por horário+produto: ele impediria lançar de novo depois de desfazer.
- **Cliente (cobrado)** fica desligado (`CLIENT_CHARGE_ENABLED = false` em `rules.ts`) até a Parte 2 (conta e link do restante).
- Extrato do produto (`productHistory`) mostra autor e motivo. Receita: só o dono (`memberships.role = 'owner'`) edita; é sugestão, nunca lança sozinha.
- Testes: `tests/unit/consumption-rules.test.ts`, `tests/db/consumption.test.ts`.
