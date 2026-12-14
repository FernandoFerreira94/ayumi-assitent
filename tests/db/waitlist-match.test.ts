// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-16"; // quinta
const at = (date: string, time: string) => `${date} ${time}-03`;

d("aviso de horário aberto (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string, curto: string, longo: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let match: typeof import("@/features/waitlist/match");
  let run: typeof import("@/features/waitlist/run");
  const NOW = new Date("2030-05-14T12:00:00-03:00");
  const sent: { body: string }[] = [];
  const port = { send: async (_s: unknown, p: { body: string }) => void sent.push(p) };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    match = await import("@/features/waitlist/match");
    run = await import("@/features/waitlist/run");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Aviso') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977200001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Lima','+5511977200002') returning id`;
    [{ id: curto }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    [{ id: longo }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Coloração',90,9000) returning id`;
    // só quinta (4), uma hora aberta: 14:00-15:00
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},4,'14:00','15:00')`;
    await admin`delete from "user" where id = 'wl-match-u'`;
    await admin`insert into "user" (id, name, email) values ('wl-match-u', 'Dona', 'dona-wl-match@t.test')`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'wl-match-u','https://push.test/wl','k','a')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id = 'wl-match-u'`;
    await admin.end();
  });

  const entry = (client: string, service: string, expires = "2030-06-10") =>
    admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
      values (${T},${client},${[service]}::uuid[],'{4}','{tarde}',${expires}::timestamptz) returning id`;
  const booked = async () => {
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${bia},${curto},5000,${at(DATE, "14:00")}::timestamptz,${at(DATE, "15:00")}::timestamptz,${at(DATE, "15:00")}::timestamptz,'confirmed')`;
  };
  const cancel = () => admin`update appointments set status = 'cancelled' where tenant_id = ${T}`;
  const reset = async () => {
    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    sent.length = 0;
  };

  it("cancelar o agendamento abre o horário para quem espera", async () => {
    await reset();
    const [{ id }] = await entry(ana, curto);
    await booked();
    expect((await withTenant(T, (tx) => match.matchWaitlist(tx, NOW))).filter((r) => r.date === DATE)).toEqual([]);
    await cancel();
    const rows = (await withTenant(T, (tx) => match.matchWaitlist(tx, NOW))).filter((r) => r.date === DATE);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ time: "14:00", serviceId: curto, serviceName: "Corte" });
    expect(rows[0].entries).toEqual([{ id, clientId: ana, clientName: "Ana Souza", createdAt: expect.any(Date) }]);
  });

  it("rodar duas vezes seguidas avisa uma vez só", async () => {
    await reset();
    await entry(ana, curto);
    const a = await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    const b = await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    expect(a.sent).toBe(1);
    expect(b.sent).toBe(0);
    expect(sent).toHaveLength(1);
    // duas quintas dentro das 2 semanas: dois horários novos viram um push só
    expect(sent[0].body).toBe("Abriram 2 horários para a lista de espera.");
    expect(await admin`select 1 from waitlist_offers where tenant_id = ${T}`).toHaveLength(2);
  });

  it("um horário novo avisa com o texto do sino", async () => {
    await reset();
    await entry(ana, curto);
    await admin`insert into blocks (tenant_id,starts_at,ends_at) values (${T},${at("2030-05-23", "14:00")}::timestamptz,${at("2030-05-23", "15:00")}::timestamptz)`;
    await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    await admin`delete from blocks where tenant_id = ${T}`;
    expect(sent.map((p) => p.body)).toEqual(["Abriu qui 16/05 · 14h. Ana quer esse horário"]);
  });

  it("entrada vencida vira expired e não aparece", async () => {
    await reset();
    const [{ id }] = await entry(ana, curto, "2030-05-10");
    expect(await withTenant(T, (tx) => match.matchWaitlist(tx, NOW))).toEqual([]);
    const r = await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    expect(r.sent).toBe(0);
    const [row] = await admin`select status from waitlist_entries where id = ${id}`;
    expect(row.status).toBe("expired");
  });

  it("serviço de 90 min não cabe em buraco de 60", async () => {
    await reset();
    await entry(ana, longo);
    expect(await withTenant(T, (tx) => match.matchWaitlist(tx, NOW))).toEqual([]);
  });

  it("mais antiga primeiro e quem não serve fica de fora", async () => {
    await reset();
    await entry(bia, curto);
    await entry(ana, curto);
    await entry(ana, longo);
    const rows = (await withTenant(T, (tx) => match.matchWaitlist(tx, NOW))).filter((r) => r.date === DATE);
    expect(rows).toHaveLength(1);
    expect(rows[0].entries.map((e) => e.clientName)).toEqual(["Bia Lima", "Ana Souza"]);
  });

  it("push que não chega a ninguém não queima o horário: a próxima rodada tenta de novo", async () => {
    await reset();
    await entry(ana, curto);
    const failing = { send: async () => { throw new Error("rede fora"); } };
    const a = await withTenant(T, (tx) => run.notifyWaitlist(tx, failing, NOW));
    expect(a).toMatchObject({ sent: 0, failed: 1 });
    expect(await admin`select 1 from waitlist_offers where tenant_id = ${T}`).toHaveLength(0);
    const b = await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    expect(b.sent).toBe(1);
  });

  it("entrada nova no mesmo horário já avisado para outra gera aviso novo", async () => {
    await reset();
    await entry(ana, curto);
    await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    await entry(bia, curto);
    const r = await withTenant(T, (tx) => run.notifyWaitlist(tx, port, NOW));
    expect(r.sent).toBe(1);
    expect(await admin`select 1 from waitlist_offers where tenant_id = ${T}`).toHaveLength(4);
  });

  it("outro estúdio não vê a lista nem recebe ofertas", async () => {
    await reset();
    await entry(ana, curto);
    const [{ id: O }] = await admin`insert into tenants (name) values ('Estúdio Outro') returning id`;
    try {
      await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${O},4,'14:00','15:00')`;
      expect(await withTenant(O, (tx) => match.matchWaitlist(tx, NOW))).toEqual([]);
      const r = await withTenant(O, (tx) => run.notifyWaitlist(tx, port, NOW));
      expect(r.sent).toBe(0);
      expect(await admin`select 1 from waitlist_offers where tenant_id = ${O}`).toHaveLength(0);
    } finally {
      await admin`delete from tenants where id = ${O}`;
    }
  });
});
