// @vitest-environment node
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("produtos e extrato de estoque (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let products: typeof import("@/db/schema").products;
  let stockMoves: typeof import("@/db/schema").stockMoves;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ products, stockMoves } = await import("@/db/schema"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
  });
  afterAll(async () => admin.end());

  it("produto de A não aparece para B", async () => {
    await withTenant(A, (tx) => tx.insert(products).values({ tenantId: A, name: "Pomada", priceCents: 3500 }));
    const asA = await withTenant(A, (tx) => tx.select().from(products));
    expect(asA.map((p) => p.name)).toEqual(["Pomada"]);
    const asB = await withTenant(B, (tx) => tx.select().from(products));
    expect(asB).toHaveLength(0);
  });

  it("extrato de estoque não aceita UPDATE nem DELETE", async () => {
    const [p] = await withTenant(A, (tx) =>
      tx.insert(products).values({ tenantId: A, name: "Óleo de barba", priceCents: 4000 }).returning(),
    );
    await withTenant(A, (tx) => tx.insert(stockMoves).values({ tenantId: A, productId: p.id, kind: "purchase", qty: 10 }));

    await expect(withTenant(A, (tx) => tx.execute(sql`update stock_moves set qty = 5`))).rejects.toThrow();
    await expect(withTenant(A, (tx) => tx.execute(sql`delete from stock_moves`))).rejects.toThrow();
    const [{ qty }] = await admin`select qty from stock_moves where product_id = ${p.id}`;
    expect(qty).toBe(10);
  });

  it("apagar o gasto da compra mantém o movimento sem o vínculo", async () => {
    const [p] = await withTenant(A, (tx) =>
      tx.insert(products).values({ tenantId: A, name: "Balm", priceCents: 3000 }).returning(),
    );
    const [{ id: expenseId }] =
      await admin`insert into expenses (tenant_id, spent_on, amount_cents, category) values (${A}, '2026-12-01', 6000, 'produtos') returning id`;
    await withTenant(A, (tx) =>
      tx.insert(stockMoves).values({ tenantId: A, productId: p.id, kind: "purchase", qty: 3, expenseId }),
    );

    await withTenant(A, (tx) => tx.execute(sql`delete from expenses where id = ${expenseId}`));
    const rows = await admin`select qty, expense_id from stock_moves where product_id = ${p.id}`;
    expect(rows.map((r) => ({ qty: r.qty, expense_id: r.expense_id }))).toEqual([{ qty: 3, expense_id: null }]);
  });

  it("produto de revenda exige preço", async () => {
    await expect(
      withTenant(A, (tx) => tx.insert(products).values({ tenantId: A, name: "Shampoo", useKind: "sale", priceCents: null })),
    ).rejects.toThrow();
    const [p] = await withTenant(A, (tx) =>
      tx.insert(products).values({ tenantId: A, name: "Luva", useKind: "internal", priceCents: null }).returning(),
    );
    expect(p.useKind).toBe("internal");
  });
});
