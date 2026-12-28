// @vitest-environment node
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tabelas da venda de produtos (0177)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, cli: string, appt: string, prod: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let sql: typeof import("drizzle-orm").sql;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ sql } = await import("drizzle-orm"));
    admin = postgres(url!, { max: 1 });
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('A') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values ('B') returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,6000) returning id`;
    [{ id: appt }] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at)
      values (${T},${cli},${svc},6000,'2030-01-01 13:00Z','2030-01-01 14:00Z') returning id`;
    [{ id: prod }] =
      await admin`insert into products (tenant_id,name,price_cents) values (${T},'Pomada',4500) returning id`;
  });

  const sale = (over: Record<string, unknown> = {}) => {
    const v = {
      tenant_id: T,
      status: "awaiting",
      method: "pix_key",
      products_cents: 4500,
      service_cents: 0,
      total_cents: 4500,
      request_key: randomUUID(),
      appointment_id: null,
      client_id: null,
      ...over,
    } as Record<string, unknown>;
    return admin`insert into product_sales ${admin(v)} returning id`.then((r) => r[0].id as string);
  };
  const charge = (over: Record<string, unknown>) =>
    admin`insert into payments_online ${admin({
      tenant_id: T,
      amount_cents: 100,
      link_token_hash: randomUUID(),
      expires_at: new Date("2030-01-01"),
      ...over,
    } as Record<string, unknown>)}`;

  it("outro estabelecimento não lê nem grava a venda", async () => {
    await sale();
    const rows = await withTenant(T2, (tx) => tx.execute(sql`select id from product_sales`));
    expect(rows.length).toBe(0);
    await expect(
      withTenant(T2, (tx) =>
        tx.execute(sql`insert into product_sales (tenant_id,status,method,products_cents,total_cents,request_key)
          values (${T},'awaiting','pix_key',1,1,${randomUUID()})`),
      ),
    ).rejects.toThrow();
  });

  it("request_key repetida falha só no mesmo estabelecimento", async () => {
    const key = randomUUID();
    await sale({ request_key: key });
    await expect(sale({ request_key: key })).rejects.toThrow();
    await expect(sale({ tenant_id: T2, request_key: key })).resolves.toBeTruthy();
  });

  it("o mesmo item não baixa duas vezes", async () => {
    const move = () => admin`insert into stock_moves (tenant_id,product_id,kind,qty,tab_line_ref)
      values (${T},${prod},'sale',-1,'item-1')`;
    await move();
    await expect(move()).rejects.toThrow();
  });

  it("um só QR aberto com serviço por atendimento", async () => {
    const svcSale = { appointment_id: appt, products_cents: 0, service_cents: 6000, total_cents: 6000 };
    await sale(svcSale);
    await expect(sale(svcSale)).rejects.toThrow();
    await expect(sale({ appointment_id: appt })).resolves.toBeTruthy();
  });

  it("cobrança de venda não tem cliente nem horário; sinal exige cliente", async () => {
    const id = await sale();
    await expect(charge({ sale_id: id, client_id: cli, kind: "sale" })).rejects.toThrow();
    await expect(charge({ sale_id: id, appointment_id: appt, kind: "sale" })).rejects.toThrow();
    await expect(charge({ appointment_id: appt })).rejects.toThrow();
    await expect(charge({ sale_id: id, kind: "sale" })).resolves.toBeTruthy();
  });

  it("excluir cliente e horário mantém a venda", async () => {
    const id = await sale({ client_id: cli, appointment_id: appt });
    await admin`delete from appointments where id = ${appt}`;
    await admin`delete from clients where id = ${cli}`;
    const [row] = await admin`select client_id, appointment_id, tenant_id from product_sales where id = ${id}`;
    expect(row).toMatchObject({ client_id: null, appointment_id: null, tenant_id: T });
  });

  it("app_user não altera item de venda", async () => {
    const id = await sale();
    await admin`insert into product_sale_items (tenant_id,sale_id,product_id,name,qty,unit_cents)
      values (${T},${id},${prod},'Pomada',1,4500)`;
    await expect(
      withTenant(T, (tx) => tx.execute(sql`update product_sale_items set qty = 2`)),
    ).rejects.toThrow();
  });
});
