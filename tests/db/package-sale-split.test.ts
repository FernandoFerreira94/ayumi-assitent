// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("venda de pacote com desconto e sinal + restante (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, tpl: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let pk: typeof import("@/features/wallet/packages");

  // Modelo "pague 3 leve 4" sobre serviço de R$ 50 = R$ 150
  const sell = (extra: Record<string, unknown>) =>
    withTenant(T, (tx) =>
      pk.sellPackage(tx, { tenantId: T, clientId: cli, templateId: tpl, today: "2030-08-01", method: "pix", ...extra }),
    );
  const ledger = (id: string) =>
    admin`select kind, amount_cents, sessions from client_ledger where client_package_id = ${id} order by kind`;
  const row = async (id: string) =>
    (await admin`select price_cents, awaiting_cents, balance_cents, balance_link_at from client_packages where id = ${id}`)[0]!;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Split') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,5000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977774444') returning id`;
    tpl = (await withTenant(T, (tx) =>
      pk.createTemplate(tx, T, {
        kind: "pay_x",
        name: "Pague 3 leve 4",
        serviceIds: [svc],
        sessionsPaid: 3,
        sessionsTotal: 4,
        priceCents: 0,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }),
    ))!;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("priceCents com desconto grava o preço final e o pagamento", async () => {
    const r = await sell({ priceCents: 12000 });
    if (!r.ok) throw new Error("venda recusada");
    expect((await row(r.clientPackageId)).price_cents).toBe(12000);
    const l = await ledger(r.clientPackageId);
    expect(l.find((x) => x.kind === "payment")!.amount_cents).toBe(12000);
  });

  it("priceCents fora de 0 < x <= preço do modelo é bad_price", async () => {
    expect(await sell({ priceCents: 15001 })).toEqual({ ok: false, reason: "bad_price" });
    expect(await sell({ priceCents: 0 })).toEqual({ ok: false, reason: "bad_price" });
  });

  it("split pago: sessões + pagamento do sinal e balance_cents", async () => {
    const r = await sell({ split: { depositCents: 4500, balanceLinkAt: new Date("2030-08-20T12:00:00Z") } });
    if (!r.ok) throw new Error("venda recusada");
    const l = await ledger(r.clientPackageId);
    expect(l.map((x) => x.kind)).toEqual(["payment", "session_grant"]);
    expect(l.find((x) => x.kind === "payment")!.amount_cents).toBe(4500);
    const p = await row(r.clientPackageId);
    expect(p.balance_cents).toBe(10500);
    expect(p.balance_link_at).toEqual(new Date("2030-08-20T12:00:00Z"));
  });

  it("split com desconto compara o sinal com o preço final", async () => {
    const r = await sell({ priceCents: 12000, split: { depositCents: 4500, balanceLinkAt: null } });
    if (!r.ok) throw new Error("venda recusada");
    expect((await row(r.clientPackageId)).balance_cents).toBe(7500);
    expect(await sell({ priceCents: 12000, split: { depositCents: 12000, balanceLinkAt: null } })).toEqual({
      ok: false,
      reason: "bad_price",
    });
  });

  it("split por link: pendente, sem ledger; ao pagar o sinal o restante continua", async () => {
    const r = await sell({
      method: "link",
      link: { chargeCents: 4500, linkAt: null },
      split: { depositCents: 4500, balanceLinkAt: null },
    });
    if (!r.ok) throw new Error("venda recusada");
    const p = await row(r.clientPackageId);
    expect(p.awaiting_cents).toBe(4500);
    expect(p.balance_cents).toBe(10500);
    expect(await ledger(r.clientPackageId)).toHaveLength(0);
    await withTenant(T, (tx) =>
      pk.activatePaidPackage(tx, {
        clientPackageId: r.clientPackageId,
        paidCents: 4500,
        method: "pix",
        paidOn: "2030-08-02",
        externalId: "mp-split-1",
      }),
    );
    const after = await row(r.clientPackageId);
    expect(after.awaiting_cents).toBeNull();
    expect(after.balance_cents).toBe(10500);
    expect((await ledger(r.clientPackageId)).map((x) => x.kind)).toEqual(["payment", "session_grant"]);
  });

  it("split por link com chargeCents diferente do sinal é bad_price", async () => {
    expect(
      await sell({
        method: "link",
        link: { chargeCents: 15000, linkAt: null },
        split: { depositCents: 4500, balanceLinkAt: null },
      }),
    ).toEqual({ ok: false, reason: "bad_price" });
  });

  it("split com sinal 15000 ou 0 é bad_price", async () => {
    expect(await sell({ split: { depositCents: 15000, balanceLinkAt: null } })).toEqual({
      ok: false,
      reason: "bad_price",
    });
    expect(await sell({ split: { depositCents: 0, balanceLinkAt: null } })).toEqual({
      ok: false,
      reason: "bad_price",
    });
  });

  it("clientPackageList devolve o restante e balanceLinkExpired", async () => {
    const r = await sell({ split: { depositCents: 4500, balanceLinkAt: null } });
    if (!r.ok) throw new Error("venda recusada");
    const get = async () => (await withTenant(T, (tx) => pk.clientPackageList(tx, cli, "2030-08-01"))).find((p) => p.id === r.clientPackageId)!;
    let p = await get();
    expect(p.balanceCents).toBe(10500);
    expect(p.balanceLinkExpired).toBe(false);
    await admin`insert into payments_online (tenant_id, client_package_id, client_id, amount_cents, kind, status, link_token_hash, expires_at)
      values (${T}, ${r.clientPackageId}, ${cli}, 10500, 'package_balance', 'expired', 'split-exp-1', now() - interval '1 day')`;
    p = await get();
    expect(p.balanceLinkExpired).toBe(true);
  });
});
