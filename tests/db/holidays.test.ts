// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u", tenantId: "", role: "owner" as "owner" | "admin" | "professional" | "reception", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2027-03-10T12:00:00-03:00");

d("feriados como folga (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, pro: string, svc: string, cli: string;
  let holidays: typeof import("@/features/holidays/core");
  let actions: typeof import("@/features/holidays/actions");
  let free: typeof import("@/features/hours/free");
  let appts: typeof import("@/features/appointments/core");
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    holidays = await import("@/features/holidays/core");
    actions = await import("@/features/holidays/actions");
    free = await import("@/features/hours/free");
    appts = await import("@/features/appointments/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const tenant = async (name: string) => (await admin`insert into tenants (name) values (${name}) returning id`)[0]!.id as string;
    T = await tenant("Feriados " + Date.now());
    other = await tenant("Outro " + Date.now());
    [{ id: pro }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Ana', 1) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Carla','+5511955550001') returning id`;
  });
  beforeEach(async () => {
    Object.assign(me, { role: "owner", professionalId: null, tenantId: T });
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
    await admin`update tenants set holidays_off = true, address_city = 'São José dos Campos', address_state = 'SP', city = null, state = null where id = ${T}`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  const sync = (now = NOW) => withTenant(T, (tx) => holidays.syncHolidays(tx, T, now));
  const list = () => withTenant(T, (tx) => holidays.listHolidays(tx, NOW));
  const day = async (date: string) => (await list()).find((h) => h.date === date);
  const open = (date: string, value = true) => withTenant(T, (tx) => holidays.setHolidayOpen(tx, T, date, value, NOW));
  const toggle = (on: boolean) => withTenant(T, (tx) => holidays.setHolidaysOff(tx, T, on, NOW));
  const slots = (date: string) =>
    withTenant(T, (tx) => free.loadFreeSlots(tx, { from: date, days: 1, durationMin: 60, now: NOW }));

  it("cria as folgas do lugar e trava a agenda", async () => {
    await sync();
    expect((await day("2027-03-19"))?.scope).toBe("municipal");
    const [row] = await admin`select * from blocks where tenant_id = ${T} and external_uid = '2027-03-19'`;
    expect(row!.professional_id).toBeNull();
    expect(row!.starts_at.toISOString()).toBe("2027-03-19T03:00:00.000Z");
    expect(row!.ends_at.toISOString()).toBe("2027-03-20T03:00:00.000Z");
    expect(await slots("2027-03-19")).toEqual([]);
    const res = await withTenant(T, (tx) =>
      appts.insertAppointment(tx, T, { clientId: cli, serviceIds: [svc], date: "2027-03-19", time: "10:00" }),
    );
    expect(res).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("rodar de novo não muda nada", async () => {
    await sync();
    expect(await sync()).toEqual({ added: 0, removed: 0 });
  });

  it("aberto continua aberto depois da rotina e de desligar e religar", async () => {
    await sync();
    expect(await open("2027-03-19")).toEqual({ ok: true });
    await sync();
    await toggle(false);
    await toggle(true);
    expect((await day("2027-03-19"))?.open).toBe(true);
    expect((await slots("2027-03-19"))[0]?.times.length).toBeGreaterThan(0);
  });

  it("cliente já marcado continua e é contado", async () => {
    const start = new Date("2027-03-19T10:00:00-03:00");
    const [{ id }] = await admin`insert into appointments (tenant_id,professional_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${pro},${cli},${svc},${start},${new Date(start.getTime() + 3_600_000)},8000,'confirmed') returning id`;
    await sync();
    expect((await day("2027-03-19"))?.clients).toBe(1);
    expect((await admin`select status from appointments where id = ${id}`)[0]!.status).toBe("confirmed");
  });

  it("troca de cidade refaz os locais e mantém o nacional aberto", async () => {
    await sync();
    await open("2027-04-21");
    await admin`update tenants set address_city = 'Curitiba', address_state = 'PR' where id = ${T}`;
    await sync();
    expect(await day("2027-03-19")).toBeUndefined();
    expect(await day("2027-09-08")).toBeDefined();
    expect((await day("2027-04-21"))?.open).toBe(true);
  });

  it("desligado não deixa folga futura nem recria, e não mexe no passado", async () => {
    await sync(new Date("2027-03-01T12:00:00-03:00"));
    await toggle(false);
    expect(await list()).toEqual([]);
    expect(await sync()).toEqual({ added: 0, removed: 0 });
    await toggle(true);
    await sync(new Date("2027-03-20T12:00:00-03:00"));
    const [past] = await admin`select count(*)::int as n from blocks where tenant_id = ${T} and external_uid = '2027-03-19'`;
    expect(past!.n).toBe(1);
  });

  it("o endereço vale mais que a localização do celular", async () => {
    await admin`update tenants set city = 'Rio de Janeiro', state = 'RJ' where id = ${T}`;
    await sync();
    expect(await day("2027-04-23")).toBeUndefined();
    expect(await day("2027-03-19")).toBeDefined();
  });

  it("abrir apaga o aviso de dia bloqueado do horário fixo", async () => {
    await sync();
    const [{ id: fixed }] = await admin`insert into fixed_slots (tenant_id,client_id,service_ids,weekday,time,every_weeks,starts_on)
      values (${T},${cli},${[svc]},5,'10:00',1,'2027-03-12') returning id`;
    await admin`insert into fixed_slot_misses (tenant_id,fixed_slot_id,on_date,reason) values (${T},${fixed},'2027-03-19','blocked')`;
    await open("2027-03-19");
    expect((await admin`select count(*)::int as n from fixed_slot_misses where fixed_slot_id = ${fixed}`)[0]!.n).toBe(0);
    await admin`delete from fixed_slots where id = ${fixed}`;
  });

  it("outro estabelecimento não vê nem abre; profissional e recepção não mudam", async () => {
    await sync();
    const res = await withTenant(other, (tx) => holidays.setHolidayOpen(tx, other, "2027-03-19", true, NOW));
    expect(res).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await withTenant(other, (tx) => holidays.listHolidays(tx, NOW))).toEqual([]);
    for (const role of ["professional", "reception"] as const) {
      Object.assign(me, { role });
      expect(await actions.saveHolidaysOff(false)).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await actions.saveHolidayOpen("2027-03-19", true)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    Object.assign(me, { role: "owner" });
    expect(await actions.saveHolidayOpen("19/03", true)).toMatchObject({ ok: false, code: "VALIDATION" });
  });
});
