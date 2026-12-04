# Produtos

**Finalidade:** catálogo do que o estabelecimento vende (revenda) e usa no atendimento (uso no salão), com estoque por extrato (entrada de mercadoria, uso, perda, contagem). Menu > Gestão > Produtos. Spec: `docs/superpowers/specs/2026-12-04-produtos-vendas-design.md`. Parte 1 (04/12) = catálogo e estoque; Parte 2 = vendas (conta do cliente, aba Vendas, "Vendido no mês" e "Lucro bruto").

## Arquivos
- `features/products/rules.ts` (puro): `stockState` (ok/low/out/negative; sem mínimo nunca fica "low"), `marginPct` (sobre o preço), `countToMove`, `moveSign`, `productDraft`/`moveDraft` (zod; revenda exige preço), `suggestionsFor(segments)` (listas por segmento, sem repetir nome).
- `features/products/core.ts` (banco): `listProducts` (estoque = soma do extrato; vendidos no mês), `createProduct`/`updateProduct`/`archiveProduct`, `deleteProduct` (sem movimento apaga, com movimento arquiva), `addStockMove` (trava `blocks/core.lockTenant`; compra grava o custo no produto e, com `asExpense`, lança gasto "produtos" no Financeiro), `productHistory`. `toCents` lança `InvalidMoneyError` com `field` price|cost.
- `features/products/actions.ts`: `saveProductAction`, `deleteProductAction`, `stockMoveAction` (compra com "Lançar como despesa" exige o custo de cada → erro no campo `unitCost`), `addSuggestionsAction` (vários de uma vez; erro como `<índice>.price`), `productHistoryAction` (extrato ao abrir a folha). Todas revalidam `/produtos` (a compra com despesa também `/financeiro`).
- UI em `features/products/ui/`: `ProductsPage.tsx` (3 números, abas Produtos · Estoque com `?aba=estoque`, chips Todos/Revenda/Uso no salão, selo de estoque), `ProductSheet.tsx` (cadastro/edição, margem, histórico, "Chegou mercadoria", "Tirar do estoque", Excluir com `TypeToConfirmSheet`), `StockMoveSheet.tsx` (Compra/Uso no salão/Perda/Contei, quantidade com − +, custo de cada e chave "Lançar como despesa"), `SuggestionsSheet.tsx`. Tela: `app/(app)/produtos`.

## Dados
- `products` (nome 1–60, categoria opcional, `use_kind` sale/internal/both, preço obrigatório fora do uso interno, custo, `min_stock`, `active`/`archived_at`, `position`) e `stock_moves` (só inserção; `qty` com sinal, `kind`, `unit_cost_cents`, `expense_id`, `reverses_id`, `created_by`). Migration 0092. RLS por estúdio.
- Não há coluna de saldo: estoque = `sum(stock_moves.qty)`.

## Ligações
- **Usa:** finance (`insertExpense`, `monthRange`), blocks (`lockTenant`), salon (`Segment` nas sugestões), `lib/money`.
- **Usado por:** nav (item Produtos no grupo Gestão: `nav-items.ts` e `AppMenu.tsx`).

## Tela (Parte 1)
- Topo: **Vendido no mês** e **Lucro bruto** mostram R$ 0 até a Parte 2; **Estoque baixo** = produtos em low/out/negative.
- Selo: verde ok, âmbar abaixo do mínimo, vermelho zerado ou negativo (`data-estado` no selo).
- Aba Estoque: "Precisa repor" em cima, depois todos, cada um com "Contei".
- Sem produto: "Começar com sugestões" (marca e põe o preço) ou "Cadastrar produto".
- Botão "Vender" e aba Vendas ficam para a Parte 2.

## Cuidados
- Campos da folha são controlados e as escolhas são botões `role=radio`/`checkbox`: o `<form action>` do React reinicia os campos nativos depois de enviar.
- Dinheiro em centavos; campos R$ com `maskMoney`.
- Testes: `tests/unit/products-rules.test.ts`, `tests/db/products.test.ts`, e2e `tests/e2e/produtos.spec.ts`.
