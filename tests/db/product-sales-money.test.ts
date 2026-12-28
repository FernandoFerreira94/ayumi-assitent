// @vitest-environment node
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date();
const RANGE: [Date, Date] = [new Date(NOW.getTime() - 86_400_000), new Date(NOW.getTime() + 86_400_000)];

d("dinheiro da venda nas outras telas", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, pomada: string, appt: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let sales: typeof import("@/features/sales/core");
  let wallet: typeof import("@/features/wallet/core");
  let statement: typeof import("@/features/payments/statement");
  let rules: typeof import("@/features/payments/statement-rules");
  let cash: typeof import("@/features/finance/my-cash");
  let history: typeof import("@/features/clients/history");
  let clientsCore: typeof import("@/features/clients/core");
  let summary: typeof import("@/features/finance/summary");
  let dates: typeof import("@/lib/dates");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    sales = await import("@/features/sales/core");
    wallet = await import("@/features/wallet/core");
    statement = await import("@/features/payments/statement");
    rules = await import("@/features/payments/statement-rules");
    cash = await import("@/features/finance/my-cash");
    history = await import("@/features/clients/history");
    clientsCore = await import("@/features/clients/core");
    summary = await import("@/features/finance/summary");
    dates = await import("@/lib/dates");
    admin = postgres(url!, { max: 1 });
    await admin`insert into "user" (id,name,email) values ('u1','Dona','u1@teste.dev') on conflict do nothing`;
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, card_fee_bps) values ('Studio', 500) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,4000) returning id`;
    [{ id: appt }] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status)
      values (${T},${cli},${svc},4000,${NOW},${new Date(NOW.getTime() + 3_600_000)},'confirmed') returning id`;
    [{ id: pomada }] =
      await admin`insert into products (tenant_id,name,price_cents,cost_cents) values (${T},'Pomada',4500,2200) returning id`;
  });

  /** 9000 de produto mais 4000 de serviço, no cartão. */
  const sell = (over: { client?: boolean; method?: "cartao" | "pix_key"; when?: Date } = {}) =>
    withTenant(T, (tx) =>
      sales.createSale(
        tx,
        { tenantId: T, userId: "u1" },
        {
          requestKey: randomUUID(),
          items: [{ productId: pomada, qty: 2 }],
          discountCents: 0,
          clientId: null,
          appointmentId: over.client === false ? null : appt,
          chargeService: over.client !== false,
          method: over.method ?? "cartao",
          expectedTotalCents: over.client === false ? 9000 : 13000,
        },
        over.when ?? NOW,
      ),
    );
  const money = () =>
    withTenant(T, async (tx) => {
      const products = (await sales.paidSales(tx, RANGE)).reduce((t, v) => t + v.cents, 0);
      const moves = await statement.loadStatement(tx, RANGE, NOW);
      return {
        products,
        fees: (await wallet.feesInRange(tx, RANGE)) + (await sales.salesTotals(tx, RANGE)).feeCents,
        received: rules.statementTotals(moves).receivedCents,
        cash: (await cash.myCashToday(tx, "u1", dates.todayStr(NOW))).byMethod.cartao,
        moves,
      };
    });

  it("Financeiro, Pagamentos e Meu caixa somam sem contar o serviço duas vezes", async () => {
    await sell();
    const m = await money();
    expect(summary.withSales(4000, m.products, 3000)).toMatchObject({
      servicesCents: 4000,
      productsCents: 9000,
      balanceCents: 10000,
    });
    expect(m.fees).toBe(650);
    expect(m.received).toBe(13000);
    expect(m.cash).toBe(13000);
  });

  it("cancelada, aguardando, em conferência e devolvida ficam de fora", async () => {
    const a = await sell();
    await withTenant(T, (tx) => sales.cancelSale(tx, a.saleId, "u1", NOW));
    await sell({ client: false, method: "pix_key" });
    for (const status of ["awaiting", "review", "refunded"]) {
      await admin`update product_sales set status = ${status} where status <> 'cancelled'`;
      const m = await money();
      expect([m.products, m.fees, m.received, m.cash]).toEqual([0, 0, 0, 0]);
    }
  });

  it("venda à 00:30 do dia 1º em São Paulo entra no mês certo", async () => {
    await sell({ client: false, when: new Date("2030-05-01T00:30:00-03:00") });
    const month = (from: string, to: string) =>
      withTenant(T, (tx) => sales.paidSales(tx, [new Date(`${from}T00:00:00-03:00`), new Date(`${to}T00:00:00-03:00`)]));
    expect(await month("2030-05-01", "2030-06-01")).toHaveLength(1);
    expect(await month("2030-04-01", "2030-05-01")).toHaveLength(0);
  });

  it("histórico do cliente mostra a venda e excluir o cliente mantém o dinheiro", async () => {
    await admin`delete from appointments`;
    await withTenant(T, (tx) =>
      sales.createSale(
        tx,
        { tenantId: T, userId: "u1" },
        {
          requestKey: randomUUID(),
          items: [{ productId: pomada, qty: 2 }],
          discountCents: 0,
          clientId: cli,
          appointmentId: null,
          chargeService: false,
          method: "dinheiro",
          expectedTotalCents: 9000,
        },
        NOW,
      ),
    );
    const page = await withTenant(T, (tx) => history.clientHistoryPage(tx, cli, "all", null));
    expect(page.items).toEqual([expect.objectContaining({ type: "sale", summary: "Pomada (2)", amountCents: 9000 })]);
    await withTenant(T, (tx) => clientsCore.deleteClientRow(tx, cli));
    const m = await money();
    expect(m.products).toBe(9000);
    expect(m.moves[0]).toMatchObject({ source: "sale", clientName: "Venda avulsa", clientId: "" });
  });
});
