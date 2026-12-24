// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Gaveta dos Próximos no Empresa: com 2+ profissionais, um grupo por profissional; login de profissional, só a dela. */
d("gaveta dos próximos por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string, cris: string, cAna: string, cBia: string;
  const date = "2030-06-12";
  const tomorrow = "2030-06-13";
  // 09:00 em São Paulo
  const now = new Date(`${date}T09:00:00-03:00`);
  let withTenant: typeof import("@/db/client").withTenant;
  let listDay: typeof import("@/features/appointments/core").listDay;
  let loadDrawer: typeof import("@/features/dashboard/drawer").loadDrawer;
  let dayRange: typeof import("@/lib/dates").dayRange;
  let addDays: typeof import("@/lib/dates").addDays;
  let weekdayOf: typeof import("@/features/hours/slots").weekdayOf;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ listDay } = await import("@/features/appointments/core"));
    ({ loadDrawer } = await import("@/features/dashboard/drawer"));
    ({ dayRange, addDays } = await import("@/lib/dates"));
    ({ weekdayOf } = await import("@/features/hours/slots"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Gaveta " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position, color) values (${T},'Ana',0,'rosa') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, color) values (${T},'Bia',1,'azul') returning id`;
    // Cris está ativa e não tem ninguém hoje; a cor dela é um valor antigo fora dos tokens (a coluna é texto livre)
    [{ id: cris }] = await admin`insert into professionals (tenant_id, display_name, position, color) values (${T},'Cris',2,'#ff00aa') returning id`;
    const tail = String(Date.now()).slice(-8);
    [{ id: cAna }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Ana',${"+55119" + tail}) returning id`;
    [{ id: cBia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Bia',${"+55118" + tail}) returning id`;
    const appt = (cli: string, prof: string, h: string) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${T},${cli},${svc},${prof},${`${date}T${h}:00-03:00`},${`${date}T${h.slice(0, 2)}:59:00-03:00`},8000,'confirmed')`;
    await appt(cAna, ana, "11:00");
    await appt(cAna, ana, "14:00");
    await appt(cBia, bia, "11:00");
    await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      values (${T},${cAna},${svc},${ana},${`${tomorrow}T10:00:00-03:00`},${`${tomorrow}T11:00:00-03:00`},8000,'confirmed')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const choices = () => [
    { id: ana, label: "Ana", color: "lav" as const },
    { id: bia, label: "Bia", color: "lav" as const },
    { id: cris, label: "Cris", color: "lav" as const },
  ];

  const run = (scope: { filterId: string | undefined; choices: { id: string; label: string; color: "lav" }[] }, opts: { professionalId?: string; seeMoney?: boolean } = {}) =>
    withTenant(T, async (tx) => {
      const rows = await listDay(tx, dayRange(date), scope.filterId);
      return loadDrawer(tx, { rows, date, now, scope: { ...scope, defaultId: undefined }, seeMoney: opts.seeMoney ?? true, professionalId: opts.professionalId });
    });

  it("dona com 3 ativas: um grupo por profissional, na ordem, com cor, próxima e contagem", async () => {
    const out = await run({ filterId: undefined, choices: choices() });
    const [day] = out.days;
    expect(out.initial).toBe("all");
    expect(day.date).toBe(date);
    expect(day.groups?.map((g) => [g.label, g.color, g.count])).toEqual([
      ["Ana", "rosa", 2],
      ["Bia", "azul", 1],
      ["Cris", null, 0],
    ]);
    expect([out.count, day.count, day.next, day.later]).toEqual([3, 3, null, []]);
    const [gAna, gBia, gCris] = day.groups!;
    expect(gAna.next?.clientName).toBe("Cliente da Ana");
    expect(gAna.later.map((l) => l.clientName)).toEqual(["Cliente da Ana"]);
    expect(gBia.next?.clientName).toBe("Cliente da Bia");
    expect(typeof gBia.next?.spentCents).toBe("number");
    expect(gCris.next).toBeNull();
  });

  it("filtro do Painel na Bia: a gaveta abre nela e a lingueta conta só ela", async () => {
    const out = await run({ filterId: bia, choices: choices() });
    expect(out.initial).toBe(bia);
    // Os grupos continuam com todas (a dona troca de chip dentro da gaveta)
    expect(out.days[0].groups).toHaveLength(3);
    expect(out.count).toBe(1);
    expect(out.days[0].next?.clientName).toBe("Cliente da Bia");
  });

  it("o dia seguinte traz próxima, contagem e livres por profissional", async () => {
    const out = await run({ filterId: undefined, choices: choices() });
    const [, day] = out.days;
    expect(day.date).toBe(tomorrow);
    const [gAna, gBia] = day.groups!;
    expect([gAna.count, gAna.next?.clientName, gBia.count]).toEqual([1, "Cliente da Ana", 0]);
    expect(day.count).toBe(1);
    // Expediente padrão 09:00–18:00
    expect(gAna.line.gaps).toEqual([{ start: 540, end: 600 }, { start: 660, end: 1080 }]);
    expect(gBia.line.gaps).toEqual([{ start: 540, end: 1080 }]);
  });

  it("bloqueio só da Bia tira o horário livre dela e não o da Ana", async () => {
    await admin`insert into blocks (tenant_id, professional_id, starts_at, ends_at, reason)
      values (${T}, ${bia}, ${`${tomorrow}T00:00:00-03:00`}, ${`${addDays(tomorrow, 1)}T00:00:00-03:00`}, 'Férias')`;
    const out = await run({ filterId: undefined, choices: choices() });
    const [gAna, gBia] = out.days[1].groups!;
    expect(gBia.line.gaps).toEqual([]);
    expect(gAna.line.gaps).toHaveLength(2);
  });

  it("gerente: sem o 'Já gastou' em nenhum grupo, nos dois dias", async () => {
    const out = await run({ filterId: undefined, choices: choices() }, { seeMoney: false });
    for (const day of out.days) for (const g of day.groups!) expect(g.next?.spentCents ?? null).toBeNull();
    expect(out.days[1].groups![0].next).not.toBeNull();
  });

  it("login de profissional: sem grupos e com os livres do expediente dela", async () => {
    await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes)
      values (${T}, ${bia}, ${weekdayOf(date)}, '10:00', '15:00')`;
    const out = await run({ filterId: bia, choices: [] }, { professionalId: bia });
    const [day] = out.days;
    expect(day.groups).toBeUndefined();
    expect(out.initial).toBeUndefined();
    expect(out.count).toBe(1);
    expect(day.next?.clientName).toBe("Cliente da Bia");
    expect(day.next?.spentCents).toBeNull();
    expect(day.line.window).toEqual({ start: 600, end: 900 });
    expect(day.line.gaps).toEqual([{ start: 600, end: 660 }, { start: 719, end: 900 }]);
  });
});
