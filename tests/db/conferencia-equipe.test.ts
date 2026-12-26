// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "", tenantId: "", role: "owner" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Quem atende no resumo: nome e expediente só em equipe, e nunca de colega para quem só vê a própria agenda. */
d("resumo de remarcar em equipe (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, p1: string, p2: string, appt: string;
  let actions: typeof import("@/features/appointments/actions");
  let conferir: typeof import("@/features/conferencia/actions").conferirHorario;
  const DAY = "2030-06-12"; // quarta

  beforeAll(async () => {
    actions = await import("@/features/appointments/actions");
    ({ conferirHorario: conferir } = await import("@/features/conferencia/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Resumo " + Date.now()}) returning id`;
    me.tenantId = T;
    const pro = async (name: string, position: number) =>
      (await admin`insert into professionals (tenant_id, display_name, position) values (${T}, ${name}, ${position}) returning id`)[0]!
        .id as string;
    p1 = await pro("Marina", 1);
    p2 = await pro("Bia", 2);
    await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${p2}, 3, '10:00', '15:00')
      on conflict do nothing`;
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana',${"+55119" + String(Date.now()).slice(-8)}) returning id`;
    [{ id: appt }] = await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      values (${T},${cli},${svc},${p2},${DAY + "T11:00:00-03:00"},${DAY + "T12:00:00-03:00"},8000,'reschedule_requested') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });
  beforeEach(async () => {
    Object.assign(me, { role: "owner", professionalId: null });
    await admin`update professionals set active = true where tenant_id = ${T}`;
  });

  const pedido = async () => {
    const r = await actions.loadRescheduleOptions(appt);
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };

  it("2 ativas: nome e expediente de quem atende, no pedido e nas conferências", async () => {
    const data = await pedido();
    expect(data.professional).toBe("Bia");
    expect(data.week?.[3]).toMatchObject({ opens: "10:00", closes: "15:00" });
    // Faltou só vale depois do início (NO_SHOW_TOO_EARLY): vai num segundo horário, no passado
    const [{ id: passado }] = await admin`insert into appointments
      (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      select tenant_id,client_id,service_id,professional_id,'2020-01-08T11:00:00-03:00','2020-01-08T12:00:00-03:00',price_cents,'confirmed'
      from appointments where id = ${appt} returning id`;
    for (const [id, para] of [[appt, "cancelled"], [appt, "confirmed"], [passado, "no_show"]] as const) {
      const c = await conferir(id, para);
      if (!c.ok) throw new Error(c.code);
      expect(c.data.horario.professional).toBe("Bia");
    }
  });

  it("1 ativa: sem nome", async () => {
    await admin`update professionals set active = false where tenant_id = ${T} and id <> ${p2}`;
    expect((await pedido()).professional).toBeUndefined();
  });

  it("login de profissional não recebe nome nem expediente de colega", async () => {
    Object.assign(me, { role: "professional", professionalId: p1 });
    const data = await pedido();
    expect(data.professional).toBeUndefined();
    expect(data.week).toBeUndefined();
  });
});
