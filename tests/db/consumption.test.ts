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
    ({ appointmentProducts } = await import("@/db/schema"));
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

  describe("concluir com produtos usados", () => {
    let T: string, P: string, U: string;
    let conclude: typeof import("@/features/consumption/conclude");
    let appts: typeof import("@/features/appointments/core");
    let slot = 40;
    const newAppt = async (hoursFromNow: number) => {
      slot += 2;
      const s = (await admin`select id from services where tenant_id = ${T}`)[0].id;
      const c = (await admin`select id from clients where tenant_id = ${T}`)[0].id;
      // hoursFromNow só decide passado/futuro; o deslocamento por `slot` evita sobreposição na agenda
      const base = hoursFromNow < 0 ? -slot : slot;
      return (
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
          values (${T},${c},${s},now() + ${base} * interval '1 hour',now() + ${base + 1} * interval '1 hour',7000,'confirmed') returning id`
      )[0].id as string;
    };
    const stock = async () =>
      (await admin`select coalesce(sum(qty),0)::int as s from stock_moves where product_id = ${P}`)[0].s as number;
    const statusOf = async (id: string) => (await admin`select status from appointments where id = ${id}`)[0].status;
    const line = { productId: "", qty: 2, kind: "salon" as const, origin: "manual" as const };
    const run = (appointmentId: string, lines = [{ ...line, productId: P }]) =>
      withTenant(T, (tx) => conclude.concludeWithProducts(tx, { tenantId: T, appointmentId, lines, userId: U }));

    beforeAll(async () => {
      conclude = await import("@/features/consumption/conclude");
      appts = await import("@/features/appointments/core");
      const seeded = await seedTenant("Estúdio D");
      T = seeded.t;
      P = seeded.p;
      U = "u-consumo-d";
      await admin`insert into "user" (id, name, email) values (${U}, 'Marina', 'marina-consumo@t.test') on conflict (id) do nothing`;
      await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${P},'purchase',10)`;
    });

    it("conclui e baixa a quantidade escolhida", async () => {
      const a = await newAppt(-1);
      expect(await run(a, [{ ...line, productId: P }])).toMatchObject({ ok: true, data: { debited: 1 } });
      expect(await statusOf(a)).toBe("done");
      expect(await stock()).toBe(8);
    });

    it("sem produtos conclui e não grava nada", async () => {
      const a = await newAppt(-1);
      const before = await stock();
      expect(await run(a, [])).toMatchObject({ ok: true, data: { debited: 0, pendingClient: 0 } });
      expect(await statusOf(a)).toBe("done");
      expect(await stock()).toBe(before);
    });

    it("concluir duas vezes não baixa duas vezes", async () => {
      const a = await newAppt(-1);
      const before = await stock();
      await run(a);
      await run(a);
      expect(await stock()).toBe(before - 2);
    });

    it("horário futuro não conclui e não lança nada", async () => {
      const a = await newAppt(48);
      const before = await stock();
      expect(await run(a)).toMatchObject({ ok: false, code: "DONE_TOO_EARLY" });
      expect(await statusOf(a)).toBe("confirmed");
      expect(await stock()).toBe(before);
    });

    it("item Cliente de produto sem preço é recusado sem concluir", async () => {
      const a = await newAppt(-1);
      const [{ id: free }] = await admin`insert into products (tenant_id,name,use_kind) values (${T},'Cortesia','internal') returning id`;
      expect(await run(a, [{ ...line, productId: free, kind: "client" as never }])).toMatchObject({ ok: false });
      expect(await statusOf(a)).toBe("confirmed");
    });

    it("produto arquivado é recusado", async () => {
      const a = await newAppt(-1);
      const [{ id: old }] = await admin`insert into products (tenant_id,name,use_kind,active) values (${T},'Antigo','internal',false) returning id`;
      expect(await run(a, [{ ...line, productId: old }])).toMatchObject({ ok: false, code: "NOT_FOUND" });
    });

    it("reabrir o horário devolve o estoque uma vez só", async () => {
      const a = await newAppt(-1);
      const before = await stock();
      await run(a);
      expect(await stock()).toBe(before - 2);
      await withTenant(T, (tx) => appts.setStatus(tx, a, "confirmed", new Date(), U));
      expect(await stock()).toBe(before);
      await withTenant(T, (tx) => appts.setStatus(tx, a, "cancelled", new Date(), U));
      expect(await stock()).toBe(before);
    });
  });

  it("extrato do produto mostra quem lançou e o motivo", async () => {
    const core = await import("@/features/consumption/core");
    const products = await import("@/features/products/core");
    const seeded = await seedTenant("Estúdio E");
    const uid = "u-extrato";
    await admin`insert into "user" (id, name, email) values (${uid}, 'Lucas', 'lucas-extrato@t.test') on conflict (id) do nothing`;
    await withTenant(seeded.t, (tx) =>
      core.confirmConsumption(tx, {
        tenantId: seeded.t,
        appointmentId: seeded.a,
        items: [{ productId: seeded.p, qty: 1, kind: "salon", origin: "recipe", priceCents: 4500 }],
        createdBy: uid,
      }),
    );
    const rows = await withTenant(seeded.t, (tx) => products.productHistory(tx, seeded.p));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "internal_use", qty: -1, createdByName: "Lucas" });
    expect(rows[0].reason).toBe("Atendimento Ana Souza · Corte");
  });

  describe("receita do serviço", () => {
    let T: string, S: string, P: string, P2: string, core: typeof import("@/features/consumption/core");
    beforeAll(async () => {
      core = await import("@/features/consumption/core");
      const seeded = await seedTenant("Estúdio F");
      ({ t: T, s: S, p: P } = seeded);
      [{ id: P2 }] = await admin`insert into products (tenant_id,name,use_kind,price_cents) values (${T},'Creme','both',2000) returning id`;
    });

    it("salvar substitui a receita sem duplicar", async () => {
      await withTenant(T, (tx) =>
        core.saveRecipe(tx, T, S, [
          { productId: P, qty: 1, kind: "salon" },
          { productId: P2, qty: 2, kind: "salon" },
        ]),
      );
      await withTenant(T, (tx) => core.saveRecipe(tx, T, S, [{ productId: P, qty: 3, kind: "client" }]));
      const recipe = await withTenant(T, (tx) => core.getRecipe(tx, S));
      expect(recipe).toEqual([{ productId: P, name: "Balm", qty: 3, kind: "client" }]);
    });

    it("produto repetido na lista vira uma linha só", async () => {
      await withTenant(T, (tx) =>
        core.saveRecipe(tx, T, S, [
          { productId: P, qty: 1, kind: "salon" },
          { productId: P, qty: 4, kind: "salon" },
        ]),
      );
      expect(await withTenant(T, (tx) => core.getRecipe(tx, S))).toHaveLength(1);
    });

    it("receita vazia limpa tudo", async () => {
      await withTenant(T, (tx) => core.saveRecipe(tx, T, S, []));
      expect(await withTenant(T, (tx) => core.getRecipe(tx, S))).toEqual([]);
    });

    it("só o dono edita a receita", async () => {
      await admin`insert into "user" (id, name, email) values ('u-dono-r','Dona','dona-r@t.test'),('u-staff-r','Staff','staff-r@t.test') on conflict (id) do nothing`;
      await admin`insert into memberships (user_id, tenant_id, role) values ('u-dono-r', ${T}, 'owner'), ('u-staff-r', ${T}, 'professional') on conflict do nothing`;
      expect(await (await import("@/features/consumption/recipe-access")).canEditRecipe("u-dono-r", T)).toBe(true);
      expect(await (await import("@/features/consumption/recipe-access")).canEditRecipe("u-staff-r", T)).toBe(false);
      expect(await (await import("@/features/consumption/recipe-access")).canEditRecipe("ninguem", T)).toBe(false);
    });
  });
});
