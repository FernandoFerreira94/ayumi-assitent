// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("categorias de gasto do salão (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let cat: typeof import("@/features/finance/categories");
  let fin: typeof import("@/features/finance/expenses");
  let rec: typeof import("@/features/finance/recurring");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    cat = await import("@/features/finance/categories");
    fin = await import("@/features/finance/expenses");
    rec = await import("@/features/finance/recurring");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
  });
  afterAll(async () => admin.end());

  const name = (n: string, tint = "teal", icon = "scissors") => cat.categoryNameInput.parse({ name: n, tint, icon });

  it("cria, não repete nome (nem das padrão) e cada salão só vê as suas", async () => {
    const row = await withTenant(A, (tx) => cat.insertCategory(tx, A, name("  Cursos  ")));
    expect(row).toMatchObject({ name: "Cursos", tint: "teal", icon: "scissors" });
    expect(await withTenant(A, (tx) => cat.insertCategory(tx, A, name("cursos")))).toBe("DUPLICATE");
    expect(await withTenant(A, (tx) => cat.insertCategory(tx, A, name("Aluguel")))).toBe("DUPLICATE");
    // B pode ter uma com o mesmo nome e não enxerga a de A
    expect(await withTenant(B, (tx) => cat.insertCategory(tx, B, name("Cursos")))).toMatchObject({ name: "Cursos" });
    expect(await withTenant(B, (tx) => cat.listCustomCategories(tx))).toHaveLength(1);
    const id = (row as { id: string }).id;
    expect(await withTenant(A, (tx) => cat.categoryExists(tx, id))).toBe(true);
    expect(await withTenant(B, (tx) => cat.categoryExists(tx, id))).toBe(false);
    expect(await withTenant(B, (tx) => cat.renameCategory(tx, id, name("Roubo")))).toBe("NOT_FOUND");
  });

  it("limite de 20 por salão", async () => {
    const T = (await admin`insert into tenants (name) values ('Estúdio C') returning id`)[0].id as string;
    for (let i = 0; i < 20; i++) await withTenant(T, (tx) => cat.insertCategory(tx, T, name(`Cat ${i}`)));
    expect(await withTenant(T, (tx) => cat.insertCategory(tx, T, name("Mais uma")))).toBe("LIMIT");
  });

  it("renomear muda o nome no histórico; excluir move gastos e fixas", async () => {
    const c = (await withTenant(A, (tx) => cat.insertCategory(tx, A, name("Manutenção")))) as { id: string };
    await withTenant(A, (tx) =>
      fin.insertExpense(tx, A, fin.expenseInput.parse({ spentOn: "2026-11-08", amount: "50", category: c.id })),
    );
    await withTenant(A, (tx) =>
      rec.createRecurring(
        tx,
        A,
        rec.recurringInput.parse({ name: "Ar-condicionado", amount: "90", category: c.id, dueDay: 10 }),
        "2026-11",
      ),
    );
    expect(await withTenant(A, (tx) => cat.renameCategory(tx, c.id, name("Reparos", "red", "bolt")))).toBe(true);
    const cats = await withTenant(A, (tx) => cat.loadCategories(tx));
    const rows = await withTenant(A, (tx) => fin.listExpenses(tx, "2026-11-01", "2026-12-01"));
    expect(fin.groupByCategory(rows, cats).map((g) => g.label)).toContain("Reparos");

    expect(await withTenant(A, (tx) => cat.categoryUsage(tx, c.id))).toEqual({ expenses: 2, recurring: 1 });
    expect(await withTenant(A, (tx) => cat.removeCategory(tx, c.id, c.id))).toBe("NOT_FOUND");
    expect(await withTenant(A, (tx) => cat.removeCategory(tx, c.id, "contas"))).toBe(true);
    const left = await admin`select category from expenses where tenant_id = ${A} and spent_on >= '2026-11-01'`;
    expect(left.every((r) => r.category === "contas")).toBe(true);
    const [fixed] = await admin`select category from recurring_expenses where tenant_id = ${A}`;
    expect(fixed.category).toBe("contas");
    expect(await withTenant(A, (tx) => cat.categoryExists(tx, c.id))).toBe(false);
  });
});
