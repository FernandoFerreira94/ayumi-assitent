// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayStr } from "@/lib/dates";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** D1 estendida: os ganhos da dona (Painel, Bolha, Agenda) não somam o que quem aluga atendeu. */
d("ganhos da dona sem quem aluga (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  const today = todayStr(new Date());

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Aluguel Ganhos " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,5000) returning id`;
    const [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position, bond) values (${T},'Ana',0,'employee') returning id`;
    const [{ id: elis }] = await admin`insert into professionals (tenant_id, display_name, position, bond) values (${T},'Elis',1,'rent') returning id`;
    const tail = String(Date.now()).slice(-8);
    const [{ id: c1 }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente Ana',${"+55119" + tail}) returning id`;
    const [{ id: c2 }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente Elis',${"+55118" + tail}) returning id`;
    const appt = (cli: string, prof: string, price: number) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${T},${cli},${svc},${prof},now() - interval '2 minutes',now() - interval '1 minute',${price},'done')`;
    await appt(c1, ana, 5000);
    await appt(c2, elis, 7700);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("Painel: semana, mês e meta somam só quem não aluga", async () => {
    const { loadDashboard } = await import("@/features/dashboard/data");
    const dash = await loadDashboard(T, today);
    expect(dash.week?.received).toBe(5000);
    expect(dash.month?.received).toBe(5000);
    expect(dash.month?.count).toBe(1);
  });

  it("Bolha: recebido no mês sem quem aluga", async () => {
    const { loadMascotFacts } = await import("@/features/dashboard/mascot-facts");
    expect((await loadMascotFacts(T, new Date())).monthReceivedCents).toBe(5000);
  });

  it("Meta: o ticket de apoio vem só de quem não aluga", async () => {
    const { loadGoal } = await import("@/features/finance/goal-data");
    const { withTenant } = await import("@/db/client");
    await admin`update tenants set monthly_goal_cents = 100000 where id = ${T}`;
    const goal = await withTenant(T, (tx) => loadGoal(tx, today));
    // Ana 5000 + Elis 7700: o ticket é 5000, não a média 6350 dos dois
    expect(goal.fallbackTicketCents).toBe(5000);
  });

  it("Agenda: a lista traz todos, mas só quem não aluga entra na soma da dona", async () => {
    const { listDay, ownerMoneyRows, receivedCents } = await import("@/features/appointments/core");
    const { withTenant } = await import("@/db/client");
    const { dayRange } = await import("@/lib/dates");
    const rows = await withTenant(T, (tx) => listDay(tx, dayRange(today)));
    expect(rows).toHaveLength(2);
    expect(receivedCents(ownerMoneyRows(rows))).toBe(5000);
    // A profissional que aluga vê os dela por inteiro (listDay filtrado por ela, sem passar pelo filtro da dona)
    const elis = rows.find((r) => r.rentBond)!;
    const own = await withTenant(T, (tx) => listDay(tx, dayRange(today), elis.professionalId!));
    expect(receivedCents(own)).toBe(7700);
  });
});
