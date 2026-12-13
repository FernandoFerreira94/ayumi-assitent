// @vitest-environment node
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("horário que segura sessão de pacote ainda não pago (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, svc2: string, cli: string, tpl: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let pk: typeof import("@/features/wallet/packages");
  let core: typeof import("@/features/appointments/core");
  let hour = 9;

  const sellLink = () =>
    withTenant(T, (tx) =>
      pk.sellPackage(tx, {
        tenantId: T,
        clientId: cli,
        templateId: tpl,
        method: "link",
        today: "2030-08-01",
        link: { chargeCents: 15000, linkAt: null },
      }),
    );
  const book = () =>
    withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId: cli,
        serviceIds: [svc],
        date: "2030-08-02",
        time: `${String(hour++).padStart(2, "0")}:00`,
      }),
    );
  const appt = async (id: string) =>
    (await admin`select client_package_id, price_cents, paid_at from appointments where id = ${id}`)[0]!;
  const kinds = (id: string) =>
    admin`select kind from client_ledger where appointment_id = ${id} order by created_at, kind`;
  const list = () => withTenant(T, (tx) => pk.clientPackageList(tx, cli, "2030-08-02"));
  const dropOld = () => admin`update client_packages set cancelled_at = now() where client_id = ${cli}`;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    pk = await import("@/features/wallet/packages");
    core = await import("@/features/appointments/core");
    admin = postgres(url!, { max: 1 });
    await admin.unsafe("truncate tenants cascade");
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Pendente') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,5000) returning id`;
    [{ id: svc2 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmalte',30,3000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977775555') returning id`;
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

  it("booking reserves a session of a pending link package", async () => {
    const s = await sellLink();
    if (!s.ok) throw new Error(s.reason);
    const r = await book();
    if (!r.ok) throw new Error(r.code);
    expect(r.data.session).toMatchObject({ name: "Pague 3 leve 4", left: 3, total: 4 });
    expect(await appt(r.data.id)).toMatchObject({ client_package_id: s.clientPackageId, price_cents: 3750 });
    expect((await kinds(r.data.id)).map((k) => k.kind)).toEqual(["session_reserve"]);
    const p = (await list()).find((x) => x.id === s.clientPackageId)!;
    expect(p).toMatchObject({ payState: "awaiting", left: 0, usable: 3 });
  });

  it("activatePaidPackage after a reserve leaves sessions_total − 1", async () => {
    await dropOld();
    const s = await sellLink();
    if (!s.ok) throw new Error(s.reason);
    const r = await book();
    if (!r.ok) throw new Error(r.code);
    await withTenant(T, (tx) =>
      pk.activatePaidPackage(tx, {
        clientPackageId: s.clientPackageId,
        paidCents: 15000,
        method: "pix",
        paidOn: "2030-08-02",
        externalId: "mp-pend-1",
      }),
    );
    const p = (await list()).find((x) => x.id === s.clientPackageId)!;
    expect(p).toMatchObject({ payState: "paid", left: 3, usable: 3 });
  });

  it("cancelPendingPackage returns the session and detaches the appointment", async () => {
    await dropOld();
    const s = await sellLink();
    if (!s.ok) throw new Error(s.reason);
    const r = await book();
    if (!r.ok) throw new Error(r.code);
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, s.clientPackageId))).toBe("cancelled");
    expect((await kinds(r.data.id)).map((k) => k.kind)).toEqual(["session_reserve", "session_return"]);
    // volta à cobrança normal: preço cheio do serviço, sem "já pago"
    expect(await appt(r.data.id)).toMatchObject({ client_package_id: null, price_cents: 5000, paid_at: null });
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, s.clientPackageId))).toBe("already");
    expect((await kinds(r.data.id)).filter((k) => k.kind === "session_return")).toHaveLength(1);
  });

  it("sessionUseSql counts the whole pending package: 1 reserve of 4 leaves 3", async () => {
    await dropOld();
    const s = await sellLink();
    if (!s.ok) throw new Error(s.reason);
    const r = await book();
    if (!r.ok) throw new Error(r.code);
    const { parseSessionUse } = await import("@/features/wallet/session-use");
    const [raw] = await withTenant(T, (tx) =>
      tx
        .select({ s: pk.sessionUseSql(sql`a.id`, sql`a.client_package_id`, sql`a.starts_at`) })
        .from(sql`appointments a`)
        .where(sql`a.id = ${r.data.id}`),
    );
    expect(parseSessionUse(raw!.s)).toEqual({ name: "Pague 3 leve 4", n: 1, total: 4, left: 3 });
  });

  it("cancelPendingPackage with several services and money already paid keeps paid_at only when covered", async () => {
    await dropOld();
    const s = await sellLink();
    if (!s.ok) throw new Error(s.reason);
    const r = await withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId: cli,
        serviceIds: [svc, svc2],
        date: "2030-08-02",
        time: `${String((hour += 2) - 2).padStart(2, "0")}:00`,
        payment: { method: "pix" },
      }),
    );
    if (!r.ok) throw new Error(r.code);
    // sessão cobre a Unha (5000 → 3750) e o Esmalte (3000) fica por conta da cliente
    expect(await appt(r.data.id)).toMatchObject({ price_cents: 6750 });
    expect((await appt(r.data.id)).paid_at).not.toBeNull();
    await withTenant(T, (tx) => pk.cancelPendingPackage(tx, s.clientPackageId));
    // preço cheio 8000; só entraram 3000, então deixa de estar pago
    expect(await appt(r.data.id)).toMatchObject({ client_package_id: null, price_cents: 8000, paid_at: null });

    // com o preço cheio já pago, continua pago
    await dropOld();
    const s2 = await sellLink();
    if (!s2.ok) throw new Error(s2.reason);
    const r2 = await withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId: cli,
        serviceIds: [svc, svc2],
        date: "2030-08-02",
        time: `${String((hour += 2) - 2).padStart(2, "0")}:00`,
        payment: { method: "pix" },
      }),
    );
    if (!r2.ok) throw new Error(r2.code);
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, method)
      values (${T}, ${cli}, ${r2.data.id}, 'payment', 5000, 'pix')`;
    await withTenant(T, (tx) => pk.cancelPendingPackage(tx, s2.clientPackageId));
    const after = await appt(r2.data.id);
    expect(after).toMatchObject({ client_package_id: null, price_cents: 8000 });
    expect(after.paid_at).not.toBeNull();
  });

  it("a cancelled sale is not a purchase: 1-per-client template can be sold again", async () => {
    const one = (await withTenant(T, (tx) =>
      pk.createTemplate(tx, T, {
        kind: "sessions",
        name: "Só 1 por cliente",
        serviceIds: [svc],
        sessionsPaid: null,
        sessionsTotal: 2,
        priceCents: 9000,
        startsOn: null,
        endsOn: null,
        maxClients: 5,
      }),
    ))!;
    const sell = () =>
      withTenant(T, (tx) =>
        pk.sellPackage(tx, {
          tenantId: T,
          clientId: cli,
          templateId: one,
          method: "link",
          today: "2030-08-01",
          link: { chargeCents: 9000, linkAt: null },
        }),
      );
    const first = await sell();
    if (!first.ok) throw new Error(first.reason);
    expect(await sell()).toMatchObject({ ok: false, reason: "already_bought" });
    await withTenant(T, (tx) => pk.cancelPendingPackage(tx, first.clientPackageId));
    const again = await sell();
    expect(again.ok).toBe(true);
    const row = (await withTenant(T, (tx) => pk.listTemplates(tx))).find((t) => t.id === one)!;
    expect(row.soldClients).toBe(1);
  });
});
