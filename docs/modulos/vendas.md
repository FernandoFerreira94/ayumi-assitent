# Vender ou cobrar

Atualizado em 28/12/2026 (migration 0177).

**Em linguagem simples:** o estabelecimento vende um produto, sozinho ou junto do atendimento, e recebe por QR Code Pix, dinheiro, cartão ou Pix. Há um resumo antes de valer. O estoque só baixa quando o pagamento vale.

Spec: `docs/superpowers/specs/2026-12-28-venda-produtos-qr-design.md`.

## Arquivos (`features/sales`)
- `rules.ts` (puro): `saleDraft` (zod), `saleTotals`, `saleProfitCents`, `salePaymentStep`.
- `core.ts`: `sellOptions`, `previewSale`, `createSale`, `settleSale`, `cancelSale`, `returnSaleStock`, `resolveReview`, `listSales`, `saleDetail`, `salesTotals`, `paidSales`.
- `actions.ts`: quem pode (`payment.register`), conta só para consulta, erros `SALE_*`. `qr.ts`: SVG e copia e cola.
- `ui/`: `SellHost` (no layout, abre por `openSell()` de `open.ts`), `SellSheet`, `SaleQrView` (pergunta a cada 5 s com a aba visível), `SalesTab`, `SaleDetailSheet`.
- QR do Mercado Pago: `features/payments/sale-charge.ts` (`openSaleCharge`, `applySalePayment`, `refundSale`, `cancelSaleCharge`).

## Dados
- `product_sales` e `product_sale_items` (preço e custo copiados na venda); `payments_online.kind='sale'` com `sale_id`; `client_ledger.sale_id` (só a parte do serviço).
- Estoque: `stock_moves` `sale` com `tab_line_ref` = item (índice único `stock_moves_sale_once`); devolução é `return` com `reverses_id`.
- Estados: `awaiting` (só QR) → `paid` | `cancelled` | `expired`; Pix que cai depois do cancelamento = `review` → `paid` ou `refunded`.

## Regras
- Só `settleSale`, `cancelSale`, `returnSaleStock` e o estorno do provedor mexem em estoque e dinheiro.
- Ordem das travas: `lockTenant` → venda → atendimento → cobrança.
- `requestKey` impede venda dupla; `expectedTotalCents` diferente do calculado = `SALE_CHANGED`; um QR com serviço aberto por atendimento (`SALE_OPEN`).
- Dinheiro dos produtos fica na venda, não no extrato do cliente (senão vira crédito). O do serviço vai ao `client_ledger`; o excedente vira crédito.
- Cobrar o serviço cancela o link de sinal/restante aberto. Quem aluga a cadeira: não se cobra o serviço.
- Quem chama `settleSale`: `createSale` (dinheiro, cartão, Pix), `confirmPixKeyAction` ("Já caiu na conta"), `resolveReview` e o pagamento do Mercado Pago (`applySalePayment`: aviso, worker `payments-sync`, tela).

## Ligar o QR do Mercado Pago
- `MP_SALE_QR=true` (além de `MP_ENABLED`) no web e no worker. **Desligado** até um Pix real provar o e-mail técnico `pagamento@bubbly.app.br` na API de Orders. Desligado, ou sem Mercado Pago, o QR é o da chave Pix do estabelecimento; sem chave, a folha leva a cadastrar.

## Ligações
- Produtos (estoque), Financeiro e Meu caixa (`salesTotals`, `paidSales`, taxa de cartão), Pagamentos (linha "Produtos"), histórico do cliente, exportação (`vendas.csv`), excluir produto (arquiva se vendido).

## Testes
`tests/unit/sales-rules.test.ts`, `tests/db/product-sales*.test.ts`, `tests/db/payments-sale.test.ts`, `tests/e2e/vendas.spec.ts`.

Fora desta entrega: maquininha, conta conjunta, link no WhatsApp, comissão de produto, várias formas, crédito do cliente, nota fiscal.
