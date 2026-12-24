// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = {
  userId: "u",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("bloquear o dia todo e vários dias (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, p1: string, p2: string, svc: string, cli: string;
  let actions: typeof import("@/features/blocks/actions");
  let core: typeof import("@/features/blocks/core");
  let appts: typeof import("@/features/appointments/core");
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    actions = await import("@/features/blocks/actions");
    core = await import("@/features/blocks/core");
    appts = await import("@/features/appointments/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Dias " + Date.now()}) returning id`;
    me.tenantId = T;
    const pro = async (name: string, position: number) =>
      (await admin`insert into professionals (tenant_id, display_name, position) values (${T}, ${name}, ${position}) returning id`)[0]!
        .id as string;
    p1 = await pro("Ana", 1);
    p2 = await pro("Bia", 2);
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Carla','+5511955550000') returning id`;
  });
  beforeEach(async () => {
    Object.assign(me, { role: "owner", professionalId: null });
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  /** Atendimento de 60 min no horário local. */
  async function appt(date: string, time: string, status = "confirmed", professionalId = p1) {
    const start = new Date(`${date}T${time}:00-03:00`);
    const end = new Date(start.getTime() + 3_600_000);
    const [{ id }] = await admin`insert into appointments
      (tenant_id,professional_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${professionalId},${cli},${svc},${start},${end},8000,${status}) returning id`;
    return id as string;
  }
  const form = (entries: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(entries)) fd.set(k, v);
    return fd;
  };
  const days = (extra: Record<string, string> = {}) =>
    actions.createBlock(null, form({ mode: "days", date: "2030-01-05", endDate: "2030-01-14", ...extra }));
  const count = async () => (await admin`select count(*)::int as n from blocks where tenant_id = ${T}`)[0]!.n as number;

  it("um período vira um registro, de meia-noite a meia-noite", async () => {
    expect(await days({ reason: "Viagem" })).toMatchObject({ ok: true });
    const rows = await admin`select starts_at, ends_at, reason, professional_id from blocks where tenant_id = ${T}`;
    expect(rows).toHaveLength(1);
    expect(new Date(rows[0]!.starts_at).toISOString()).toBe("2030-01-05T03:00:00.000Z");
    expect(new Date(rows[0]!.ends_at).toISOString()).toBe("2030-01-15T03:00:00.000Z");
    expect(rows[0]).toMatchObject({ reason: "Viagem", professional_id: null });
  });

  it("recusa período inválido apontando o campo", async () => {
    expect(await days({ endDate: "2030-01-04" })).toMatchObject({ ok: false, code: "VALIDATION", field: "endDate" });
    expect(await count()).toBe(0);
  });

  it("cliente marcado no período: recusa sem force", async () => {
    await appt("2030-01-06", "10:00");
    expect(await days()).toMatchObject({ ok: false, code: "HAS_APPOINTMENTS" });
    expect(await count()).toBe(0);
  });

  it("com force grava e não mexe no atendimento", async () => {
    const id = await appt("2030-01-06", "10:00");
    expect(await days({ force: "1" })).toMatchObject({ ok: true });
    const [row] = await admin`select status from appointments where id = ${id}`;
    expect(row!.status).toBe("confirmed");
  });

  it("blockClashes: total de todos e até 5 nomes em ordem de horário", async () => {
    for (let day = 12; day >= 6; day--) await appt(`2030-01-${String(day).padStart(2, "0")}`, "10:00");
    const res = await actions.blockClashes("2030-01-05", "2030-01-14");
    if (!res.ok) throw new Error(res.code);
    expect(res.data.total).toBe(7);
    expect(res.data.items).toHaveLength(5);
    expect(res.data.items.map((i) => i.startsAt.getUTCDate())).toEqual([6, 7, 8, 9, 10]);
    expect(res.data.items[0]).toMatchObject({ clientName: "Carla", serviceName: "Corte" });
  });

  it("concluído, falta, cancelado e o que já terminou não contam", async () => {
    await appt("2030-01-06", "08:00"); // confirmado que terminou antes de `now`
    await appt("2030-01-07", "10:00", "done");
    await appt("2030-01-08", "10:00", "no_show");
    await appt("2030-01-09", "10:00", "cancelled");
    const now = new Date("2030-01-06T12:00:00-03:00");
    const rows = await withTenant(T, (tx) =>
      core.listClashes(tx, { date: "2030-01-05", endDate: "2030-01-14" }, null, now),
    );
    expect(rows).toEqual([]);
  });

  it("bloqueio de uma profissional ignora cliente marcado na outra", async () => {
    await appt("2030-01-06", "10:00", "confirmed", p1);
    expect(await days({ professionalId: p2 })).toMatchObject({ ok: true });
  });

  it("login de profissional nunca vê os clientes de outra agenda", async () => {
    const mine = await appt("2030-01-06", "10:00", "confirmed", p1);
    await appt("2030-01-07", "10:00", "confirmed", p2);
    Object.assign(me, { role: "professional", professionalId: p1 });
    const res = await actions.blockClashes("2030-01-05", "2030-01-14", p2);
    if (!res.ok) throw new Error(res.code);
    expect(res.data.total).toBe(1);
    expect(res.data.items.map((i) => i.id)).toEqual([mine]);
  });

  it("salão que ficou com uma ativa só: o Desfazer ainda devolve o bloqueio a ela", async () => {
    await admin`update professionals set active = false where id = ${p2}`;
    try {
      const res = await days({ professionalId: p1 });
      expect(res).toMatchObject({ ok: true });
      const [row] = await admin`select professional_id from blocks where tenant_id = ${T}`;
      expect(row!.professional_id).toBe(p1);
      expect(await days({ professionalId: p2 })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    } finally {
      await admin`update professionals set active = true where id = ${p2}`;
    }
  });

  it("Horário não força: segue recusando em cima de atendimento", async () => {
    await appt("2030-01-06", "10:00");
    const res = await actions.createBlock(null, form({ date: "2030-01-06", start: "10:00", end: "11:00", force: "1" }));
    expect(res).toMatchObject({ ok: false, code: "HAS_APPOINTMENTS" });
  });

  it("vagas e agendar respeitam o período inteiro", async () => {
    const { loadFreeSlots } = await import("@/features/hours/free");
    expect(await days()).toMatchObject({ ok: true });
    const free = await withTenant(T, (tx) =>
      loadFreeSlots(tx, { from: "2030-01-04", days: 12, durationMin: 60, now: new Date("2030-01-01T12:00:00Z") }),
    );
    const dates = free.map((f) => f.date);
    expect(dates).toContain("2030-01-04");
    expect(dates).toContain("2030-01-15");
    expect(dates.filter((x) => x >= "2030-01-05" && x <= "2030-01-14")).toEqual([]);
    const res = await withTenant(T, (tx) =>
      appts.insertAppointment(tx, T, {
        clientId: cli,
        serviceIds: [svc],
        date: "2030-01-08",
        time: "10:00",
        professionalId: p1,
      }),
    );
    expect(res).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  describe("quem já estava marcado continua editável", () => {
    let id: string;
    let longer: string;
    beforeAll(async () => {
      [{ id: longer }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova longa',90,9000) returning id`;
    });
    beforeEach(async () => {
      id = await appt("2030-01-06", "10:00");
      const res = await days({ force: "1" });
      if (!res.ok) throw new Error(res.code);
    });

    const at = (date: string, time: string) => new Date(`${date}T${time}:00-03:00`);
    const move = (start: Date, end: Date, professionalId?: string) =>
      withTenant(T, (tx) => appts.moveAppointment(tx, T, id, start, end, "skip", undefined, professionalId));

    it("muda a duração sem mudar o início (e o Desfazer volta)", async () => {
      expect(await move(at("2030-01-06", "10:00"), at("2030-01-06", "11:30"))).toMatchObject({ ok: true });
      expect(await move(at("2030-01-06", "10:00"), at("2030-01-06", "11:00"))).toMatchObject({ ok: true });
    });

    it("troca o serviço no mesmo início", async () => {
      const res = await withTenant(T, (tx) =>
        appts.editAppointment(tx, T, id, { date: "2030-01-06", time: "10:00", serviceId: longer }, "skip"),
      );
      expect(res).toMatchObject({ ok: true });
    });

    it("muda a duração pelos detalhes", async () => {
      const res = await withTenant(T, (tx) =>
        appts.editDetails(tx, T, id, { durationMin: 90, discount: null, extra: null, notes: null }),
      );
      expect(res).toMatchObject({ ok: true });
    });

    it("recusa outro horário dentro do período", async () => {
      expect(await move(at("2030-01-06", "14:00"), at("2030-01-06", "15:00"))).toMatchObject({ code: "SLOT_TAKEN" });
    });

    it("recusa passar para outra profissional também bloqueada", async () => {
      expect(await move(at("2030-01-06", "10:00"), at("2030-01-06", "11:00"), p2)).toMatchObject({ code: "SLOT_TAKEN" });
    });

    it("deixa sair do período", async () => {
      expect(await move(at("2030-01-20", "10:00"), at("2030-01-20", "11:00"))).toMatchObject({ ok: true });
    });

    it("bloqueio que não cobria o atendimento continua barrando", async () => {
      id = await appt("2030-01-21", "10:00");
      const res = await actions.createBlock(null, form({ date: "2030-01-21", start: "11:00", end: "12:00" }));
      expect(res).toMatchObject({ ok: true });
      expect(await move(at("2030-01-21", "10:00"), at("2030-01-21", "11:30"))).toMatchObject({ code: "SLOT_TAKEN" });
    });
  });
});
