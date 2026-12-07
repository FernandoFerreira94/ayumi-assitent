// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * "Ver atendimentos" da Gestão: /agendamentos?profissional=&de=&ate= lista só os atendimentos dela no intervalo,
 * com os mesmos status que a Gestão conta (sem cancelados). Profissional de outro salão não vaza nada.
 */
d("Agendamentos de uma profissional num intervalo (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, ana: string, bia: string, outra: string;
  let mod: typeof import("@/features/appointments/agendamentos");
  let db: typeof import("@/db/client");

  beforeAll(async () => {
    mod = await import("@/features/appointments/agendamentos");
    db = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const tail = String(Date.now()).slice(-8);
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Ag " + Date.now()}) returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values (${"Outro Ag " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const [{ id: svc2 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T2},'Corte',60,8000) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: outra }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T2},'Outra',0) returning id`;
    const [{ id: c }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55117" + tail}) returning id`;
    const [{ id: c2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T2},'Cliente de fora',${"+55116" + tail}) returning id`;
    const appt = (t: string, cli: string, s: string, prof: string, day: string, st: string) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${t},${cli},${s},${prof},${`${day}T10:00:00-03:00`},${`${day}T10:59:00-03:00`},8000,${st})`;
    await appt(T, c, svc, bia, "2026-11-03", "done");
    await appt(T, c, svc, bia, "2026-11-10", "no_show");
    await appt(T, c, svc, bia, "2026-11-12", "cancelled");
    await appt(T, c, svc, bia, "2026-12-01", "confirmed"); // fora do intervalo
    await appt(T, c, svc, ana, "2026-11-05", "done"); // outra profissional
    await appt(T2, c2, svc2, outra, "2026-11-05", "done");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in ${admin([T, T2])}`;
    await admin.end();
  });

  const nov = { from: "2026-11-01", to: "2026-11-30" };

  it("só os dela no intervalo (fim inclusive), sem cancelados, com o nome dela", async () => {
    const r = await db.withTenant(T, (tx) => mod.professionalAppointments(tx, T, { professionalId: bia, ...nov }));
    expect(r?.name).toBe("Bia");
    expect(r?.rows.map((x) => [x.startsAt.toISOString().slice(0, 10), x.status])).toEqual([
      ["2026-11-03", "done"],
      ["2026-11-10", "no_show"],
    ]);
  });

  it("último dia do intervalo entra", async () => {
    const r = await db.withTenant(T, (tx) =>
      mod.professionalAppointments(tx, T, { professionalId: bia, from: "2026-11-10", to: "2026-12-01" }),
    );
    expect(r?.rows.map((x) => x.status)).toEqual(["no_show", "confirmed"]);
  });

  it("passou do teto de 600: devolve só 600 e marca truncated; no teto exato não marca", async () => {
    const days = (n: number) => admin`
      insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      select ${T}, (select id from clients where tenant_id = ${T} limit 1), (select id from services where tenant_id = ${T} limit 1), ${ana},
        ('2028-01-01T10:00:00-03:00'::timestamptz + i * interval '1 day'), ('2028-01-01T10:59:00-03:00'::timestamptz + i * interval '1 day'), 8000, 'done'
      from generate_series(0, ${n - 1}) i`;
    const range = { professionalId: ana, from: "2028-01-01", to: "2030-12-31" };
    await days(601);
    const big = await db.withTenant(T, (tx) => mod.professionalAppointments(tx, T, range));
    expect(big?.rows).toHaveLength(mod.MAX_ROWS);
    expect(big?.truncated).toBe(true);
    await admin`delete from appointments where professional_id = ${ana} and starts_at >= '2028-01-01'`;
    await days(600);
    const exact = await db.withTenant(T, (tx) => mod.professionalAppointments(tx, T, range));
    expect(exact?.rows).toHaveLength(600);
    expect(exact?.truncated).toBe(false);
    await admin`delete from appointments where professional_id = ${ana} and starts_at >= '2028-01-01'`;
  });

  it("profissional de outro salão: null (nada vaza)", async () => {
    const r = await db.withTenant(T, (tx) => mod.professionalAppointments(tx, T, { professionalId: outra, ...nov }));
    expect(r).toBeNull();
  });
});
