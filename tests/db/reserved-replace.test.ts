// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-14"; // terça

d("agendar/remarcar por cima de reserva (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let wallet: typeof import("@/features/wallet/core");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    wallet = await import("@/features/wallet/core");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Troca') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: ana }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977774444') returning id`;
    [{ id: bia }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Lima','+5511977775555') returning id`;
  });
  afterAll(async () => admin.end());

  const clear = async () => {
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
  };
  const appt = async (time: string, status: string, requested: number | null, client = ana) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status,deposit_requested_cents)
      values (${T},${client},${svc},8000,${`${DATE} ${time}-03`}::timestamptz,${`${DATE} ${time}-03`}::timestamptz + interval '1 hour',
      ${`${DATE} ${time}-03`}::timestamptz + interval '1 hour',${status},${requested}) returning id`
    )[0].id as string;
  const pay = (id: string, cents: number) =>
    withTenant(T, (tx) =>
      wallet.recordPayment(tx, { tenantId: T, clientId: ana, appointmentId: id, amountCents: cents, method: "pix" }),
    );
  const book = (time: string, replace?: { reservedId: string; notifyClient: boolean }) =>
    withTenant(T, (tx) =>
      core.insertAppointment(tx, T, { clientId: bia, serviceIds: [svc], date: DATE, time, createdBy: null, replace }),
    );
  const statusOf = async (id: string) => (await admin`select status, cancel_notice_at from appointments where id = ${id}`)[0];
  const count = async () => Number((await admin`select count(*) from appointments where tenant_id = ${T}`)[0].count);

  it("agendar por cima de reserva sem replace devolve SLOT_RESERVED com o id", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    expect(await book("10:00")).toEqual({ ok: false, code: "SLOT_RESERVED", field: "time", reservedId: res });
    expect(await count()).toBe(1);
  });

  it("com replace cancela a reserva e agenda", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    const r = await book("10:00", { reservedId: res, notifyClient: true });
    expect(r.ok).toBe(true);
    const old = await statusOf(res);
    expect(old.status).toBe("cancelled");
    expect(old.cancel_notice_at).not.toBeNull();
    const [novo] = await admin`select status, client_id from appointments where tenant_id = ${T} and status <> 'cancelled'`;
    expect(novo.client_id).toBe(bia);
  });

  it("notifyClient false cancela sem aviso", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    expect((await book("10:00", { reservedId: res, notifyClient: false })).ok).toBe(true);
    expect((await statusOf(res)).cancel_notice_at).toBeNull();
  });

  it("pagou antes de trocar: RESERVATION_PAID e nada muda", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    await pay(res, 3000);
    expect(await book("10:00", { reservedId: res, notifyClient: true })).toMatchObject({
      ok: false,
      code: "RESERVATION_PAID",
    });
    expect((await statusOf(res)).status).toBe("pending_confirmation");
    expect(await count()).toBe(1);
  });

  it("insert falha depois do cancelamento (bloqueio no horário) → reserva continua", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    // O bloqueio cobre só o fim do horário novo: a reserva (10:00-11:00) é o único agendamento no caminho
    await admin`insert into blocks (tenant_id, starts_at, ends_at) values (${T}, ${`${DATE} 11:00-03`}::timestamptz, ${`${DATE} 12:00-03`}::timestamptz)`;
    const r = await book("10:30", { reservedId: res, notifyClient: true });
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await statusOf(res)).status).toBe("pending_confirmation");
    expect(await count()).toBe(1);
  });

  it("reserva + confirmado no caminho → SLOT_TAKEN, sem reservedId", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    await appt("11:00", "confirmed", null);
    const semReplace = await book("10:30");
    expect(semReplace).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(semReplace).not.toHaveProperty("reservedId");
    const comReplace = await book("10:30", { reservedId: res, notifyClient: true });
    expect(comReplace).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await statusOf(res)).status).toBe("pending_confirmation");
  });

  it("sinal pago parcialmente da reserva vira crédito do cliente dela", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    await pay(res, 1000);
    expect((await book("10:00", { reservedId: res, notifyClient: false })).ok).toBe(true);
    const rows = await admin`select kind, amount_cents, client_id from client_ledger where appointment_id = ${res} and kind = 'credit_in'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount_cents: 1000, client_id: ana });
  });

  it("remarcar por cima (moveAppointment) com replace funciona igual", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    const mine = await appt("15:00", "confirmed", null, bia);
    const start = new Date(`${DATE}T10:00:00-03:00`);
    const end = new Date(`${DATE}T11:00:00-03:00`);
    const move = (replace?: { reservedId: string; notifyClient: boolean }) =>
      withTenant(T, (tx) => core.moveAppointment(tx, T, mine, start, end, "skip", replace));
    expect(await move()).toEqual({ ok: false, code: "SLOT_RESERVED", field: "time", reservedId: res });
    expect((await statusOf(res)).status).toBe("pending_confirmation");
    expect(await move({ reservedId: res, notifyClient: true })).toEqual({ ok: true, data: { moved: true, linkCleared: false } });
    expect((await statusOf(res)).status).toBe("cancelled");
  });

  it("editar (editAppointment e editDetails) por cima de reserva pede troca e aceita replace", async () => {
    await clear();
    const res = await appt("10:00", "pending_confirmation", 3000);
    const mine = await appt("15:00", "confirmed", null, bia);
    const edit = (replace?: { reservedId: string; notifyClient: boolean }) =>
      withTenant(T, (tx) =>
        core.editAppointment(tx, T, mine, { date: DATE, time: "10:00", serviceId: svc }, "skip", replace),
      );
    expect(await edit()).toMatchObject({ ok: false, code: "SLOT_RESERVED", reservedId: res });
    expect((await edit({ reservedId: res, notifyClient: false })).ok).toBe(true);
    expect((await statusOf(res)).status).toBe("cancelled");

    const res2 = await appt("12:00", "pending_confirmation", 3000);
    const details = (replace?: { reservedId: string; notifyClient: boolean }) =>
      withTenant(T, (tx) =>
        core.editDetails(
          tx,
          T,
          mine,
          { durationMin: 60, discount: null, extra: null, notes: null, startsAt: new Date(`${DATE}T12:00:00-03:00`) },
          "skip",
          { replace },
        ),
      );
    expect(await details()).toMatchObject({ ok: false, code: "SLOT_RESERVED", reservedId: res2 });
    expect((await details({ reservedId: res2, notifyClient: false })).ok).toBe(true);
    expect((await statusOf(res2)).status).toBe("cancelled");
  });
});
