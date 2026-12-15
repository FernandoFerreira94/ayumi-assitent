// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = {
  userId: "u",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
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

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Empresa: arrastar para outra coluna troca a profissional, com conflito e permissão conferidos no servidor. */
d("mover atendimento para outra profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, p1: string, p2: string, off: string, foreign: string, appt: string;
  let actions: typeof import("@/features/appointments/actions");
  const DAY = "2030-06-12";
  const at = (h: string) => `${DAY}T${h}:00-03:00`;
  let cli: string, svc: string;

  beforeAll(async () => {
    actions = await import("@/features/appointments/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Colunas " + Date.now()}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Salão " + Date.now()}) returning id`;
    me.tenantId = T;
    const pro = async (tenant: string, name: string, position: number, active = true) =>
      (await admin`insert into professionals (tenant_id, display_name, position, active) values (${tenant}, ${name}, ${position}, ${active}) returning id`)[0]!
        .id as string;
    p1 = await pro(T, "Ana", 1);
    p2 = await pro(T, "Bia", 2);
    off = await pro(T, "Saiu", 3, false);
    foreign = await pro(other, "De fora", 1);
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(Date.now()).slice(-8)}) returning id`;
    appt = await book(p1, "10:00");
    await book(p2, "14:00");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  async function book(prof: string, h: string) {
    const [{ id }] = await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      values (${T},${cli},${svc},${prof},${at(h)},${at(h)}::timestamptz + interval '1 hour',8000,'confirmed') returning id`;
    await admin`insert into appointment_services (appointment_id,tenant_id,service_id,position,price_cents,duration_min)
      values (${id},${T},${svc},0,8000,60)`;
    return id as string;
  }
  const owner = async () => (await admin`select professional_id from appointments where id = ${appt}`)[0]!.professional_id;
  const move = (time: string, to: string) => actions.rescheduleAppointment(appt, DAY, time, 60, false, undefined, false, to);

  it("recusa quando a outra já tem atendimento no horário", async () => {
    expect(await move("14:00", p2)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await owner()).toBe(p1);
  });

  it("recusa profissional inativa ou de outro salão, sem mudar nada", async () => {
    for (const to of [off, foreign]) {
      expect(await move("11:00", to)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect(await owner()).toBe(p1);
  });

  it("login de profissional nunca passa o atendimento para outra", async () => {
    Object.assign(me, { role: "professional", professionalId: p1 });
    expect(await move("11:00", p2)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    Object.assign(me, { role: "owner", professionalId: null });
    expect(await owner()).toBe(p1);
  });

  it("horário livre da outra: troca a profissional", async () => {
    expect(await move("11:00", p2)).toMatchObject({ ok: true });
    expect(await owner()).toBe(p2);
  });
});
