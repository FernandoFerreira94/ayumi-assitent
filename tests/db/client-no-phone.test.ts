// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("cliente sem telefone (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let insertClient: typeof import("@/features/clients/core").insertClient;
  let updateClientRow: typeof import("@/features/clients/core").updateClientRow;
  let searchClients: typeof import("@/features/clients/core").searchClients;
  let claimDue: typeof import("@/features/reminders/core").claimDue;
  let sendRescheduleNotice: typeof import("@/features/messaging/reschedule-send").sendRescheduleNotice;
  const now = new Date("2026-11-10T15:00:00Z");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ insertClient, updateClientRow, searchClients } = await import("@/features/clients/core"));
    ({ claimDue } = await import("@/features/reminders/core"));
    ({ sendRescheduleNotice } = await import("@/features/messaging/reschedule-send"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Insta', 'studio-i') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
  });
  afterAll(async () => admin.end());

  it("cadastra duas clientes sem telefone (sem colisão no único) e guarda o @", async () => {
    const a = await withTenant(T, (tx) => insertClient(tx, T, { name: "Bia Insta", instagram: "bia.insta" }));
    const b = await withTenant(T, (tx) => insertClient(tx, T, { name: "Carla Insta" }));
    expect(a.ok && b.ok).toBe(true);
    const rows = await admin`select phone_e164, instagram from clients where tenant_id = ${T} order by name`;
    expect(rows.map((r) => [r.phone_e164, r.instagram])).toEqual([
      [null, "bia.insta"],
      [null, null],
    ]);
    // Telefone repetido continua barrado
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Dani", phone: "+5511911112222" }));
    const dup = await withTenant(T, (tx) => insertClient(tx, T, { name: "Outra", phone: "+5511911112222" }));
    expect(dup).toEqual({ ok: false, code: "PHONE_EXISTS", field: "phone" });
  });

  it("acha pelo @ na busca e deixa pôr o telefone depois", async () => {
    const found = await withTenant(T, (tx) => searchClients(tx, "@bia"));
    expect(found.map((c) => c.name)).toEqual(["Bia Insta"]);
    const res = await withTenant(T, (tx) =>
      updateClientRow(tx, found[0].id, { name: "Bia Insta", phone: "+5511933334444", instagram: "bia.insta" }),
    );
    expect(res.ok).toBe(true);
    expect((await admin`select phone_e164 from clients where id = ${found[0].id}`)[0].phone_e164).toBe("+5511933334444");
  });

  it("lembrete não reserva horário de quem não tem telefone e aviso de remarcação diz no_phone", async () => {
    const [{ id: C }] = await admin`select id from clients where tenant_id = ${T} and name = 'Carla Insta'`;
    const [{ id: A }] = await admin`insert into appointments
      (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reschedule_notice_at)
      values (${T},${C},${S},'2026-11-11T13:00:00Z','2026-11-11T14:00:00Z',10000,'pending_confirmation',${now})
      returning id`;
    expect(await withTenant(T, (tx) => claimDue(tx, now))).toHaveLength(0);
    expect((await admin`select reminder_sent_at from appointments where id = ${A}`)[0].reminder_sent_at).toBeNull();
    const sent: string[] = [];
    const port = fakePort({ sendText: async (_to: string, t: string) => (sent.push(t), { id: "x" }) });
    const r = await withTenant(T, (tx) => sendRescheduleNotice(tx, T, A, port, now));
    expect(r).toBe("no_phone");
    expect(sent).toHaveLength(0);
  });
});
