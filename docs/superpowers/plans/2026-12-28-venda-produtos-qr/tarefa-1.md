# Tarefa 1: Tabelas e regras

**Files:**
- Create: `src/db/migrations/0177_product_sales.sql`, `src/features/sales/rules.ts`
- Modify: `src/db/schema.ts`
- Test: `tests/db/product-sales-schema.test.ts`, `tests/sales-rules.test.ts`

**Interfaces (Produces):**
```ts
// schema.ts: productSales, productSaleItems; paymentsOnline.saleId; paymentsOnline.clientId anulável;
// clientLedger.saleId; stockMoves.tabLineRef (já existe). ChargeKind ganha "sale".
export type SaleStatus = "awaiting" | "paid" | "cancelled" | "expired" | "review" | "refunded";
export type SaleMethod = "qr_mp" | "pix_key" | "pix" | "dinheiro" | "cartao";
// features/sales/rules.ts (puro)
export type SaleLine = { qty: number; unitCents: number; unitCostCents: number | null };
export function saleTotals(lines: SaleLine[], discountCents: number, serviceCents: number):
  { productsCents: number; discountCents: number; serviceCents: number; totalCents: number };
export function saleProfitCents(s: { productsCents: number; discountCents: number; feeCents: number }, lines: SaleLine[]): number;
export type SalePaymentStep = "settle" | "duplicate" | "double" | "review";
export function salePaymentStep(s: { status: SaleStatus; paidAt: Date | null; paymentId: string | null }, paymentId: string): SalePaymentStep;
export const saleDraft: z.ZodType<SaleDraft>;
export type SaleDraft = {
  requestKey: string; items: { productId: string; qty: number }[]; discountCents: number;
  clientId: string | null; appointmentId: string | null; chargeService: boolean;
  method: SaleMethod; expectedTotalCents: number;
};
```

- [ ] **Step 1: testes puros** em `tests/sales-rules.test.ts`:
```ts
expect(saleTotals([{ qty: 2, unitCents: 4500, unitCostCents: 2200 }], 500, 6000))
  .toEqual({ productsCents: 9000, discountCents: 500, serviceCents: 6000, totalCents: 14500 });
expect(() => saleTotals([{ qty: 1, unitCents: 1000, unitCostCents: null }], 1001, 0)).toThrow("DISCOUNT_TOO_BIG");
expect(() => saleTotals([{ qty: 1, unitCents: 1000, unitCostCents: null }], 1000, 0)).toThrow("TOTAL_ZERO");
expect(saleProfitCents({ productsCents: 9000, discountCents: 500, feeCents: 100 }, [{ qty: 2, unitCents: 4500, unitCostCents: 2200 }])).toBe(4000);
expect(saleProfitCents({ productsCents: 1000, discountCents: 0, feeCents: 0 }, [{ qty: 1, unitCents: 1000, unitCostCents: null }])).toBe(1000);
const paidAt = new Date();
const step = (status: SaleStatus, paid: Date | null, id: string | null) => salePaymentStep({ status, paidAt: paid, paymentId: id }, "P1");
expect(step("awaiting", null, null)).toBe("settle");
expect(step("awaiting", null, "P1")).toBe("settle");
expect(step("paid", paidAt, "P1")).toBe("duplicate");
expect(step("paid", paidAt, "P2")).toBe("double");
expect(step("cancelled", null, "P1")).toBe("review");
expect(step("expired", null, "P1")).toBe("review");
expect(step("cancelled", paidAt, "P1")).toBe("duplicate");
expect(step("review", null, "P1")).toBe("duplicate");
expect(step("refunded", paidAt, "P1")).toBe("duplicate");
```
  E `saleDraft` aceita lista vazia só com `chargeService`. Recusa: lista vazia sem ele, mais de 30 itens, produto repetido, `qty` fora de 1 a 999, desconto negativo, `requestKey` que não é uuid, `chargeService` sem `appointmentId`.
- [ ] **Step 2:** `pnpm vitest run tests/sales-rules.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** implementar `rules.ts`. Rodar de novo. Esperado: PASS.
- [ ] **Step 4: migration.** Pontos que não são óbvios:
  - `product_sales`: colunas da spec; `UNIQUE (tenant_id, id)`, `UNIQUE (tenant_id, request_key)`; CHECK `total_cents = products_cents - discount_cents + service_cents`, `total_cents > 0`, `discount_cents BETWEEN 0 AND products_cents`, `service_cents >= 0`; status e method obrigatórios e nas listas; CHECK `status <> 'paid' OR paid_at IS NOT NULL`.
  - FKs compostas com `ON DELETE SET NULL (client_id)` e `ON DELETE SET NULL (appointment_id)`; `created_by` com `ON DELETE SET NULL`. Criar `UNIQUE (tenant_id, id)` em `clients` e `appointments` só se ainda não existir.
  - Índices: `(tenant_id, paid_at)`, `(tenant_id, created_at)`, parciais de `client_id`, `appointment_id` e `created_by` quando não nulos.
  - `CREATE UNIQUE INDEX product_sales_open_service ON product_sales (tenant_id, appointment_id) WHERE status = 'awaiting' AND service_cents > 0`.
  - `product_sale_items`: FK composta para a venda (`ON DELETE CASCADE`) e para `products` (sem cascade); `qty BETWEEN 1 AND 999`; índices das duas FKs.
  - GRANT ao `app_user`: vendas SELECT, INSERT, UPDATE; itens SELECT, INSERT. RLS ENABLE, FORCE e policy `tenant_isolation` nas duas.
  - `CREATE UNIQUE INDEX stock_moves_sale_once ON stock_moves (tenant_id, tab_line_ref) WHERE kind = 'sale' AND tab_line_ref IS NOT NULL AND reverses_id IS NULL`.
  - `payments_online`: `sale_id` com FK composta (`ON DELETE CASCADE`) e índice único parcial em `sale_id`; `client_id` DROP NOT NULL; `payments_online_kind_check` com `'sale'`; `payments_online_target_chk` = `num_nonnulls(appointment_id, client_package_id, sale_id) = 1`; CHECK novo `(client_id IS NULL) = (sale_id IS NOT NULL)`.
  - `client_ledger`: `sale_id` com FK composta e `ON DELETE SET NULL (sale_id)`, índice parcial. Conferir se o gatilho de imutabilidade do extrato permite esse SET NULL.
- [ ] **Step 5: testes de banco** (`describe` só com `DATABASE_URL`, padrão de `tests/db/payments-charges.test.ts`):
  - outro estabelecimento não lê nem grava a venda;
  - mesma `request_key` duas vezes no mesmo estabelecimento falha, em estabelecimentos diferentes passa;
  - duas linhas `sale` com o mesmo `tab_line_ref` falham;
  - duas vendas `awaiting` com serviço no mesmo horário falham; uma com serviço e outra só de produto passam;
  - `payments_online` com `sale_id` e `client_id` falha; com `sale_id` e `appointment_id` falha; sinal sem cliente falha;
  - excluir cliente e horário mantém a venda com os dois campos nulos;
  - `app_user` não consegue UPDATE em `product_sale_items`.
- [ ] **Step 6:** `bash scripts/test-db-nuvem.sh` duas vezes (idempotência), depois o teste. Esperado: PASS.
- [ ] **Step 7:** `pnpm typecheck`. `clientId` anulável vai apontar os usos em `charges.ts`, `sync-run.ts`, `notify.ts` e `pay-page.ts`: nos ramos que não são venda, lançar erro se vier null, sem `!` solto. Commit `feat(vendas): tabelas e regras da venda de produtos`.
