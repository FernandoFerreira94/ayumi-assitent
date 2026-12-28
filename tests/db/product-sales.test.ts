// @vitest-environment node
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaleDraft } from "@/features/sales/rules";

const session = vi.hoisted(() => ({
  tenantId: "",
  userId: "u1",
  role: "owner" as "owner" | "admin" | "professional" | "reception",
  professionalId: null as string | null,
  readOnly: false,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ ...session });
  const writable = async () => {
    if (session.readOnly) throw Object.assign(new Error("ro"), { code: "ACCOUNT_READ_ONLY" });
    return who();
  };
  return { requireTenant: who, requireWritableTenant: writable };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date();

d("venda de produtos (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string, pro: string, other: string, pomada: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/sales/core");
  let actions: typeof import("@/features/sales/actions");
  let products: typeof import("@/features/products/core");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/sales/core");
    actions = await import("@/features/sales/actions");
    products = await import("@/features/products/core");
    admin = postgres(url!, { max: 1 });
    await admin`insert into "user" (id,name,email) values ('u1','Dona','u1@teste.dev'), ('u2','Prof','u2@teste.dev')
      on conflict do nothing`;
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, card_fee_bps, pix_key) values ('Studio', 500, 'ana@pix.com') returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,6000) returning id`;
    const pros = await admin`select id from professionals where tenant_id = ${T}`;
    pro = pros[0]?.id ?? (await admin`insert into professionals (tenant_id,display_name) values (${T},'Bia') returning id`)[0].id;
    [{ id: other }] = await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Caio',1) returning id`;
    [{ id: pomada }] =
      await admin`insert into products (tenant_id,name,price_cents,cost_cents) values (${T},'Pomada',4500,2200) returning id`;
    await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${pomada},'purchase',20)`;
    Object.assign(session, { tenantId: T, userId: "u1", role: "owner", professionalId: null, readOnly: false });
  });

  const who = () => ({ tenantId: T, userId: "u1" });
  const draft = (over: Partial<SaleDraft> = {}): SaleDraft => ({
    requestKey: randomUUID(),
    items: [{ productId: pomada, qty: 2 }],
    discountCents: 0,
    clientId: null,
    appointmentId: null,
    chargeService: false,
    method: "dinheiro",
    expectedTotalCents: 9000,
    ...over,
  });
  const serviceOnly = (appointmentId: string, cents: number, over: Partial<SaleDraft> = {}) =>
    draft({ items: [], appointmentId, chargeService: true, expectedTotalCents: cents, ...over });
  const sell = (d: SaleDraft = draft()) => withTenant(T, (tx) => core.createSale(tx, who(), d, NOW));
  const appt = async (over: { status?: string; professional?: string; hours?: number } = {}) => {
    const start = new Date(NOW.getTime() + (over.hours ?? 0) * 3_600_000);
    return (
      await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,price_cents,starts_at,ends_at,status)
      values (${T},${cli},${svc},${over.professional ?? pro},6000,${start},${new Date(start.getTime() + 3_600_000)},${over.status ?? "confirmed"})
      returning id`
    )[0].id as string;
  };
  const stockOf = async () =>
    Number((await admin`select coalesce(sum(qty),0) as n from stock_moves where product_id = ${pomada}`)[0].n);
  const count = async (table: "client_ledger" | "product_sales") =>
    Number((await admin`select count(*) as n from ${admin(table)} where tenant_id = ${T}`)[0].n);
  const paidOf = async (id: string) =>
    Number(
      (await admin`select coalesce(sum(amount_cents),0) as n from client_ledger where appointment_id = ${id}`)[0].n,
    );
  const sale = async (id: string) => (await admin`select * from product_sales where id = ${id}`)[0];
  const totals = () =>
    withTenant(T, (tx) => core.salesTotals(tx, [new Date(NOW.getTime() - 86_400_000), new Date(NOW.getTime() + 86_400_000)]));
  const settle = (id: string) =>
    withTenant(T, (tx) => core.settleSale(tx, id, { paymentId: null, userId: "u1" }, NOW));
  const cancel = (id: string) => withTenant(T, (tx) => core.cancelSale(tx, id, "u1", NOW));
  const month = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(NOW).slice(0, 7);

  it("avulsa em dinheiro, sem cliente", async () => {
    const r = await sell();
    expect(r.status).toBe("paid");
    expect(await stockOf()).toBe(18);
    expect(await count("client_ledger")).toBe(0);
    expect(await totals()).toEqual({ netCents: 9000, costCents: 4400, feeCents: 0, missingCost: 0 });
  });

  it("mesma requestKey duas vezes, em paralelo: uma venda", async () => {
    const d = draft();
    const [a, b] = await Promise.all([sell(d), sell(d)]);
    expect(a.saleId).toBe(b.saleId);
    expect(await count("product_sales")).toBe(1);
    expect(await stockOf()).toBe(18);
  });

  it("preço mudou: SALE_CHANGED e nada gravado", async () => {
    await expect(sell(draft({ expectedTotalCents: 8800 }))).rejects.toMatchObject({ code: "SALE_CHANGED" });
    expect(await count("product_sales")).toBe(0);
  });

  it("aguardando: baixa só ao confirmar, uma vez", async () => {
    const r = await sell(draft({ method: "pix_key" }));
    expect(r.status).toBe("awaiting");
    expect(await stockOf()).toBe(20);
    expect((await Promise.all([settle(r.saleId), settle(r.saleId)])).sort()).toEqual(["duplicate", "paid"]);
    expect(await stockOf()).toBe(18);
  });

  it("com atendimento que já tem sinal: cobra o que falta", async () => {
    const id = await appt();
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${cli},${id},'payment',2000,'pix')`;
    const r = await sell(draft({ appointmentId: id, chargeService: true, expectedTotalCents: 13000 }));
    expect(await sale(r.saleId)).toMatchObject({ service_cents: 4000, client_id: cli });
    expect(await paidOf(id)).toBe(6000);
    const [a] = await admin`select paid_at from appointments where id = ${id}`;
    expect(a.paid_at).not.toBeNull();
    const [l] = await admin`select sale_id from client_ledger where amount_cents = 4000`;
    expect(l.sale_id).toBe(r.saleId);
  });

  it("concluído com baixa automática: troca pela venda sem dobrar", async () => {
    const id = await appt({ status: "done", hours: -2 });
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,reason) values (${T},${cli},${id},'payment',6000,'Recebido ao concluir')`;
    await sell(serviceOnly(id, 6000));
    expect(await paidOf(id)).toBe(6000);
  });

  it("vincular sem cobrar o serviço não mexe no extrato", async () => {
    const id = await appt();
    const r = await sell(draft({ appointmentId: id }));
    expect(await sale(r.saleId)).toMatchObject({ appointment_id: id, service_cents: 0, client_id: cli });
    expect(await count("client_ledger")).toBe(0);
  });

  it("só serviço: sem estoque, fora da lista de vendas e dos totais", async () => {
    const id = await appt();
    await sell(serviceOnly(id, 6000));
    expect(await paidOf(id)).toBe(6000);
    expect(await stockOf()).toBe(20);
    expect(await withTenant(T, (tx) => core.listSales(tx, month()))).toEqual([]);
    expect((await totals()).netCents).toBe(0);
  });

  it("separado: produtos primeiro, serviço depois", async () => {
    const id = await appt();
    await sell(draft({ appointmentId: id }));
    const preview = await withTenant(T, (tx) => core.previewSale(tx, serviceOnly(id, 6000)));
    expect(preview).toMatchObject({ dueCents: 6000, totalCents: 6000 });
    await sell(serviceOnly(id, 6000));
    const after = await withTenant(T, (tx) => core.previewSale(tx, draft({ appointmentId: id })));
    expect(after.dueCents).toBe(0);
  });

  it("dois QR só do serviço: o segundo recebe o primeiro", async () => {
    const id = await appt();
    const got = await Promise.allSettled([
      sell(serviceOnly(id, 6000, { method: "qr_mp" })),
      sell(serviceOnly(id, 6000, { method: "qr_mp" })),
    ]);
    const ok = got.find((g) => g.status === "fulfilled") as PromiseFulfilledResult<{ saleId: string }>;
    const no = got.find((g) => g.status === "rejected") as PromiseRejectedResult;
    expect(no.reason).toMatchObject({ code: "SALE_OPEN", saleId: ok.value.saleId });
    expect(await count("product_sales")).toBe(1);
  });

  it("só serviço de atendimento já pago: SALE_CHANGED", async () => {
    const id = await appt();
    await sell(serviceOnly(id, 6000));
    await expect(sell(serviceOnly(id, 6000))).rejects.toMatchObject({ code: "SALE_CHANGED" });
  });

  it("o que dá para vender: profissional só vê os próprios horários", async () => {
    const mine = await appt({ professional: pro });
    await appt({ professional: other, hours: 1 });
    await sell(serviceOnly(mine, 6000));
    const all = await withTenant(T, (tx) => core.sellOptions(tx, { role: "owner", professionalId: null }, NOW));
    expect(all.today.length).toBeGreaterThanOrEqual(1);
    const own = await withTenant(T, (tx) =>
      core.sellOptions(tx, { role: "professional", professionalId: pro, userId: "u2" }, NOW),
    );
    expect(own.today.map((t) => t.id)).toEqual([mine]);
    expect(own.today[0].dueCents).toBe(0);
    expect(own.products[0]).toMatchObject({ name: "Pomada", stock: 20 });
  });

  it("aluguel: não cobra o serviço, vende produto", async () => {
    await admin`update professionals set bond = 'rent' where id = ${other}`;
    const id = await appt({ professional: other });
    await expect(sell(serviceOnly(id, 6000))).rejects.toMatchObject({ code: "SALE_RENT" });
    await expect(sell(draft({ appointmentId: id }))).resolves.toMatchObject({ status: "paid" });
  });

  it("cartão: taxa dos produtos na venda, a do serviço no extrato", async () => {
    const id = await appt();
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${cli},${id},'payment',2000,'pix')`;
    const r = await sell(draft({ appointmentId: id, chargeService: true, method: "cartao", expectedTotalCents: 13000 }));
    expect((await sale(r.saleId)).fee_cents).toBe(450);
    const [l] = await admin`select fee_cents from client_ledger where sale_id = ${r.saleId}`;
    expect(l.fee_cents).toBe(200);
  });

  it("vende mais do que há: estoque fica negativo", async () => {
    await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${pomada},'loss',-19)`;
    await sell();
    expect(await stockOf()).toBe(-1);
  });

  it("cancelar venda paga devolve estoque e desfaz o serviço", async () => {
    const id = await appt();
    const r = await sell(draft({ appointmentId: id, chargeService: true, expectedTotalCents: 15000 }));
    expect(await cancel(r.saleId)).toBe("cancelled");
    expect(await stockOf()).toBe(20);
    expect(await paidOf(id)).toBe(0);
    expect((await totals()).netCents).toBe(0);
    const [a] = await admin`select paid_at from appointments where id = ${id}`;
    expect(a.paid_at).toBeNull();
    expect(await cancel(r.saleId)).toBe("closed");
    expect(await stockOf()).toBe(20);
  });

  it("cancelar venda aguardando não mexe no estoque", async () => {
    const r = await sell(draft({ method: "pix_key" }));
    expect(await cancel(r.saleId)).toBe("cancelled");
    expect(await admin`select id from stock_moves where kind <> 'purchase'`).toHaveLength(0);
  });

  it("excluir produto com venda aberta arquiva e a venda conclui", async () => {
    await admin`delete from stock_moves`;
    const r = await sell(draft({ method: "pix_key" }));
    expect(await withTenant(T, (tx) => products.deleteProduct(tx, pomada))).toBe("archived");
    expect(await settle(r.saleId)).toBe("paid");
  });

  it("horário cancelado com QR aberto: o serviço vira crédito", async () => {
    const id = await appt();
    const r = await sell(serviceOnly(id, 6000, { method: "pix_key" }));
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
    expect(await settle(r.saleId)).toBe("paid");
    expect(await paidOf(id)).toBe(0);
    const [l] = await admin`select amount_cents from client_ledger where appointment_id is null and client_id = ${cli}`;
    expect(l.amount_cents).toBe(6000);
  });

  it("cliente e horário excluídos: conclui e baixa o estoque", async () => {
    const id = await appt();
    const r = await sell(draft({ appointmentId: id, chargeService: true, method: "pix_key", expectedTotalCents: 15000 }));
    await admin`delete from appointments where id = ${id}`;
    await admin`delete from clients where id = ${cli}`;
    expect(await settle(r.saleId)).toBe("paid");
    expect(await stockOf()).toBe(18);
  });

  it("conferir: entreguei vale a venda; devolvi não baixa", async () => {
    const a = await sell(draft({ method: "pix_key" }));
    const b = await sell(draft({ method: "pix_key" }));
    await admin`update product_sales set status = 'review'`;
    const resolve = (id: string, c: "delivered" | "returned") =>
      withTenant(T, (tx) => core.resolveReview(tx, id, c, "u1"));
    expect(await resolve(a.saleId, "delivered")).toBe("paid");
    expect(await resolve(b.saleId, "returned")).toBe("refunded");
    expect(await stockOf()).toBe(18);
  });

  it("detalhe e devolução do estoque de venda devolvida", async () => {
    const r = await sell();
    await admin`update product_sales set status = 'refunded'`;
    const detail = () => withTenant(T, (tx) => core.saleDetail(tx, r.saleId));
    expect(await detail()).toMatchObject({ summary: "Pomada (2)", stockReturned: false, createdBy: "u1" });
    await withTenant(T, (tx) => core.returnSaleStock(tx, r.saleId, "u1"));
    await withTenant(T, (tx) => core.returnSaleStock(tx, r.saleId, "u1"));
    expect(await stockOf()).toBe(20);
    expect((await detail())!.stockReturned).toBe(true);
  });

  describe("actions", () => {
    const asProfessional = () =>
      Object.assign(session, { userId: "u2", role: "professional", professionalId: pro });

    it("profissional vende no próprio atendimento e não no de outra pessoa", async () => {
      const mine = await appt({ professional: pro });
      const theirs = await appt({ professional: other, hours: 2 });
      asProfessional();
      expect(await actions.createSaleAction(draft({ appointmentId: mine }))).toMatchObject({ ok: true });
      expect(await actions.createSaleAction(draft({ appointmentId: theirs }))).toMatchObject({
        ok: false,
        code: "FORBIDDEN",
      });
    });

    it("profissional não cancela venda de outra pessoa", async () => {
      const r = await sell(draft({ method: "pix_key" }));
      asProfessional();
      expect(await actions.cancelSaleAction(r.saleId)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    });

    it("venda paga cancela pelo dono", async () => {
      const r = await sell();
      expect(await actions.cancelSaleAction(r.saleId)).toMatchObject({ ok: true });
      expect(await actions.cancelSaleAction(r.saleId)).toMatchObject({ ok: false, code: "SALE_CLOSED" });
    });

    it("conta em leitura não vende", async () => {
      session.readOnly = true;
      expect(await actions.createSaleAction(draft())).toMatchObject({ ok: false, code: "ACCOUNT_READ_ONLY" });
    });

    it("gerente não recebe custo", async () => {
      const r = await sell();
      session.role = "admin";
      const got = await actions.saleDetailAction(r.saleId);
      expect(got.ok && got.data.items[0].unitCostCents).toBeNull();
      expect(got.ok && got.data.profitCents).toBeNull();
    });
  });
});
