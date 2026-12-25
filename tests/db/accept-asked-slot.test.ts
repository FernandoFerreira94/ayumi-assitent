// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u", tenantId: "", role: "owner" as const, professionalId: null };
const sendNotice = vi.fn(async (...a: unknown[]) => ({ id: `m${a.length}` }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));
vi.mock("@/features/google/server", async (original) => ({
  ...(await original<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: vi.fn(async () => "skipped"),
}));
vi.mock("@/features/messaging/provider", async (original) => ({
  ...(await original<typeof import("@/features/messaging/provider")>()),
  loadWaTenant: vi.fn(async () => ({})),
  messagingForTenant: vi.fn(async () => ({ sendNotice })),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("aceitar o horário que a cliente pediu (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, id: string;
  let actions: typeof import("@/features/appointments/actions");

  beforeAll(async () => {
    actions = await import("@/features/appointments/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Pedido " + Date.now()}) returning id`;
    me.tenantId = T;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511977770001') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });
  beforeEach(async () => {
    sendNotice.mockClear();
    await admin`delete from appointments where tenant_id = ${T}`;
    [{ id }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,link_request_at,reply_at,reschedule_pref_date,reschedule_pref_time)
      values (${T},${cli},${svc},'2030-06-10T09:00:00-03:00','2030-06-10T10:00:00-03:00',8000,'reschedule_requested',now(),now(),'2030-06-11','12:00') returning id`;
    await admin`insert into appointment_services (appointment_id,tenant_id,service_id,position,price_cents,duration_min) values (${id},${T},${svc},0,8000,60)`;
  });
  const row = async () =>
    (await admin`select status, starts_at, reschedule_notice_at, link_request_at, reschedule_pref_date from appointments where id = ${id}`)[0]!;

  it("o mesmo dia e hora do pedido: confirmado, e o aviso sai sem reabrir a confirmação", async () => {
    expect(await actions.rescheduleAppointment(id, "2030-06-11", "12:00", 60, true)).toMatchObject({ ok: true, data: { notice: "sent" } });
    const r = await row();
    expect(new Date(r.starts_at).toISOString()).toBe("2030-06-11T15:00:00.000Z");
    expect(r).toMatchObject({ status: "confirmed", reschedule_notice_at: null, link_request_at: null, reschedule_pref_date: null });
    expect(sendNotice).toHaveBeenCalledTimes(1);
  });

  it("sem avisar também fica confirmado, e pela folha Remarcar", async () => {
    expect(await actions.editAppointmentAction({ id, serviceId: svc, date: "2030-06-11", time: "12:00" })).toMatchObject({ ok: true });
    expect((await row()).status).toBe("confirmed");
    expect(sendNotice).not.toHaveBeenCalled();
  });

  it("outro horário, ou sinal em aberto: segue aguardando", async () => {
    await actions.rescheduleAppointment(id, "2030-06-11", "14:00", 60);
    expect((await row()).status).toBe("pending_confirmation");
    await admin`update appointments set status = 'reschedule_requested', reschedule_pref_date = '2030-06-12', reschedule_pref_time = '12:00', deposit_requested_cents = 2000 where id = ${id}`;
    await actions.rescheduleAppointment(id, "2030-06-12", "12:00", 60);
    expect((await row()).status).toBe("pending_confirmation");
  });
});
