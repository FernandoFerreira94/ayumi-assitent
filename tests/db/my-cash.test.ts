// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** "Meu caixa": o que o próprio login recebeu no dia, lido do extrato. */
d("meu caixa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let myCashToday: typeof import("@/features/finance/my-cash").myCashToday;
  const sfx = Date.now();
  const u1 = `caixa-um-${sfx}`;
  const u2 = `caixa-dois-${sfx}`;
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    ({ myCashToday } = await import("@/features/finance/my-cash"));
    admin = postgres(url!, { max: 1 });
    for (const u of [u1, u2]) await admin`insert into "user" (id, name, email) values (${u}, ${u}, ${u + "@x.test"})`;
    [{ id: T }] = await admin`insert into tenants (name) values (${"Caixa " + sfx}) returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,9000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Marina','+5511966661111') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  let slot = 0;
  const book = async () => {
    const r = await withTenant(T, (tx) =>
      core.insertAppointment(tx, T, { clientId: cli, serviceIds: [svc], date: "2031-03-10", time: `${10 + slot++}:00` }),
    );
    if (!r.ok) throw new Error(r.code);
    return r.data.id;
  };
  const pay = (id: string, method: "pix" | "dinheiro" | "cartao" | null, by: string, amountCents?: number) =>
    withTenant(T, (tx) => core.setPayment(tx, id, { method, amountCents }, by));
  const cash = (user: string, on = day) => withTenant(T, (tx) => myCashToday(tx, user, on));

  it("soma só o que essa pessoa recebeu hoje, por forma; sem forma vai em outro", async () => {
    await pay(await book(), "pix", u1);
    await pay(await book(), null, u1);
    await pay(await book(), "dinheiro", u2);
    const c = await cash(u1);
    expect(c.totalCents).toBe(18000);
    expect(c.byMethod).toEqual({ pix: 9000, dinheiro: 0, cartao: 0, outro: 9000 });
    expect(c.items).toHaveLength(2);
    expect(c.items[0]).toMatchObject({ clientName: "Marina", label: "Corte", amountCents: 9000 });
    expect((await cash(u1, "2020-01-01")).items).toEqual([]);
  });

  it("sinal de outra pessoa não entra; quem corrige a forma não leva o dinheiro", async () => {
    const id = await book();
    await pay(id, "pix", u2, 3000);
    await pay(id, "dinheiro", u1);
    const antes = await cash(u1);
    expect(antes.byMethod.dinheiro).toBe(6000);
    await pay(id, "cartao", u2);
    const depois = await cash(u1);
    expect(depois.totalCents).toBe(antes.totalCents);
  });

  it("pagamento desmarcado sai do caixa", async () => {
    const id = await book();
    const antes = (await cash(u2)).totalCents;
    await pay(id, "pix", u2);
    await withTenant(T, (tx) => core.setPayment(tx, id, null, u1));
    expect((await cash(u2)).totalCents).toBe(antes);
  });
});
