# Tarefa 2: Registrar, baixar e cancelar

**Files:**
- Create: `src/features/sales/core.ts`, `src/features/sales/actions.ts`
- Modify: `src/features/products/core.ts` (`addStockMove`, `deleteProduct`, `listProducts`), `src/features/wallet/core.ts` (`recordPayment`), `src/lib/errors.ts`
- Test: `tests/db/product-sales.test.ts`

**Interfaces:**
- Consumes: tarefa 1; `lockTenant`, `balanceDue`, `autoDonePaidCents`, `reverseAppointmentPayments`, `cardFeeCents`, `mayEditAppointments`, `canAs`, `confirmIdentity`.
- Produces:
```ts
// products/core: StockMoveInput ganha tabLineRef?: string; reversesId?: string
// wallet/core: recordPayment input ganha saleId?: string
export type SalePreview = SaleTotals & {
  lines: { itemId?: string; productId: string; name: string; qty: number; unitCents: number; stockNow: number; stockAfter: number }[];
  client: string | null; service: string | null; dueCents: number; openLink: boolean; // link de sinal/restante que será cancelado
};
export async function previewSale(tx: Tx, d: SaleDraft): Promise<SalePreview>;
export type SellOptions = {
  products: { id: string; name: string; priceCents: number; stock: number }[];
  today: { id: string; time: string; client: string; service: string; dueCents: number; now: boolean; rent: boolean }[];
  open: { saleId: string; summary: string; totalCents: number }[]; // QR aguardando, para reabrir
};
export async function sellOptions(tx: Tx, me: Actor, now?: Date): Promise<SellOptions>;
export async function createSale(tx: Tx, t: { tenantId: string; userId: string }, d: SaleDraft, now?: Date): Promise<{ saleId: string; status: SaleStatus; repeated: boolean }>;
export async function settleSale(tx: Tx, saleId: string, by: { paymentId: string | null; userId: string | null }, now?: Date): Promise<"paid" | "duplicate">;
export async function cancelSale(tx: Tx, saleId: string, userId: string, now?: Date): Promise<"cancelled" | "closed">;
export async function returnSaleStock(tx: Tx, saleId: string, userId: string | null): Promise<void>;
export async function resolveReview(tx: Tx, saleId: string, choice: "delivered" | "returned", userId: string): Promise<"paid" | "refunded" | "closed">;
export async function listSales(tx: Tx, month: string): Promise<SaleRow[]>;
export async function saleDetail(tx: Tx, saleId: string): Promise<SaleDetail | null>;
export async function salesTotals(tx: Tx, range: [Date, Date]): Promise<{ netCents: number; costCents: number; feeCents: number; missingCost: number }>;
export class SaleError extends Error { constructor(public saleId: string | null, public code: "SALE_CHANGED" | "SALE_CLOSED" | "SALE_OPEN" | "SALE_RENT" | "SALE_APPOINTMENT_CLOSED" | "NOT_FOUND") }
```
`SaleRow` = `{ id, status, method, totalCents, summary, client, createdAt, paidAt }`, com `summary` no formato "Pomada (2), Óleo". `SaleDetail` = `SaleRow` + `items`, `productsCents`, `discountCents`, `serviceCents`, `service`, `seller`, `createdBy`, `stockReturned`.

**Regras de `createSale`:** `lockTenant`; se a `request_key` já existe, devolve a venda existente (`repeated: true`); lê produtos ativos que não sejam `internal`; `service_cents` = o que falta descontando a baixa automática "Recebido ao concluir", só com `chargeService`; se `total_cents` ≠ `expectedTotalCents`, `SALE_CHANGED`. Formas `pix`, `dinheiro` e `cartao` chamam `settleSale` na mesma transação; `qr_mp` e `pix_key` ficam `awaiting`. Vínculo de aluguel com `chargeService` = `SALE_RENT`; cancelado ou falta = `SALE_APPOINTMENT_CLOSED`. O cliente do atendimento vale sobre o `clientId` enviado. Link aberto do horário: status `cancelled` em `payments_online`, só com `chargeService`.

**O que cobrar agora** não é campo novo: "Tudo junto" = itens + `chargeService`; "Só produtos" = itens sem `chargeService`; "Só serviço" = itens vazios + `chargeService`. `dueCents` vem sempre preenchido na prévia. Venda com serviço para horário que já tem outra `awaiting` com serviço devolve a existente com `SALE_OPEN` e o `saleId`, para a tela reabrir. `sellOptions`: horários de hoje sem cancelados e faltas; profissional só os próprios; `now` = começou e não terminou.

**Regras de `settleSale`:** `lockTenant`, venda `FOR UPDATE`, atendimento `FOR UPDATE`. Aceita `awaiting` e `review`; o resto devolve `duplicate`. Um `addStockMove` `sale` por item com `tabLineRef = item.id` e o custo gravado no item. Serviço: desfaz a baixa automática, grava até o que falta com `appointmentId`, e o excedente sem `appointmentId`; os dois com `saleId`. Com `paymentId`, `externalId` = `mp:<id>:s` e `mp:<id>:sx`. Atendimento coberto recebe `paidAt` e `paymentMethod`. Se o atendimento foi excluído, cancelado ou virou falta, tudo do serviço vira crédito do cliente; sem cliente, fica só na venda e gera log `sale_service_orphan`. `fee_cents` = `cardFeeCents(products - discount, …)`.

