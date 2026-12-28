# Tarefa 3: QR do Mercado Pago

**Files:**
- Create: `src/features/payments/sale-charge.ts`, `src/features/sales/qr.ts`
- Modify: `src/features/payments/{gateway,mercadopago,charges,sync-run,notify,accounts}.ts`, `src/features/sales/actions.ts`, `.env.example`
- Test: `tests/db/payments-sale.test.ts`, teste existente do adaptador do Mercado Pago

**Interfaces:**
- Consumes: `createSale`, `settleSale`, `returnSaleStock`, `salePaymentStep`, `payCharge`, `activeAccount`, `decideConfirmation`.
- Produces:
```ts
// gateway.ts
cancelOrder(accessToken: string, id: string): Promise<MpPayment>;
// charges.ts: Applied ganha "sale_paid" | "sale_review" | "sale_double" | "sale_refunded"
// sale-charge.ts
export const SALE_PAYER_EMAIL = "pagamento@bubbly.app.br";
export const SALE_QR_MINUTES = 30;
export const saleQrEnabled: (env?: Record<string, string | undefined>) => boolean; // mpEnabled(env) && env.MP_SALE_QR === "true"
export async function openSaleCharge(tx: Tx, saleId: string, now?: Date): Promise<{ chargeId: string }>;
export async function applySalePayment(tx: Tx, c: Charge & { saleId: string }, p: MpPayment, now: Date): Promise<Applied>;
export async function refundSale(tx: Tx, c: Charge & { saleId: string }, paymentId: string): Promise<Applied>;
export async function cancelSaleCharge(tenantId: string, saleId: string, userId: string, gw: PaymentGateway, now?: Date): Promise<"cancelled" | "paid" | "unavailable">;
// sales/qr.ts
export type SaleQr = { state: SaleStatus; svg: string | null; copyPaste: string | null; expiresAt: string | null; auto: boolean };
export async function saleQr(tx: Tx, saleId: string): Promise<SaleQr>;
// actions: startSaleQrAction(saleId), saleStatusAction(saleId), cancelSaleQrAction(saleId)
```

- [ ] **Step 1:** ler na íntegra a página de cancelamento da API de Orders. Conferir caminho, estados aceitos e resposta para order já paga. Se diferir da spec, ajustar este passo antes de codar.
- [ ] **Step 2: testes do adaptador:** `cancelOrder` faz `POST /v1/orders/{id}/cancel` com `X-Idempotency-Key` = `<id>:cancel`; 401 vira `MpAuthError`; outra falha vira `MpApiError` sem o corpo.
- [ ] **Step 3: testes de banco**, com o gateway falso já usado em `tests/db/payments-charges.test.ts`:
```ts
// aprovado: "sale_paid", estoque 20 → 18, payments_online paid
// mesmo pagamento em duas transações paralelas: um "sale_paid", um "duplicate", estoque 18
// webhook com o mesmo x-request-id duas vezes e depois com outro: estoque 18
// só serviço por QR: "sale_paid", atendimento pago, estoque igual
// valor 1 centavo menor: "mismatch", venda review, estoque 20
// cancelada e depois paga: "sale_review", estoque 20, sem linha no extrato
// vencida pelo worker e depois paga: "sale_review"
// paga por P1 e chega P2 aprovado: "sale_double", venda paid, estoque 18
// estorno: "sale_refunded", salesTotals zerado, extrato do serviço anulado, estoque segue 18; repetido: "duplicate"
// venda em review e estorno: refunded, estoque 20
// restante de 4000 pago em dinheiro com o QR aberto: "sale_paid", 4000 vira crédito, atendimento com 6000 e não 10000
// payCharge falha por rede: venda awaiting; segunda tentativa manda a mesma chave de idempotência
// cancelSaleCharge com order já paga: "paid"; com MpApiError 500: "unavailable" e venda awaiting
// worker: cobrança de venda vencida consulta a API antes e marca as duas linhas como expired
// trocar para Pix próprio (cancelOpenCharges): a venda aguardando no Mercado Pago vira cancelled
// venda de outro estabelecimento: NOT_FOUND nas três actions
```
- [ ] **Step 4:** rodar. Esperado: FAIL.
- [ ] **Step 5: implementar.** Em `applyProviderPayment`, o desvio de `sale_id` vem logo depois de `decideConfirmation`, antes de qualquer uso do extrato, inclusive em `mismatch` e `refund`. `applySalePayment` trava (`lockTenant`, venda `FOR UPDATE`), chama `salePaymentStep` com o `mp_payment_id` da cobrança só quando a venda já foi paga, e então `settleSale`, `review` ou nada. A parte do serviço no estorno usa a lógica de `reverseProviderPayment` com `mp:<id>:s` e `mp:<id>:sx`: extrair a função que anula por `externalId`. `payCharge` ganha a descrição `Produtos · <estabelecimento>`.
- [ ] **Step 6: `startSaleQrAction`:** uma transação cria ou acha a cobrança (validade de agora + 30 min; se a anterior não gerou order, renova) e outra chama `payCharge` com `SALE_PAYER_EMAIL`. `link_token_hash` recebe o hash de um token aleatório que ninguém recebe. Limite de tentativas igual ao da página de pagamento. `saleStatusAction` reusa a regra de 15 s de `payStatusDetail`: extrair a função comum em vez de copiar.
- [ ] **Step 7: `saleQr`:** SVG gerado no servidor por `QRCode.toString(text, { type: "svg", margin: 1 })` a partir de `pix_qr` (Mercado Pago, `auto: true`) ou de `pixCopyPaste` com a chave do estabelecimento (`auto: false`).
- [ ] **Step 8: avisos** em `notifyOwnerOutcome`, antes da consulta por atendimento, com `url: /produtos?aba=vendas&venda=<id>`; venda só de serviço usa `/pagamentos` e o texto "Atendimento pago" sem falar de estoque:

| Resultado | Título | Texto |
|---|---|---|
| `sale_paid` | Venda paga | R$ X caiu pelo QR Code. Estoque atualizado. |
| `sale_review` ou valor diferente | Confira uma venda | R$ X caiu fora do esperado. Escolha se a venda vale. |
| `sale_double` | Venda paga duas vezes | Devolva R$ X pelo Mercado Pago. |
| `sale_refunded` | Venda devolvida | R$ X voltou pelo Mercado Pago e saiu do Financeiro. |

  Destinatários: os mesmos do aviso de sinal. No worker, contar `sale_paid` e `sale_review` como confirmados.
- [ ] **Step 9:** rodar o teste novo e todos os `tests/db/payments-*.test.ts`. Esperado: PASS. Commit `feat(vendas): QR do Mercado Pago com confirmação automática`.
