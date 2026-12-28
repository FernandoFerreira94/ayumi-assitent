// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const me = vi.hoisted(() => ({ tenantId: "", role: "owner" as "owner" | "professional", professionalId: null as string | null, userId: "u1", userName: "Carla" }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => me, isTenantReadOnly: async () => false }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

d("detalhe do aviso (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, S: string, C: string, C2: string, ana: string, bia: string, appt: string, foreign: string;
  let actions: typeof import("@/features/notifications/actions");
  const sfx = Date.now();

  beforeAll(async () => {
    actions = await import("@/features/notifications/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Aviso " + sfx}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Aviso " + sfx}) returning id`;
    me.tenantId = T;
    [{ id: S }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',40,5000) returning id`;
    [{ id: C }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511900000081') returning id`;
    [{ id: C2 }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Lia','+5511900000082') returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: appt }] = await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,blocked_until,price_cents,status,reminder_sent_at,nudge_sent_at)
      values (${T},${C},${S},${ana},'2031-03-10T10:00:00-03:00','2031-03-10T10:40:00-03:00','2031-03-10T10:40:00-03:00',5000,'pending_confirmation','2031-03-09T10:00:00-03:00','2031-03-10T07:29:00-03:00') returning id`;
    await admin`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,intent) values (${T},${C},${appt},'in','client','quero mudar','reschedule')`;
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,intent) values (${T},${C2},'in','client','cancela','cancel')`;
    const [{ id: fs }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${other},'X',30,1000) returning id`;
    const [{ id: fc }] = await admin`insert into clients (tenant_id,name) values (${other},'Zé') returning id`;
    [{ id: foreign }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,blocked_until,price_cents,status)
      values (${other},${fc},${fs},'2031-03-11T10:00:00-03:00','2031-03-11T10:30:00-03:00','2031-03-11T10:30:00-03:00',1000,'confirmed') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  it("traz o horário, o último aviso e a mensagem", async () => {
    const res = await actions.loadAvisoDetail({ appointmentId: appt });
    expect(res).toMatchObject({
      ok: true,
      data: { appointment: { serviceName: "Gel", start: "10:00" }, message: "quero mudar", durationMin: 40, asked: null, readOnly: false },
    });
    expect(res.ok && res.data.toldAt).toBe(new Date("2031-03-10T07:29:00-03:00").toISOString());
  });

  it("por cliente acha o horário da mensagem; sem horário, só a mensagem", async () => {
    const found = await actions.loadAvisoDetail({ clientId: C });
    expect(found.ok && found.data.appointment?.id).toBe(appt);
    const none = await actions.loadAvisoDetail({ clientId: C2 });
    expect(none).toMatchObject({ ok: true, data: { appointment: null, message: "cancela" } });
  });

  it("recusa agenda de outra, outro estabelecimento e id inválido", async () => {
    Object.assign(me, { role: "professional", professionalId: bia });
    expect(await actions.loadAvisoDetail({ appointmentId: appt })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    Object.assign(me, { role: "owner", professionalId: null });
    expect(await actions.loadAvisoDetail({ appointmentId: foreign })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.loadAvisoDetail({ appointmentId: "x" })).toMatchObject({ ok: false, code: "VALIDATION" });
  });
});
