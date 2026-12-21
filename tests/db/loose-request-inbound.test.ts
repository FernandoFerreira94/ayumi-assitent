// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const quiet = vi.hoisted(() => ({ on: false }));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => quiet.on,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("pedido solto de remarcar/cancelar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string, A: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  let claimDue: typeof import("@/features/reminders/core").claimDue;
  let withTenant: typeof import("@/db/client").withTenant;
  const now = new Date("2026-11-10T15:00:00Z");
  const sent: string[] = [];
  const pushes: string[] = [];
  const deps = {
    portFor: async () =>
      fakePort({
        sendText: async (_to: string, t: string) => {
          sent.push(t);
          return { id: `ack${sent.length}` };
        },
      }),
    push: null,
    now,
  };
  let seq = 0;
  const msg = (text: string) => ({
    tenantId: T,
    externalId: `l${++seq}`,
    fromMe: false,
    phoneDigits: "5511987651111",
    text,
  });
  const row = async () =>
    (await admin`select status, reply_at, reminder_sent_at from appointments where id = ${A}`)[0];

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    ({ claimDue } = await import("@/features/reminders/core"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio L', 'studio-l') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511987651111') returning id`;
  });
  afterAll(async () => admin.end());

  beforeEach(async () => {
    quiet.on = false;
    sent.length = 0;
    pushes.length = 0;
    await admin`delete from messages where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    [{ id: A }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},'2026-11-11T13:00:00Z','2026-11-11T14:00:00Z',10000,'pending_confirmation') returning id`;
  });

  it("'preciso remarcar' solto vira reschedule_requested, sem resposta à cliente", async () => {
    expect(await handleInbound(msg("preciso remarcar"), deps)).toEqual({
      handled: true,
      intent: "reschedule",
      appointmentId: A,
    });
    const r = await row();
    expect(r.status).toBe("reschedule_requested");
    expect(r.reply_at).not.toBeNull();
    const [m] = await admin`select intent, appointment_id from messages where tenant_id = ${T} and direction = 'in'`;
    expect(m.intent).toBe("reschedule");
    expect(m.appointment_id).toBe(A);
    expect(sent).toHaveLength(0);
  });

  it("'quero cancelar' solto vira pedido (não cancela)", async () => {
    const res = await handleInbound(msg("quero cancelar"), deps);
    expect(res).toEqual({ handled: true, intent: "cancel", appointmentId: A });
    expect((await row()).status).toBe("reschedule_requested");
    expect((await admin`select cancel_asked_at from appointments where id = ${A}`)[0].cancel_asked_at).not.toBeNull();
  });

  it("'quero remarcar' solto deixa cancel_asked_at vazio", async () => {
    await handleInbound(msg("quero remarcar"), deps);
    expect((await admin`select cancel_asked_at from appointments where id = ${A}`)[0].cancel_asked_at).toBeNull();
  });

  it("com dois horários futuros nada muda", async () => {
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},'2026-11-12T13:00:00Z','2026-11-12T14:00:00Z',10000,'pending_confirmation')`;
    expect(await handleInbound(msg("preciso remarcar"), deps)).toEqual({
      handled: true,
      intent: null,
      appointmentId: null,
    });
    expect((await row()).status).toBe("pending_confirmation");
  });

  it("a dona escreveu há 3 h: nada muda", async () => {
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
      values (${T}, ${C}, 'out', 'manual', 'Oi Bia, tudo bem?', '2026-11-10T12:00:00Z')`;
    await handleInbound(msg("quero cancelar"), deps);
    expect((await row()).status).toBe("pending_confirmation");
  });

  it("'obrigada' e '2' soltos não mudam nada", async () => {
    await handleInbound(msg("obrigada!"), deps);
    await handleInbound(msg("2"), deps);
    expect((await row()).status).toBe("pending_confirmation");
  });

  it("de madrugada aplica igual e não envia nada", async () => {
    quiet.on = true;
    await handleInbound(msg("preciso remarcar"), deps);
    expect((await row()).status).toBe("reschedule_requested");
    expect(sent).toHaveLength(0);
  });

  it("depois do pedido solto o 1º aviso não pega o horário", async () => {
    expect((await withTenant(T, (tx) => claimDue(tx, now))).map((x) => x.id)).toContain(A);
    await admin`update appointments set reminder_sent_at = null where id = ${A}`;
    await handleInbound(msg("preciso remarcar"), deps);
    expect((await withTenant(T, (tx) => claimDue(tx, now))).map((x) => x.id)).not.toContain(A);
  });
});
