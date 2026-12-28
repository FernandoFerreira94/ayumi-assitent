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
    await withTenant(A, (tx) =>
      tx.insert(stockMoves).values({ tenantId: A, productId: p.id, kind: "purchase", qty: 10 }),
    );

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
      withTenant(A, (tx) =>
        tx.insert(products).values({ tenantId: A, name: "Shampoo", useKind: "sale", priceCents: null }),
      ),
    ).rejects.toThrow();
    const [p] = await withTenant(A, (tx) =>
      tx.insert(products).values({ tenantId: A, name: "Luva", useKind: "internal", priceCents: null }).returning(),
    );
    expect(p.useKind).toBe("internal");
  });

  it("chaves estrangeiras do extrato têm índice", async () => {
    const rows = await admin`select indexname from pg_indexes where tablename = 'stock_moves'`;
    const names = rows.map((r) => r.indexname);
    expect(names).toContain("stock_moves_expense");
    expect(names).toContain("stock_moves_created_by");
  });

  describe("catálogo e movimentos (core)", () => {
    let C: string;
    let core: typeof import("@/features/products/core");
    let draft: (v: Record<string, unknown>) => import("@/features/products/rules").ProductDraft;

    beforeAll(async () => {
      core = await import("@/features/products/core");
      const { productDraft } = await import("@/features/products/rules");
      draft = (v) => productDraft.parse(v);
      [{ id: C }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;
    });

    const create = (name: string) =>
      withTenant(C, (tx) => core.createProduct(tx, C, draft({ name, useKind: "both", price: "45,00" })));
    const stockOf = async (id: string) =>
      (await withTenant(C, (tx) => core.listProducts(tx, { includeArchived: true }))).find((p) => p.id === id)!.stock;

    it("mercadoria do mês: só o mês corrente, com o custo do produto nas baixas", async () => {
      const id = await create("Água com gás do mês");
      const lastMonth = new Date(Date.now() - 40 * 86_400_000);
      await withTenant(C, (tx) =>
        core.addStockMove(tx, {
          tenantId: C,
          productId: id,
          kind: "purchase",
          qty: 9,
          unitCostCents: 100,
          occurredAt: lastMonth,
        }),
      );
      await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 3, unitCostCents: 240 }),
      );
      await withTenant(C, (tx) => core.addStockMove(tx, { tenantId: C, productId: id, kind: "internal_use", qty: 2 }));

      const m = await withTenant(C, (tx) => core.monthStock(tx));
      const mine = m.moves.filter((x) => x.productId === id);
      expect(mine.map((x) => [x.kind, x.qty, x.unitCostCents])).toEqual([
        ["purchase", 3, 240],
        ["internal_use", -2, 240],
      ]);
      expect(mine.every((x) => x.day >= 1 && x.day <= 31)).toBe(true);
      const compra = m.purchases.find((x) => x.productId === id)!;
      expect(compra).toMatchObject({ name: "Água com gás do mês", qty: 3, unitCostCents: 240, priceCents: 4500 });
    });

    it("compra soma ao estoque e lança despesa quando pedido", async () => {
      const id = await create("Pomada modeladora");
      const r = await withTenant(C, (tx) =>
        core.addStockMove(tx, {
          tenantId: C,
          productId: id,
          kind: "purchase",
          qty: 12,
          unitCostCents: 3200,
          asExpense: true,
        }),
      );
      expect(r.moveId).not.toBeNull();
      expect(r.expenseId).not.toBeNull();

      const list = await withTenant(C, (tx) => core.listProducts(tx));
      const p = list.find((x) => x.id === id)!;
      expect(p.stock).toBe(12);
      expect(p.costCents).toBe(3200);
      expect(p.priceCents).toBe(4500);

      const [e] = await admin`select amount_cents, category, note from expenses where id = ${r.expenseId!}`;
      expect(e).toMatchObject({ amount_cents: 38400, category: "produtos", note: "Compra: Pomada modeladora" });
      const [m] = await admin`select expense_id, qty from stock_moves where id = ${r.moveId!}`;
      expect(m).toMatchObject({ expense_id: r.expenseId, qty: 12 });
    });

    it("compra sem pedir despesa não lança gasto", async () => {
      const id = await create("Shampoo");
      const r = await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 2, unitCostCents: 1000 }),
      );
      expect(r.expenseId).toBeNull();
      expect(await stockOf(id)).toBe(2);
    });

    it("contagem grava só a diferença", async () => {
      const id = await create("Óleo para barba");
      await withTenant(C, (tx) => core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 9 }));

      const first = await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "count", qty: 0, counted: 7 }),
      );
      expect(first.moveId).not.toBeNull();
      const rows = await admin`select qty from stock_moves where product_id = ${id} and kind = 'count'`;
      expect(rows.map((r) => r.qty)).toEqual([-2]);
      expect(await stockOf(id)).toBe(7);

      const again = await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "count", qty: 0, counted: 7 }),
      );
      expect(again).toEqual({ moveId: null, expenseId: null });
      const [{ n }] = await admin`select count(*)::int as n from stock_moves where product_id = ${id}`;
      expect(n).toBe(2);
    });

    it("contagem de Tirar do estoque não sobe o saldo", async () => {
      const id = await create("Água com gás");
      await withTenant(C, (tx) => core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 5 }));
      await expect(
        withTenant(C, (tx) =>
          core.addStockMove(tx, { tenantId: C, productId: id, kind: "count", qty: 0, counted: 8, lowerOnly: true }),
        ),
      ).rejects.toThrow(/acima do estoque/);
      expect(await stockOf(id)).toBe(5);
      await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "count", qty: 0, counted: 4, lowerOnly: true }),
      );
      expect(await stockOf(id)).toBe(4);
    });

    it("excluir produto com movimento arquiva", async () => {
      const semMov = await create("Colônia");
      expect(await withTenant(C, (tx) => core.deleteProduct(tx, semMov))).toBe("deleted");
      const [{ n }] = await admin`select count(*)::int as n from products where id = ${semMov}`;
      expect(n).toBe(0);

      const comMov = await create("Balm para barba");
      await withTenant(C, (tx) => core.addStockMove(tx, { tenantId: C, productId: comMov, kind: "purchase", qty: 1 }));
      expect(await withTenant(C, (tx) => core.deleteProduct(tx, comMov))).toBe("archived");

      const ativos = await withTenant(C, (tx) => core.listProducts(tx));
      expect(ativos.some((p) => p.id === comMov)).toBe(false);
      const todos = await withTenant(C, (tx) => core.listProducts(tx, { includeArchived: true }));
      expect(todos.find((p) => p.id === comMov)).toMatchObject({ active: false, stock: 1 });
    });

    it("perda e uso no salão tiram do estoque", async () => {
      const id = await create("Creme de barbear");
      const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 12, min));
      await withTenant(C, async (tx) => {
        await core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 10, occurredAt: at(0) });
        await core.addStockMove(tx, {
          tenantId: C,
          productId: id,
          kind: "loss",
          qty: 1,
          reason: "Caiu",
          occurredAt: at(1),
        });
        await core.addStockMove(tx, { tenantId: C, productId: id, kind: "internal_use", qty: 2, occurredAt: at(2) });
      });
      expect(await stockOf(id)).toBe(7);

      const hist = await withTenant(C, (tx) => core.productHistory(tx, id));
      expect(hist.map((h) => [h.kind, h.qty, h.reason])).toEqual([
        ["internal_use", -2, null],
        ["loss", -1, "Caiu"],
        ["purchase", 10, null],
      ]);
    });

    it("histórico esconde a linha anulada e a anulação", async () => {
      const id = await create("Pós-barba");
      const { moveId } = await withTenant(C, (tx) =>
        core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 5 }),
      );
      await withTenant(C, (tx) =>
        tx.insert(stockMoves).values({ tenantId: C, productId: id, kind: "purchase", qty: -5, reversesId: moveId }),
      );
      expect(await withTenant(C, (tx) => core.productHistory(tx, id))).toEqual([]);
      expect(await stockOf(id)).toBe(0);
    });

    it("histórico respeita o limite de linhas na consulta", async () => {
      const id = await create("Spray texturizador");
      const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 13, min));
      await withTenant(C, async (tx) => {
        for (let i = 0; i < 3; i++)
          await core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: i + 1, occurredAt: at(i) });
      });
      const hist = await withTenant(C, (tx) => core.productHistory(tx, id, { limit: 2 }));
      expect(hist.map((h) => h.qty)).toEqual([3, 2]);
      expect(await withTenant(C, (tx) => core.productHistory(tx, id))).toHaveLength(3);
    });

    it("vendidos no mês contam só vendas do mês de Brasília", async () => {
      const id = await create("Spray texturizador");
      const sales = await import("@/features/sales/core");
      await withTenant(C, (tx) => core.addStockMove(tx, { tenantId: C, productId: id, kind: "purchase", qty: 10 }));
      const sell = (qty: number, when?: Date) =>
        withTenant(C, (tx) =>
          sales.createSale(
            tx,
            { tenantId: C, userId: null },
            {
              requestKey: crypto.randomUUID(),
              items: [{ productId: id, qty }],
              discountCents: 0,
              clientId: null,
              appointmentId: null,
              chargeService: false,
              method: "dinheiro",
              expectedTotalCents: qty * priceCents,
            },
            when,
          ),
        );
      const [{ price: priceCents }] = await admin`select price_cents as price from products where id = ${id}`;
      await sell(3);
      // mês passado não conta
      await sell(2, new Date(Date.UTC(2020, 0, 15)));
      const p = (await withTenant(C, (tx) => core.listProducts(tx))).find((x) => x.id === id)!;
      expect(p).toMatchObject({ stock: 5, soldThisMonth: 3 });
    });

    it("editar e arquivar produto", async () => {
      const id = await create("Café");
      const ok = await withTenant(C, (tx) =>
        core.updateProduct(
          tx,
          id,
          draft({
            name: "Café expresso",
            category: "Bebidas",
            useKind: "sale",
            price: "6,50",
            cost: "1,20",
            minStock: 5,
          }),
        ),
      );
      expect(ok).toBe(true);
      const p = (await withTenant(C, (tx) => core.listProducts(tx))).find((x) => x.id === id)!;
      expect(p).toMatchObject({
        name: "Café expresso",
        category: "Bebidas",
        priceCents: 650,
        costCents: 120,
        minStock: 5,
      });

      expect(await withTenant(C, (tx) => core.archiveProduct(tx, id))).toBe(true);
      // produto de outro estúdio: RLS esconde, nada muda
      expect(await withTenant(B, (tx) => core.archiveProduct(tx, id))).toBe(false);
    });

    it("preço inválido falha com erro claro no campo", async () => {
      await expect(
        withTenant(C, (tx) => core.createProduct(tx, C, draft({ name: "Água", useKind: "sale", price: "abc" }))),
      ).rejects.toMatchObject({ field: "price", message: "Preço inválido" });
    });
  });
});
