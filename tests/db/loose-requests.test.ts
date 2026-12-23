// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("alerta do pedido solto (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string, A: string;
  let list: typeof import("@/features/loose-requests/core").listLooseRequests;
  let keep: typeof import("@/features/loose-requests/core").keepLooseRequest;
  let claimDue: typeof import("@/features/reminders/core").claimDue;
  let withTenant: typeof import("@/db/client").withTenant;
  const now = new Date("2026-11-10T15:00:00Z");

  const asked = async (intent = "reschedule", body = "preciso remarcar") => {
    await admin`update appointments set status = 'reschedule_requested', reply_at = ${now.toISOString()} where id = ${A}`;
    await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, intent)
      values (${T}, ${C}, ${A}, 'in', 'client', ${body}, ${intent})`;
  };
  /** Pedido feito no link público: só a marca no horário, sem mensagem */
  const askedByLink = async (cancel = false) => {
    const at = now.toISOString();
    await admin`update appointments set status = 'reschedule_requested', reply_at = ${at}, link_request_at = ${at},
      cancel_asked_at = ${cancel ? at : null}, reschedule_pref_date = ${cancel ? null : "2026-11-12"},
      reschedule_pref_time = ${cancel ? null : "10:30"} where id = ${A}`;
  };
  const ids = async () => (await withTenant(T, (tx) => list(tx, now))).map((r) => r.appointmentId);

  beforeAll(async () => {
    ({ listLooseRequests: list, keepLooseRequest: keep } = await import("@/features/loose-requests/core"));
    ({ claimDue } = await import("@/features/reminders/core"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio P', 'studio-p') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511987652222') returning id`;
  });
  afterAll(async () => admin.end());

  beforeEach(async () => {
    await admin`delete from messages where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    [{ id: A }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},'2026-11-11T13:00:00Z','2026-11-11T14:00:00Z',10000,'pending_confirmation') returning id`;
  });

  it("lista o pedido solto com intent, texto e cliente", async () => {
    expect(await ids()).toEqual([]);
    await asked("cancel", "quero cancelar");
    const [r] = await withTenant(T, (tx) => list(tx, now));
    expect(r).toMatchObject({
      appointmentId: A,
      clientName: "Bia Souza",
      service: "Gel",
      intent: "cancel",
      body: "quero cancelar",
    });
    expect(r.when).toContain("10:00");
  });

  it("recorte da profissional: só o pedido da agenda dela", async () => {
    await asked();
    const [{ professional_id: hers }] = await admin`select professional_id from appointments where id = ${A}`;
    const of = async (pro: string) => (await withTenant(T, (tx) => list(tx, now, pro))).map((r) => r.appointmentId);
    expect(await of(hers)).toEqual([A]);
    expect(await of("00000000-0000-0000-0000-000000000000")).toEqual([]);
  });

  it("some quando a profissional remarca (volta a pendente) ou cancela", async () => {
    await asked();
    expect(await ids()).toEqual([A]);
    await admin`update appointments set status = 'pending_confirmation' where id = ${A}`;
    expect(await ids()).toEqual([]);
    await admin`update appointments set status = 'reschedule_requested' where id = ${A}`;
    await admin`update appointments set status = 'cancelled' where id = ${A}`;
    expect(await ids()).toEqual([]);
  });

  it("pedido que veio por lembrete (reminder_sent_at preenchido) não entra", async () => {
    await asked();
    await admin`update appointments set reminder_sent_at = ${now.toISOString()} where id = ${A}`;
    expect(await ids()).toEqual([]);
  });

  it("keepLooseRequest volta a pending_confirmation e o 1º aviso volta a pegar", async () => {
    await asked();
    expect((await withTenant(T, (tx) => claimDue(tx, now))).map((x) => x.id)).not.toContain(A);
    expect(await withTenant(T, (tx) => keep(tx, A))).toBe(true);
    const [row] = await admin`select status, reply_at from appointments where id = ${A}`;
    expect(row.status).toBe("pending_confirmation");
    expect(row.reply_at).toBeNull();
    expect(await withTenant(T, (tx) => keep(tx, A))).toBe(false);
    expect((await withTenant(T, (tx) => claimDue(tx, now))).map((x) => x.id)).toContain(A);
  });

  it("pedido do link entra sem mensagem, com o dia pedido", async () => {
    await askedByLink();
    const [r] = await withTenant(T, (tx) => list(tx, now));
    expect(r).toMatchObject({
      appointmentId: A,
      intent: "reschedule",
      body: "Pedido pelo link: quinta, 12/11, às 10:30",
    });
  });

  it("pedido de cancelar pelo link", async () => {
    await askedByLink(true);
    const [r] = await withTenant(T, (tx) => list(tx, now));
    expect(r).toMatchObject({ intent: "cancel", body: "Pedido pelo link: cancelar o horário" });
  });

  it("pedido do link vale mais que mensagem antiga e aparece com lembrete já enviado", async () => {
    await asked("cancel", "texto velho");
    await askedByLink();
    await admin`update appointments set reminder_sent_at = ${now.toISOString()} where id = ${A}`;
    const [r] = await withTenant(T, (tx) => list(tx, now));
    expect(r.intent).toBe("reschedule");
    expect(r.body).not.toContain("texto velho");
  });

  it("manter com o lembrete já enviado: não vira 'não respondeu' na hora e o 2º aviso ainda sai", async () => {
    const { claimNoReplies } = await import("@/features/reminders/no-reply");
    const { claimNudges } = await import("@/features/reminders/nudge");
    await askedByLink();
    await admin`update appointments set reminder_sent_at = '2026-11-09T15:00:00Z' where id = ${A}`;
    const [before] = await withTenant(T, (tx) => list(tx, now));
    expect(before.reminded).toBe(true);
    expect(await withTenant(T, (tx) => keep(tx, A, now))).toBe(true);
    const [a] = await admin`select status, no_reply_at from appointments where id = ${A}`;
    expect(a).toMatchObject({ status: "pending_confirmation", no_reply_at: now });
    expect(await withTenant(T, (tx) => claimNoReplies(tx, now, null))).toEqual([]);
    expect((await withTenant(T, (tx) => claimNudges(tx, now, 24))).map((x) => x.id)).toEqual([A]);
  });

  it("manter sem lembrete enviado: não marca 'não respondeu'", async () => {
    await askedByLink();
    const [before] = await withTenant(T, (tx) => list(tx, now));
    expect(before.reminded).toBe(false);
    expect(await withTenant(T, (tx) => keep(tx, A, now))).toBe(true);
    const [a] = await admin`select no_reply_at from appointments where id = ${A}`;
    expect(a.no_reply_at).toBeNull();
  });

  it("manter o horário limpa a marca do link", async () => {
    await askedByLink();
    expect(await withTenant(T, (tx) => keep(tx, A))).toBe(true);
    const [a] = await admin`select status, link_request_at from appointments where id = ${A}`;
    expect(a).toMatchObject({ status: "pending_confirmation", link_request_at: null });
  });
});
