// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Resumo da Equipe: atendimentos por mês no fuso do salão, o "agora", posição e média; nada de outro salão. */
d("resumo da equipe (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, ana: string, bia: string;
  const sfx = Date.now();
  // Segunda-feira, 14h em Brasília: dentro do expediente padrão
  const NOW = new Date("2026-12-14T14:00:00-03:00");

  const salon = async (name: string, phone: string) => {
    const [{ id }] = await admin`insert into tenants (name) values (${name + " " + sfx}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Corte', 60, 10000) returning id`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Ana', ${phone}) returning id`;
    const pro = async (n: string, position: number) =>
      (
        await admin`insert into professionals (tenant_id, display_name, position) values (${id}, ${n}, ${position}) returning id`
      )[0]!.id as string;
    const appt = (prof: string, at: string, status = "done") =>
      admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
        values (${id}, ${cli}, ${svc}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, ${status})`;
    return { id: id as string, pro, appt };
  };

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const s = await salon("Salão Resumo", "+5511" + String(sfx).slice(-9));
    T = s.id;
    ana = await s.pro("Ana Souza", 0);
    bia = await s.pro("Bia", 1);
    await s.appt(ana, "2026-12-01T09:00:00-03:00");
    await s.appt(ana, "2026-12-02T09:00:00-03:00");
    await s.appt(ana, "2026-12-03T09:00:00-03:00");
    // 23h de 30/11 em Brasília (já é dezembro em UTC): conta em novembro
    await s.appt(ana, "2026-11-30T23:00:00-03:00");
    await s.appt(ana, "2026-12-14T13:30:00-03:00", "confirmed");
    await s.appt(bia, "2026-12-01T11:00:00-03:00");
    await s.appt(bia, "2026-12-14T09:00:00-03:00", "no_show");
    const o = await salon("Outro Salão", "+5521" + String(sfx).slice(-9));
    other = o.id;
    await o.appt(await o.pro("Zoe", 0), "2026-12-01T09:00:00-03:00");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in ${admin([T, other])}`;
    await admin.end();
  });

  const load = async () => {
    const db = await import("@/db/client");
    const { loadTeamOverview } = await import("@/features/team/overview-server");
    return db.withTenant(T, (tx) =>
      loadTeamOverview(tx, NOW, "2026-12", [
        { id: ana, active: true, hasAccess: true },
        { id: bia, active: true, hasAccess: false },
      ]),
    );
  };

  it("mês, posição, 6 meses e a média da equipe", async () => {
    const { byId, teamMonths } = await load();
    expect(byId.get(ana)).toMatchObject({ done: 3, donePrev: 1, position: 1, months: [0, 0, 0, 0, 1, 3] });
    expect(byId.get(bia)).toMatchObject({ done: 1, donePrev: 0, position: 2, months: [0, 0, 0, 0, 0, 1] });
    expect(teamMonths).toEqual([0, 0, 0, 0, 1, 2]);
    expect([...byId.keys()].sort()).toEqual([ana, bia].sort());
  });

  it("agora: atendendo com o nome da cliente; falta não conta como atendimento de hoje", async () => {
    const { byId } = await load();
    expect(byId.get(ana)!.now).toEqual({ kind: "busy", client: "Ana", until: "14h30" });
    expect(byId.get(bia)!.now).toEqual({ kind: "invite" });
    expect(byId.get(ana)!.occupancyPct).toBeGreaterThan(0);
  });
});
