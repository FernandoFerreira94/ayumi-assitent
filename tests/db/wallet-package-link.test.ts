// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("pacote vendido por link (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, tpl: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let pk: typeof import("@/features/wallet/packages");

  const link = { chargeCents: 15000, linkAt: new Date("2030-08-05T12:00:00Z") };
  const sellLink = (l: { chargeCents: number; linkAt: Date | null } = link) =>
    withTenant(T, (tx) =>
      pk.sellPackage(tx, {
        tenantId: T,
        clientId: cli,
        templateId: tpl,
        method: "link",
        today: "2030-08-01",
        link: l,
      }),
    );
  const ledger = (id: string) =>
    admin`select kind, amount_cents, method, external_id from client_ledger where client_package_id = ${id} order by kind`;
  const list = () => withTenant(T, (tx) => pk.clientPackageList(tx, cli, "2030-08-01"));
  const pay = (clientPackageId: string, externalId: string, method: "pix" | "cartao" = "pix") => ({
    clientPackageId,
    paidCents: 15000,
    method,
    paidOn: "2030-08-11",
    externalId,
  });

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
    await admin.unsafe("truncate tenants cascade");
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Link') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,5000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977773333') returning id`;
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
  afterAll(async () => admin.end());

  it('link sale creates package with no ledger rows and payState "scheduled"', async () => {
    const r = await sellLink();
    if (!r.ok) throw new Error(r.reason);
    expect(await ledger(r.clientPackageId)).toHaveLength(0);
    const p = (await list()).find((x) => x.id === r.id);
    expect(p).toMatchObject({ payState: "scheduled", awaitingCents: 15000, left: 0 });
    expect(p!.linkAt).toEqual(link.linkAt);
  });

  it('link sale without linkAt and with linkSentAt is "awaiting"', async () => {
    const r = await sellLink({ chargeCents: 15000, linkAt: null });
    if (!r.ok) throw new Error(r.reason);
    await admin`update client_packages set link_sent_at = now() where id = ${r.clientPackageId}`;
    const p = (await list()).find((x) => x.id === r.id);
    expect(p).toMatchObject({ payState: "awaiting", awaitingCents: 15000, linkAt: null });
  });

  it("activatePaidPackage grants sessions once", async () => {
    const r = await sellLink();
    if (!r.ok) throw new Error(r.reason);
    const p = pay(r.clientPackageId, "mp-1");
    expect(await withTenant(T, (tx) => pk.activatePaidPackage(tx, p))).toBe("activated");
    expect(await withTenant(T, (tx) => pk.activatePaidPackage(tx, p))).toBe("already");
    const rows = await ledger(r.clientPackageId);
    expect(rows.filter((x) => x.kind === "session_grant")).toHaveLength(1);
    expect(rows.filter((x) => x.kind === "payment")).toMatchObject([
      { amount_cents: 15000, method: "pix", external_id: "mp-1" },
    ]);
    const [row] =
      await admin`select awaiting_cents, link_at, expires_on::text from client_packages where id = ${r.clientPackageId}`;
    expect(row).toMatchObject({ awaiting_cents: null, link_at: null });
    // validade conta do pagamento: 90 dias padrão, 11/08 + 90 = 09/11
    expect(row!.expires_on).toBe("2030-11-09");
  });

  it('activatePaidPackage on cancelled returns "cancelled" and grants nothing', async () => {
    const r = await sellLink();
    if (!r.ok) throw new Error(r.reason);
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, r.clientPackageId))).toBe("cancelled");
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, r.clientPackageId))).toBe("already");
    const out = await withTenant(T, (tx) => pk.activatePaidPackage(tx, pay(r.clientPackageId, "mp-2", "cartao")));
    expect(out).toBe("cancelled");
    expect(await ledger(r.clientPackageId)).toHaveLength(0);
    expect((await list()).find((x) => x.id === r.id)).toBeUndefined();
  });

  it('cancelPendingPackage on paid returns "already_paid"', async () => {
    const r = await sellLink();
    if (!r.ok) throw new Error(r.reason);
    await withTenant(T, (tx) => pk.activatePaidPackage(tx, pay(r.clientPackageId, "mp-3")));
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, r.clientPackageId))).toBe("already_paid");
  });

  it("pix sale keeps working: payment + session_grant, payState paid", async () => {
    const r = await withTenant(T, (tx) =>
      pk.sellPackage(tx, { tenantId: T, clientId: cli, templateId: tpl, method: "pix", today: "2030-08-01" }),
    );
    if (!r.ok) throw new Error(r.reason);
    const rows = await ledger(r.clientPackageId);
    expect(rows.map((x) => x.kind).sort()).toEqual(["payment", "session_grant"]);
    const p = (await list()).find((x) => x.id === r.id);
    expect(p).toMatchObject({ payState: "paid", awaitingCents: null, left: 4 });
  });

  it("lista de vendidos: traz pendente com o estado, oculta cancelado e informa o valor pago", async () => {
    const pending = await sellLink();
    const cancelled = await sellLink();
    const paid = await sellLink({ chargeCents: 12345, linkAt: null });
    if (!pending.ok || !cancelled.ok || !paid.ok) throw new Error("venda");
    await withTenant(T, (tx) => pk.cancelPendingPackage(tx, cancelled.clientPackageId));
    await withTenant(T, (tx) => pk.activatePaidPackage(tx, { ...pay(paid.clientPackageId, "mp-sold"), paidCents: 12345 }));
    const sold = await withTenant(T, (tx) => pk.listSoldPackages(tx));
    expect(sold.find((x) => x.id === cancelled.clientPackageId)).toBeUndefined();
    expect(sold.find((x) => x.id === pending.clientPackageId)).toMatchObject({
      payState: "scheduled",
      awaitingCents: 15000,
      paidCents: 0,
    });
    expect(sold.find((x) => x.id === paid.clientPackageId)).toMatchObject({ payState: "paid", paidCents: 12345 });
    const mine = (await list()).find((x) => x.id === paid.clientPackageId);
    expect(mine?.paidCents).toBe(12345);
  });

  it("lista de vendidos: traz o restante a receber e o link do restante", async () => {
    const paid = await sellLink({ chargeCents: 12345, linkAt: null });
    if (!paid.ok) throw new Error("venda");
    await withTenant(T, (tx) => pk.activatePaidPackage(tx, { ...pay(paid.clientPackageId, "mp-bal"), paidCents: 12345 }));
    await admin`update client_packages set balance_cents = 10500 where id = ${paid.clientPackageId}`;
    const sold = await withTenant(T, (tx) => pk.listSoldPackages(tx));
    expect(sold.find((x) => x.id === paid.clientPackageId)).toMatchObject({
      balanceCents: 10500,
      balanceLinkAt: null,
      balanceLinkExpired: false,
    });
    const plain = sold.find((x) => x.balanceCents === null);
    expect(plain).toMatchObject({ balanceCents: null, balanceLinkExpired: false });
  });
});
