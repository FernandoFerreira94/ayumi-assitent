// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("despesas fixas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let rec: typeof import("@/features/finance/recurring");
  let fin: typeof import("@/features/finance/expenses");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    rec = await import("@/features/finance/recurring");
    fin = await import("@/features/finance/expenses");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
  });
  afterAll(async () => admin.end());

  const input = (name: string, amount: string, dueDay: number) =>
    rec.recurringInput.parse({ name, amount, category: "aluguel", dueDay });
  const month = async (t: string, ym: string) => {
    const { shiftMonth } = await import("@/features/finance/period");
    return withTenant(t, (tx) => fin.listExpenses(tx, `${ym}-01`, `${shiftMonth(ym, 1)}-01`));
  };

  it("criar lança o mês atual na data do vencimento; rodar de novo não duplica", async () => {
    const id = await withTenant(A, (tx) => rec.createRecurring(tx, A, input("Aluguel", "1.200,00", 31), "2026-11"));
    const nov = await month(A, "2026-11");
    expect(nov).toMatchObject([{ spentOn: "2026-11-30", amountCents: 120000, note: "Aluguel", recurringId: id }]);

    // virada: lança dezembro uma vez só, mesmo rodando duas vezes (e em paralelo)
    const runs = await Promise.all([
      withTenant(A, (tx) => rec.launchMonth(tx, A, "2026-12")),
      withTenant(A, (tx) => rec.launchMonth(tx, A, "2026-12")),
    ]);
    expect(runs.sort()).toEqual([0, 1]);
    expect(await withTenant(A, (tx) => rec.launchMonth(tx, A, "2026-12"))).toBe(0);
    expect((await month(A, "2026-12")).map((e) => e.spentOn)).toEqual(["2026-12-31"]);
    // nada retroativo: outubro continua vazio
    expect(await month(A, "2026-10")).toHaveLength(0);
  });

  it("apagar o gasto do mês não faz ele voltar; editar só o mês não muda o molde", async () => {
    const [dec] = await month(A, "2026-12");
    await withTenant(A, (tx) =>
      fin.updateExpense(
        tx,
        dec.id,
        fin.expenseInput.parse({ spentOn: dec.spentOn, amount: "1.250,00", category: "aluguel", note: "Aluguel" }),
      ),
    );
    const [list] = await withTenant(A, (tx) => rec.listRecurring(tx));
    expect(list.amountCents).toBe(120000);
    await withTenant(A, (tx) => fin.removeExpense(tx, dec.id));
    expect(await withTenant(A, (tx) => rec.launchMonth(tx, A, "2026-12"))).toBe(0);
    expect(await month(A, "2026-12")).toHaveLength(0);
  });

  it("editar o molde com 'também este mês' muda o lançado; sem isso, só os próximos", async () => {
    const id = await withTenant(A, (tx) => rec.createRecurring(tx, A, input("Luz", "180,00", 10), "2026-12"));
    await withTenant(A, (tx) => rec.updateRecurring(tx, id, input("Luz", "200,00", 12), null));
    expect((await month(A, "2026-12")).find((e) => e.recurringId === id)).toMatchObject({
      amountCents: 18000,
      spentOn: "2026-12-10",
    });
    await withTenant(A, (tx) => rec.updateRecurring(tx, id, input("Energia", "210,00", 15), "2026-12"));
    expect((await month(A, "2026-12")).find((e) => e.recurringId === id)).toMatchObject({
      amountCents: 21000,
      spentOn: "2026-12-15",
      note: "Energia",
    });
  });

  it("pausada não lança; retomar lança só o mês atual; encerrada não volta", async () => {
    const id = await withTenant(A, (tx) => rec.createRecurring(tx, A, input("Internet", "110,00", 20), "2026-12"));
    await withTenant(A, (tx) => rec.setRecurringStatus(tx, A, id, "paused", "2026-12"));
    await withTenant(A, (tx) => rec.launchMonth(tx, A, "2027-01"));
    await withTenant(A, (tx) => rec.launchMonth(tx, A, "2027-02"));
    const feb = () => withTenant(A, (tx) => fin.listExpenses(tx, "2027-01-01", "2027-04-01"));
    expect((await feb()).filter((e) => e.recurringId === id)).toHaveLength(0);
    await withTenant(A, (tx) => rec.setRecurringStatus(tx, A, id, "active", "2027-03"));
    expect((await feb()).filter((e) => e.recurringId === id).map((e) => e.spentOn)).toEqual(["2027-03-20"]);
    expect(await withTenant(A, (tx) => rec.setRecurringStatus(tx, A, id, "ended", "2027-03"))).toBe(true);
    expect(await withTenant(A, (tx) => rec.setRecurringStatus(tx, A, id, "active", "2027-03"))).toBe(false);
    await withTenant(A, (tx) => rec.launchMonth(tx, A, "2027-04"));
    const apr = await withTenant(A, (tx) => fin.listExpenses(tx, "2027-04-01", "2027-05-01"));
    expect(apr.filter((e) => e.recurringId === id)).toHaveLength(0);
  });

  it("um estúdio não vê, não lança e não mexe nas fixas do outro", async () => {
    expect(await withTenant(B, (tx) => rec.listRecurring(tx))).toHaveLength(0);
    expect(await withTenant(B, (tx) => rec.launchMonth(tx, B, "2027-05"))).toBe(0);
    const [aRow] = await withTenant(A, (tx) => rec.listRecurring(tx));
    expect(await withTenant(B, (tx) => rec.updateRecurring(tx, aRow.id, input("x", "1,00", 1), null))).toBe(false);
    expect(await withTenant(B, (tx) => rec.setRecurringStatus(tx, B, aRow.id, "ended", "2027-05"))).toBe(false);
  });

  it("o banco recusa dia fora de 1 a 31", async () => {
    await expect(
      admin`insert into recurring_expenses (tenant_id, name, amount_cents, category, due_day) values (${A}, 'x', 100, 'aluguel', 32)`,
    ).rejects.toThrow();
  });
});
