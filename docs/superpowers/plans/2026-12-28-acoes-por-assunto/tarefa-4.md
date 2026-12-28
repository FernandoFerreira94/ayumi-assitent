# Tarefa 4: aba A receber em Pagamentos

Começa só depois da venda de produtos com QR na main. Reler `pagamentos/page.tsx`, `financeiro/page.tsx` e `PaymentList.tsx` antes: as duas mudam ali.

**Files**
- Create: `src/features/payments/ui/ToReceive.tsx`, `src/features/finance/CashSummary.tsx`; Delete: `src/features/finance/PaymentList.tsx`
- Modify: `src/app/(app)/pagamentos/page.tsx`, `src/features/payments/ui/PaymentsTabs.tsx`, `src/app/(app)/financeiro/page.tsx`
- Test: `tests/unit/{to-receive,payments-tabs,cash-summary}.test.tsx`, e2e `pagamento`, `financeiro`, `pagamentos-ajustes`, `largura`

**Interfaces**
- `PaymentsTab = "movimentos" | "receber" | "configurar"`; URL `?aba=receber`.
- `ToReceive({ items }: { items: PaymentItem[] })`: cada linha abre o `PaymentSheet` de hoje.
- `CashSummary({ cashCents, toPayCents, toPayCount, advanceCents, month })`: números; "A receber" leva a `/pagamentos?aba=receber&m=<month>`.
- As duas páginas usam a mesma conta: `splitPayments(ownerMoneyRows(await listDay(tx, range)))`.

- [ ] **1. Lista.** `to-receive`: mostra cliente, serviço ou sinal e o que falta; tocar abre a folha; vazia diz "Ninguém com pagamento em aberto nesse mês."
- [ ] **2. Abas.** `payments-tabs`: as três na ordem; `?aba=receber` abre direto e fica na URL; no computador, Movimentos e A receber alternam à esquerda e Configurar fica à direita. Mês anterior e próximo mantêm `aba`.
- [ ] **3. Topo.** "A receber" (valor e nº de atendimentos) no lugar de "Aguardando", com link para a aba. O filtro Aguardando de Movimentos fica.
- [ ] **4. Financeiro.** `cash-summary`: os três números, só "A receber" tem link e leva o mês. A lista sai.
- [ ] **5. Fechar.** e2e marca como pago em Pagamentos e confere o valor novo no Financeiro; fichas, guia do suporte e busca; suíte; commit e PR.
