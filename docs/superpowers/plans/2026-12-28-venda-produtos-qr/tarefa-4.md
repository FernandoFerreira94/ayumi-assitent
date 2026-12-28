# Tarefa 4: Dinheiro nas outras telas

**Files:**
- Modify: `src/app/(app)/financeiro/page.tsx`, `src/features/finance/{summary,my-cash}.ts`, `src/features/payments/{statement,statement-rules}.ts`, `src/features/clients/{history,core}.ts`
- Test: `tests/db/product-sales-money.test.ts`

**Interfaces:**
- Consumes: `salesTotals(tx, range)`, `listSales`.
- Produces: `Summary` do Financeiro com `servicesCents` e `productsCents`; linha de venda no extrato de Pagamentos com `kind: "sale"`.

**Cuidado:** a parte do serviço já está no `client_ledger`. Venda só de serviço, por isso, não gera linha nova em lugar nenhum. Nas outras telas entra só `products_cents - discount_cents`, senão conta duas vezes. A pizza do Financeiro (plano de 28/12) mexe na mesma página: partir da main com ela, se já entrou.

- [ ] **Step 1: testes** com uma venda de 9000 de produto mais 4000 de serviço, no cartão com taxa de 5%, e uma despesa de 3000:
```ts
expect(fin.servicesCents).toBe(4000); expect(fin.productsCents).toBe(9000);
expect(fin.balanceCents).toBe(10000);      // 13000 - 3000; compra de mercadoria não desconta de novo
expect(fin.feesCents).toBe(650);
expect(statement.receivedCents).toBe(13000);
expect(myCash(vendedor).cartaoCents).toBe(13000);
// cancelada, aguardando, em review e devolvida: 0 em todas as telas
// venda à 00:30 do dia 1º em São Paulo entra no mês certo
// histórico do cliente: uma linha "Pomada (2)" com 9000; excluir o cliente mantém a venda no Financeiro
// venda sem cliente aparece em Pagamentos como "Venda avulsa"
```
- [ ] **Step 2:** rodar. Esperado: FAIL.
- [ ] **Step 3:** implementar. Financeiro mostra "Serviços R$ X · Produtos R$ Y" só quando houver venda no mês. Meu caixa soma vendas por `created_by` e forma (`qr_mp` e `pix_key` contam como Pix). A prévia de excluir cliente diz "As vendas de produtos ficam no Financeiro, sem o nome".
- [ ] **Step 4:** procurar outros leitores com `grep -rln "cashInRange\|feesInRange\|clientLedger" src`. Incluir a venda na exportação de Pagamentos e na de dados da conta, se existirem. Gestão, comissão e fechamento ficam só com serviços.
- [ ] **Step 5:** rodar o teste novo, `tests/db/payments-statement.test.ts`, `tests/db/clients-delete.test.ts`, `tests/db/client-history.test.ts`. Esperado: PASS. Commit `feat(vendas): produtos no Financeiro, Pagamentos e histórico`.
