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

  describe("confirmar e desfazer (Salão baixa)", () => {
    let T: string, P: string, P2: string, U: string, core: typeof import("@/features/consumption/core");
    const item = (productId: string, kind: "client" | "salon" = "salon", qty = 1) => ({
      productId,
      qty,
      kind,
      origin: "manual" as const,
      priceCents: 4500,
    });
    const stock = async (p: string) =>
      (await admin`select coalesce(sum(qty),0)::int as s from stock_moves where product_id = ${p}`)[0].s as number;
    let slot = 3;
    // Cada horário em uma hora própria: a agenda não aceita sobreposição
    const newAppt = async (t: string) => {
      slot += 2;
      const s = (await admin`select id from services where tenant_id = ${t}`)[0].id;
      const c = (await admin`select id from clients where tenant_id = ${t}`)[0].id;
      return (
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
          values (${t},${c},${s},now() - ${slot} * interval '1 hour',now() - ${slot - 1} * interval '1 hour',7000,'confirmed') returning id`
      )[0].id as string;
    };

    beforeAll(async () => {
      core = await import("@/features/consumption/core");
      const seeded = await seedTenant("Estúdio C");
      T = seeded.t;
      P = seeded.p;
      [{ id: P2 }] = await admin`insert into products (tenant_id,name,use_kind,price_cents) values (${T},'Óleo','both',3000) returning id`;
      U = "u-consumo";
      await admin`insert into "user" (id, name, email) values (${U}, 'Lucas', 'lucas-consumo@t.test') on conflict (id) do nothing`;
      await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${P},'purchase',10),(${T},${P2},'purchase',10)`;
    });

    it("concluir baixa o Salão e guarda quem lançou", async () => {
      const a = await newAppt(T);
      const r = await withTenant(T, (tx) =>
        core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P)], createdBy: U }),
      );
      expect(r).toEqual({ debited: 1, pendingClient: 0 });
      expect(await stock(P)).toBe(9);
      const [m] = await admin`select created_by, reason, appointment_id from stock_moves where appointment_id = ${a}`;
      expect(m.created_by).toBe(U);
      expect(m.reason).toContain("Ana Souza");
      expect(m.reason).toContain("Corte");
      const [row] = await admin`select state, created_by from appointment_products where appointment_id = ${a}`;
      expect(row).toMatchObject({ state: "debited", created_by: U });
    });

    it("item Cliente fica pendente e não baixa estoque", async () => {
      const a = await newAppt(T);
      const r = await withTenant(T, (tx) =>
        core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P2, "client", 2)], createdBy: U }),
      );
      expect(r).toEqual({ debited: 0, pendingClient: 1 });
      expect(await stock(P2)).toBe(10);
    });

    it("confirmar duas vezes baixa uma", async () => {
      const a = await newAppt(T);
      const before = await stock(P);
      const run = () =>
        withTenant(T, (tx) =>
          core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P)], createdBy: U }),
        );
      await run();
      expect(await run()).toEqual({ debited: 0, pendingClient: 0 });
      expect(await stock(P)).toBe(before - 1);
    });

    it("duas confirmações simultâneas: estoque −1", async () => {
      const a = await newAppt(T);
      const before = await stock(P);
      const run = () =>
        withTenant(T, (tx) =>
          core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P)], createdBy: U }),
        );
      await Promise.all([run(), run()]);
      expect(await stock(P)).toBe(before - 1);
    });

    it("desfazer devolve uma vez e libera lançar de novo", async () => {
      const a = await newAppt(T);
      const before = await stock(P);
      await withTenant(T, (tx) =>
        core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P)], createdBy: U }),
      );
      expect(await withTenant(T, (tx) => core.undoConsumption(tx, T, a, U))).toBe(1);
      expect(await stock(P)).toBe(before);
      expect(await withTenant(T, (tx) => core.undoConsumption(tx, T, a, U))).toBe(0);
      expect(await stock(P)).toBe(before);
      const [{ state }] = await admin`select state from appointment_products where appointment_id = ${a}`;
      expect(state).toBe("cancelled");
      await withTenant(T, (tx) =>
        core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(P)], createdBy: U }),
      );
      expect(await stock(P)).toBe(before - 1);
    });

    it("estoque zerado só avisa: baixa e fica negativo", async () => {
      const a = await newAppt(T);
      const [{ id: p3 }] = await admin`insert into products (tenant_id,name,use_kind) values (${T},'Sem saldo','internal') returning id`;
      await withTenant(T, (tx) =>
        core.confirmConsumption(tx, { tenantId: T, appointmentId: a, items: [item(p3)], createdBy: U }),
      );
      expect(await stock(p3)).toBe(-1);
    });
  });
});
