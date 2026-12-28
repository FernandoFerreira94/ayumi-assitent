// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PushPayload, PushPort } from "@/features/push/port";
import type { Member } from "@/features/push/recipients";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const at = (day: string, time: string) => new Date(`${day}T${time}:00-03:00`);
const salon = { name: "S", ownerName: "Ana", city: null, state: null, latitude: null, longitude: null };

d("aviso de folga de feriado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, pro: string, svc: string, cli: string;
  let core: typeof import("@/features/owner-notices/core");
  let holidays: typeof import("@/features/holidays/core");
  let withTenant: typeof import("@/db/client").withTenant;
  let sent: { endpoint: string; payload: PushPayload }[];
  const port: PushPort = { send: async (s, payload) => void sent.push({ endpoint: s.endpoint, payload }) };

  beforeAll(async () => {
    core = await import("@/features/owner-notices/core");
    holidays = await import("@/features/holidays/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, address_city, address_state) values (${"Aviso " + Date.now()}, 'São José dos Campos', 'SP') returning id`;
    [{ id: pro }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Ana', 1) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Carla','+5511955550002') returning id`;
  });
  beforeEach(async () => {
    sent = [];
    for (const t of ["appointments", "blocks", "owner_notices", "push_subscriptions"])
      await admin`delete from ${admin(t)} where tenant_id = ${T}`;
    await device("dona");
    await withTenant(T, (tx) => holidays.syncHolidays(tx, T, at("2027-03-01", "09:00")));
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id like ${"%" + T}`;
    await admin.end();
  });

  const uid = (user: string) => `${user}-${T}`;
  const device = async (user: string) => {
    await admin`insert into "user" (id, name, email) values (${uid(user)}, ${user}, ${`${uid(user)}@x.com`}) on conflict (id) do nothing`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, ${uid(user)}, ${`https://push.test/${T}/${user}`}, 'p', 'a')`;
  };
  const run = (now: Date, members?: Member[]) =>
    withTenant(T, (tx) => core.runTenantNotices(tx, T, port, now, salon, { members, forecast: async () => null }));
  const asked = async () =>
    (await admin`select day::text as day, id from owner_notices where tenant_id = ${T} and kind = 'holiday_off' order by day`) as unknown as { day: string; id: string }[];

  it("sai 7 dias antes, das 10h às 20h, uma vez só", async () => {
    await run(at("2027-03-12", "09:59"));
    await run(at("2027-03-12", "20:00"));
    expect(await asked()).toEqual([]);
    await run(at("2027-03-12", "10:00"));
    await run(at("2027-03-12", "10:05"));
    await run(at("2027-03-13", "10:00"));
    const rows = await asked();
    expect(rows.map((r) => r.day)).toEqual(["2027-03-19"]);
    expect(sent.filter((s) => s.payload.url === `/agenda?aviso=${rows[0]!.id}`)).toHaveLength(1);
  });

  it("estreia faltando menos de 7 dias ainda avisa", async () => {
    await run(at("2027-03-15", "11:00"));
    expect((await asked()).map((r) => r.day)).toEqual(["2027-03-19"]);
  });

  it("não sai para feriado aberto nem em dia sem expediente", async () => {
    await withTenant(T, (tx) => holidays.setHolidayOpen(tx, T, "2027-03-19", true, at("2027-03-01", "09:00")));
    await run(at("2027-03-12", "10:00"));
    // 15/08/2027 é domingo
    await run(at("2027-08-09", "10:00"));
    expect((await asked()).map((r) => r.day)).not.toContain("2027-03-19");
    expect((await asked()).map((r) => r.day)).not.toContain("2027-08-15");
  });

  it("só dona e gerente recebem; sem aparelho o aviso fica para o sino", async () => {
    await device("pro");
    await run(at("2027-03-12", "10:00"), [
      { userId: uid("dona"), role: "owner", professionalId: null },
      { userId: uid("pro"), role: "professional", professionalId: pro },
    ]);
    const push = sent.filter((s) => s.payload.tag === "holiday-off-2027-03-19");
    expect(push.map((s) => s.endpoint)).toEqual([`https://push.test/${T}/dona`]);
    await admin`delete from owner_notices where tenant_id = ${T}`;
    await admin`delete from push_subscriptions where tenant_id = ${T}`;
    await run(at("2027-03-12", "10:00"));
    expect(await asked()).toHaveLength(1);
  });

  it("feriado aberto não vira folga nos avisos do dia", async () => {
    await withTenant(T, (tx) => holidays.setHolidayOpen(tx, T, "2027-03-19", true, at("2027-03-01", "09:00")));
    const start = at("2027-03-19", "11:00");
    await admin`insert into appointments (tenant_id,professional_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${pro},${cli},${svc},${start},${new Date(start.getTime() + 3_600_000)},8000,'confirmed')`;
    const res = await run(at("2027-03-19", "09:30"));
    expect(res.kinds).toContain("morning");
  });

  it("o sino guarda a pergunta até abrir ou o dia chegar; outro estabelecimento não lê", async () => {
    await run(at("2027-03-12", "10:00"));
    const bell = (now: Date) => withTenant(T, (tx) => holidays.pendingAsks(tx, now));
    expect((await bell(at("2027-03-13", "10:00"))).map((r) => r.date)).toEqual(["2027-03-19"]);
    expect(await bell(at("2027-03-19", "08:00"))).toEqual([]);
    const [row] = await asked();
    const loaded = await withTenant(T, (tx) => core.loadNotice(tx, row!.id));
    expect(loaded?.holiday).toMatchObject({ date: "2027-03-19", clients: 0 });
    const [{ id: other }] = await admin`insert into tenants (name) values ('Outro aviso') returning id`;
    expect(await withTenant(other as string, (tx) => core.loadNotice(tx, row!.id))).toBeNull();
    await admin`delete from tenants where id = ${other}`;
    await withTenant(T, (tx) => holidays.setHolidayOpen(tx, T, "2027-03-19", true, at("2027-03-13", "10:00")));
    expect(await bell(at("2027-03-13", "10:00"))).toEqual([]);
  });
});
