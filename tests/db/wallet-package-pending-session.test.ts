// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("horário que segura sessão de pacote ainda não pago (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, tpl: string;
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
});
