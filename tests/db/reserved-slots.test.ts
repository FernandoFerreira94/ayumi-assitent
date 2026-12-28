// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = { tenantId: "" };
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-14"; // terça

d("horários reservados no passo Quando? (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let wallet: typeof import("@/features/wallet/core");
  let act: typeof import("@/features/appointments/actions");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    wallet = await import("@/features/wallet/core");
    act = await import("@/features/appointments/actions");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Reserva') returning id`;
    session.tenantId = T;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977774444') returning id`;
  });
  afterAll(async () => admin.end());

  const clear = async () => {
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
  };
  const appt = async (time: string, status: string, requested: number | null) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,${`${DATE} ${time}-03`}::timestamptz,${`${DATE} ${time}-03`}::timestamptz + interval '1 hour',
      ${`${DATE} ${time}-03`}::timestamptz + interval '1 hour',${status},${requested}) returning id`
    )[0].id as string;
  const pay = (id: string, cents: number) =>
    withTenant(T, (tx) =>
      wallet.recordPayment(tx, { tenantId: T, clientId: cli, appointmentId: id, amountCents: cents, method: "pix" }),
    );
  const slots = async () => {
    const r = await act.bookingSlots(DATE, [svc]);
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };

  it("reserva sai de slots e aparece em reserved com o id; pagar tira de reserved", async () => {
    await clear();
    const id = await appt("10:00", "pending_confirmation", 3000);
    const r = await slots();
    expect(r.slots).not.toContain("10:00");
    expect(r.reserved).toContainEqual({ time: "10:00", appointmentId: id });

    await pay(id, 3000);
    const after = await slots();
    expect(after.reserved.map((x) => x.time)).not.toContain("10:00");
    expect(after.slots).not.toContain("10:00"); // pago: continua ocupado
  });

  it("pendente sem pedido de pagamento não é reserva: só ocupa", async () => {
    await clear();
    await appt("14:00", "pending_confirmation", null);
    const r = await slots();
    expect(r.reserved).toEqual([]);
    expect(r.slots).not.toContain("14:00");
  });

  it("reservedInfo devolve os dados do aviso e NOT_FOUND quando deixou de ser reserva", async () => {
    await clear();
    const id = await appt("10:00", "pending_confirmation", 3000);
    const r = await act.reservedInfo(id);
    if (!r.ok) throw new Error(r.code);
    expect(r.data).toMatchObject({ id, client: "Ana", service: "Corte", leftCents: 3000, full: false, linkAt: null });
    await pay(id, 3000);
    expect(await act.reservedInfo(id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("quem pediu SAIR não tem a quem avisar, mesmo com telefone", async () => {
    await clear();
    const id = await appt("12:00", "pending_confirmation", 3000);
    await admin`update clients set opted_out_at = now() where id = ${cli}`;
    const r = await act.reservedInfo(id);
    await admin`update clients set opted_out_at = null where id = ${cli}`;
    expect(r.ok && r.data.hasPhone).toBe(false);
  });

  it("pedido de 100% marca full", async () => {
    await clear();
    const id = await appt("11:00", "pending_confirmation", 8000);
    const r = await act.reservedInfo(id);
    expect(r.ok && r.data.full).toBe(true);
  });
});
