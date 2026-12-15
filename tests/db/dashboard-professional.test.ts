// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Painel do desktop: a profissional vê só a agenda dela e nada de dinheiro do salão; a dona, tudo como antes. */
d("Painel por papel (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string, cAna: string, cBia: string;
  const date = "2030-05-15";
  let load: typeof import("@/features/dashboard/data").loadDashboard;

  beforeAll(async () => {
    ({ loadDashboard: load } = await import("@/features/dashboard/data"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Painel " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    const tail = String(Date.now()).slice(-8);
    [{ id: cAna }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Ana',${"+55119" + tail}) returning id`;
    [{ id: cBia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Bia',${"+55118" + tail}) returning id`;
    const appt = (cli: string, prof: string, h: string, price: number) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${T},${cli},${svc},${prof},${`${date}T${h}:00-03:00`},${`${date}T${h.slice(0, 2)}:59:00-03:00`},${price},'confirmed')`;
    await appt(cAna, ana, "09:00", 30000);
    await appt(cBia, bia, "11:00", 8000);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const names = (dash: Awaited<ReturnType<typeof load>>) =>
    dash.viewWeek.flatMap((d) => d.rows.map((r) => r.name)).sort();

  it("profissional: só os atendimentos dela, a próxima cliente dela e nenhum número do salão", async () => {
    const dash = await load(T, date, bia);
    expect(dash.week).toBeNull();
    expect(dash.month).toBeNull();
    expect(names(dash)).toEqual(["Cliente da Bia"]);
    expect(dash.next?.clientName).toBe("Cliente da Bia");
    expect(dash.next?.spentCents).toBeNull();
    // O ano (mini mês) conta só os dela; nada da Ana em lugar nenhum
    expect(dash.year[date]?.n).toBe(1);
    expect(JSON.stringify(dash)).not.toContain("Cliente da Ana");
  });

  it("dona: o salão todo, com os números, como antes", async () => {
    const dash = await load(T, date);
    expect(dash.week).not.toBeNull();
    expect(dash.month).not.toBeNull();
    expect(names(dash)).toEqual(["Cliente da Ana", "Cliente da Bia"]);
    expect(dash.next?.clientName).toBe("Cliente da Ana");
    expect(typeof dash.next?.spentCents).toBe("number");
    expect(dash.year[date]?.n).toBe(2);
  });

  it("gerente: o salão todo, mas sem os números de dinheiro (mesmo caminho da profissional)", async () => {
    const dash = await load(T, date, undefined, false);
    expect(dash.week).toBeNull();
    expect(dash.month).toBeNull();
    expect(names(dash)).toEqual(["Cliente da Ana", "Cliente da Bia"]);
    expect(dash.next?.spentCents).toBeNull();
    expect(dash.year[date]?.n).toBe(2);
  });

  it("Bolha: o recebido no mês só sai para quem vê o dinheiro do salão", async () => {
    const { loadMascotFacts } = await import("@/features/dashboard/mascot-facts");
    const now = new Date(`${date}T20:00:00-03:00`);
    expect(typeof (await loadMascotFacts(T, now)).monthReceivedCents).toBe("number");
    const hidden = await loadMascotFacts(T, now, false);
    expect(hidden.monthReceivedCents).toBeNull();
    expect(typeof hidden.tomorrowCount).toBe("number");
  });
});
