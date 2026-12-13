// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = {
  userId: "u",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("@/features/blocks/external-sync", () => ({ syncExternalCalendars: vi.fn(async () => {}) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** "Marcar o retorno?": o "Não precisa" (pular retorno) só vem para quem pode pular (a dona, `finance.salon`). */
d("pular retorno por papel (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, appt: string;
  let actions: typeof import("@/features/returns/actions");

  beforeAll(async () => {
    actions = await import("@/features/returns/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Retorno Papel " + Date.now()}) returning id`;
    me = { ...me, tenantId: T };
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,return_days) values (${T},'Unha',60,5000,15) returning id`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana',${"+55119" + String(Date.now()).slice(-8)}) returning id`;
    const start = "2025-03-10T12:00:00Z";
    [{ id: appt }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,return_due_on)
      values (${T},${cli},${svc},${start},${start}::timestamptz + interval '1 hour',5000,'done','2099-03-25') returning id`;
    await admin`insert into appointment_services (appointment_id,tenant_id,service_id,position,price_cents,duration_min)
      values (${appt},${T},${svc},0,5000,60)`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("dona recebe canSkip; gerente e profissional não (e a ação recusa)", async () => {
    me.role = "owner";
    const own = await actions.loadReturnSuggestions(appt);
    if (!own.ok || own.data.kind !== "suggest") throw new Error("sem sugestão");
    expect(own.data.canSkip).toBe(true);
    for (const role of ["admin", "professional"] as const) {
      me.role = role;
      const r = await actions.loadReturnSuggestions(appt);
      if (!r.ok || r.data.kind !== "suggest") throw new Error("sem sugestão");
      expect(r.data.canSkip, role).toBe(false);
      expect(await actions.skipReturn(appt), role).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
  });
});
