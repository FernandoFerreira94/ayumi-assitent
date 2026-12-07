// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("consumo de produtos no atendimento: banco (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, productA: string, apptA: string, serviceA: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let appointmentProducts: typeof import("@/db/schema").appointmentProducts;
  let stockMoves: typeof import("@/db/schema").stockMoves;

  const seedTenant = async (name: string) => {
    const [{ id: t }] = await admin`insert into tenants (name) values (${name}) returning id`;
    const [{ id: s }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Corte',60,7000) returning id`;
    const [{ id: c }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${t},'Ana Souza',${"+5511" + Math.floor(Math.random() * 1e8)}) returning id`;
    const [{ id: p }] =
      await admin`insert into products (tenant_id,name,use_kind,price_cents) values (${t},'Balm','both',4500) returning id`;
    const [{ id: a }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${t},${c},${s},now() - interval '2 hours',now() - interval '1 hour',7000,'confirmed') returning id`;
    return { t: t as string, s: s as string, p: p as string, a: a as string };
  };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ appointmentProducts, stockMoves } = await import("@/db/schema"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const a = await seedTenant("Estúdio A");
    ({ t: A, p: productA, a: apptA, s: serviceA } = a);
    B = (await seedTenant("Estúdio B")).t;
  });
  afterAll(async () => admin.end());

  it("tenant B não enxerga lançamento do A", async () => {
    await withTenant(A, (tx) =>
      tx.insert(appointmentProducts).values({
        tenantId: A,
        appointmentId: apptA,
        productId: productA,
        qty: 1,
        kind: "salon",
        origin: "manual",
      }),
    );
    expect(await withTenant(A, (tx) => tx.select().from(appointmentProducts))).toHaveLength(1);
    expect(await withTenant(B, (tx) => tx.select().from(appointmentProducts))).toHaveLength(0);
  });

  it("mesmo produto Salão no mesmo horário não duplica a baixa", async () => {
    const baixa = () =>
      withTenant(A, (tx) =>
        tx.insert(stockMoves).values({
          tenantId: A,
          productId: productA,
          kind: "internal_use",
          qty: -1,
          appointmentId: apptA,
        }),
      );
    await baixa();
    await expect(baixa()).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("estorno da baixa não cai no índice de baixa única", async () => {
    const [orig] = await admin`select id from stock_moves where appointment_id = ${apptA} and kind = 'internal_use'`;
    await withTenant(A, (tx) =>
      tx.insert(stockMoves).values({
        tenantId: A,
        productId: productA,
        kind: "internal_use",
        qty: 1,
        appointmentId: apptA,
        reversesId: orig.id,
      }),
    );
    const rows = await admin`select qty from stock_moves where appointment_id = ${apptA} order by qty`;
    expect(rows.map((r) => r.qty)).toEqual([-1, 1]);
  });

  it("qty 0 e 100 são recusadas", async () => {
    for (const qty of [0, 100]) {
      await expect(
        admin`insert into appointment_products (tenant_id,appointment_id,product_id,qty,kind,origin)
          values (${A},${apptA},${productA},${qty},'client','manual')`,
      ).rejects.toMatchObject({ code: "23514" });
      await expect(
        admin`insert into service_products (tenant_id,service_id,product_id,qty) values (${A},${serviceA},${productA},${qty})`,
      ).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("não aceita produto ou horário de outro estúdio", async () => {
    const otherProduct = (await admin`select id from products where tenant_id = ${B}`)[0].id;
    await expect(
      admin`insert into appointment_products (tenant_id,appointment_id,product_id,qty,kind,origin)
        values (${A},${apptA},${otherProduct},1,'client','manual')`,
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("lançamento cancelado libera o mesmo produto de novo; ativo duplicado não", async () => {
    const ins = () =>
      admin`insert into appointment_products (tenant_id,appointment_id,product_id,qty,kind,origin)
        values (${A},${apptA},${productA},1,'client','manual')`;
    await ins();
    await expect(ins()).rejects.toMatchObject({ code: "23505" });
    await admin`update appointment_products set state = 'cancelled' where kind = 'client'`;
    await ins();
  });

  it("receita: um produto por serviço", async () => {
    const ins = () =>
      admin`insert into service_products (tenant_id,service_id,product_id,qty) values (${A},${serviceA},${productA},1)`;
    await ins();
    await expect(ins()).rejects.toMatchObject({ code: "23505" });
  });
});