- [ ] **Step 1: testes** (cada linha é um `it`):
```ts
// avulsa em dinheiro, sem cliente: 2 pomadas de estoque 20
expect(await stockOf(pomada)).toBe(18); expect(sale.status).toBe("paid"); expect(await ledgerCount()).toBe(0);
// mesma requestKey duas vezes, em paralelo: uma venda, estoque 18
// expectedTotalCents 4400 com preço 4500: SaleError SALE_CHANGED, nenhuma linha gravada
// awaiting (pix_key): estoque 20; settleSale duas vezes em paralelo: ["paid","duplicate"], estoque 18
// com atendimento de 6000 que já tem 2000 de sinal: serviceCents 4000, extrato +4000 com sale_id, paidAt preenchido
// atendimento concluído com "Recebido ao concluir": a baixa automática é anulada e entra a venda, sem dobrar
// chargeService false: vínculo gravado, extrato sem linha
// só serviço: itens vazios + 4000: extrato +4000, nenhum stock_move, listSales não mostra, salesTotals zerado
// separado: só produtos paga 9000 e o atendimento segue faltando 4000; depois só serviço paga 4000 e dueCents vira 0
// dois "só serviço" em paralelo por qr_mp: uma venda awaiting, o outro recebe SALE_OPEN com o mesmo saleId
// "só serviço" de atendimento já pago: SALE_CHANGED
// sellOptions: profissional não vê o horário de outra pessoa; atendimento pago vem com dueCents 0
// aluguel com chargeService: SALE_RENT; sem chargeService: passa
// cartão com taxa de 5%: 9000 de produto e 4000 de serviço: fee_cents 450 na venda e 200 no extrato
// estoque 1, vende 2: passa e estoque fica -1
// cancelSale paga: estoque volta a 20, extrato do serviço zerado, salesTotals zerado; segunda vez: "closed"
// cancelSale awaiting: "cancelled", sem linha de estoque
// awaiting + deleteProduct: "archived"; settleSale conclui
// awaiting com serviço de 4000 + horário cancelado: settleSale conclui e os 4000 viram crédito do cliente
// awaiting + cliente e horário excluídos: settleSale conclui e baixa estoque
// review + "delivered": paid e estoque baixado; review + "returned": refunded e estoque intacto
```
- [ ] **Step 2:** rodar `pnpm vitest run tests/db/product-sales.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** implementar `core.ts`, `addStockMove`, `recordPayment` e `deleteProduct` (com item de venda arquiva em vez de apagar). `soldThisMonth` passa a contar itens de vendas `paid` pelo `paid_at`. `cancelSale` anula as linhas do extrato com aquele `sale_id` pelo `reversePayment`.
- [ ] **Step 4:** rodar de novo e também `tests/db/products.test.ts tests/db/wallet.test.ts tests/db/payments-balance.test.ts`. Esperado: PASS.
- [ ] **Step 5: actions** `sellOptionsAction`, `previewSaleAction`, `createSaleAction`, `confirmPixKeyAction(saleId)`, `cancelSaleAction(saleId, proof)`, `resolveReviewAction(saleId, choice)`, `returnSaleStockAction(saleId)`, `saleDetailAction(saleId)`, todas `ActionResult`. Guardas, nesta ordem: `writableOrReadOnly`; zod; permissão. Vender: com atendimento, `mayEditAppointments(tx, me, [id], "payment.register")`; avulsa, `canAs(me, "payment.register", me.professionalId)`. Ver, confirmar e cancelar: mesma regra ou `created_by` = a própria pessoa; profissional só cancela o que vendeu. `cancelSaleAction` de venda paga exige `confirmIdentity`. Custo e lucro só saem com `finance.salon`. Revalidar `/produtos`, `/financeiro`, `/pagamentos`, `/agenda`.
- [ ] **Step 6: testes das actions:** profissional vende no próprio atendimento e recebe `FORBIDDEN` no de outra pessoa; não cancela venda de outra pessoa; conta em leitura recebe `ACCOUNT_READ_ONLY`; gerente não recebe custo.
- [ ] **Step 7:** mensagens em `errors.ts`: `SALE_CHANGED` "O valor mudou. Confira o novo total antes de continuar."; `SALE_CLOSED` "Essa venda já foi fechada. Atualize a tela."; `SALE_OPEN` "Já existe um QR Code aberto para esse atendimento.";
  `SALE_RENT` "Esse atendimento é de quem aluga o espaço. Venda só os produtos."; `SALE_APPOINTMENT_CLOSED` "Esse horário foi cancelado. Venda só os produtos.". Commit `feat(vendas): registrar, baixar estoque e cancelar`.
