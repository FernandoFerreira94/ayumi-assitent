// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = {
  userId: "",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const form = (pid?: string) => {
  const fd = new FormData();
  fd.set("open-1", "on");
  fd.set("opens-1", "10:00");
  fd.set("closes-1", "16:00");
  if (pid) fd.set("professional-id", pid);
  return fd;
};

/**
 * Folha da equipe: dona e gerente editam o expediente de uma profissional do salão (a profissional, só o dela) e o
 * nome e a cor dela.
 */
d("folha da equipe: horários, nome e cor (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, dona: string, bia: string, alheia: string;
  let saveWorkingHours: typeof import("@/features/hours/actions").saveWorkingHours;
  let renameProfessional: typeof import("@/features/team/actions").renameProfessional;
  const sfx = Date.now();
  const hoursOf = (p: string) =>
    admin`select weekday, opens, closes from working_hours where professional_id = ${p} order by weekday`;

  beforeAll(async () => {
    ({ saveWorkingHours } = await import("@/features/hours/actions"));
    ({ renameProfessional } = await import("@/features/team/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Horas " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Horas " + sfx}) returning id`;
    [{ id: dona }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position, bond) values (${T},'Bia',1,'partner') returning id`;
    [{ id: alheia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${X},'Alheia',0) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("dona grava o da Bia; o da dona não muda", async () => {
    me = { userId: "d", tenantId: T, role: "owner", professionalId: null };
    expect(await saveWorkingHours(null, form(bia))).toMatchObject({ ok: true });
    expect(await hoursOf(bia)).toEqual([{ weekday: 1, opens: "10:00", closes: "16:00" }]);
    expect(await hoursOf(dona)).toEqual([]);
  });

  it("gerente também; profissional não escolhe outra", async () => {
    me = { userId: "g", tenantId: T, role: "admin", professionalId: null };
    expect(await saveWorkingHours(null, form(bia))).toMatchObject({ ok: true });
    me = { userId: "p", tenantId: T, role: "professional", professionalId: bia };
    expect(await saveWorkingHours(null, form(dona))).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await saveWorkingHours(null, form(bia))).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await saveWorkingHours(null, form())).toMatchObject({ ok: true });
  });

  it("profissional CLT não grava o próprio horário (o estúdio define)", async () => {
    await admin`update professionals set bond = 'employee' where id = ${bia}`;
    try {
      me = { userId: "p", tenantId: T, role: "professional", professionalId: bia };
      expect(await saveWorkingHours(null, form())).toMatchObject({ ok: false, code: "FORBIDDEN" });
    } finally {
      await admin`update professionals set bond = 'partner' where id = ${bia}`;
    }
  });

  it("profissional de outro salão: NOT_FOUND, nada gravado", async () => {
    me = { userId: "d", tenantId: T, role: "owner", professionalId: null };
    expect(await saveWorkingHours(null, form(alheia))).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await hoursOf(alheia)).toEqual([]);
    expect(await saveWorkingHours(null, form("nao-e-uuid"))).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("nome e cor: sem cor no pedido, a cor fica; cor fora da lista é recusada", async () => {
    me = { userId: "g", tenantId: T, role: "admin", professionalId: null };
    expect(await renameProfessional(bia, { name: "Bia", color: "rosa" })).toMatchObject({ ok: true });
    expect(await renameProfessional(bia, { name: "Bia Souza" })).toMatchObject({ ok: true });
    const [p] = await admin`select display_name, color from professionals where id = ${bia}`;
    expect(p).toEqual({ display_name: "Bia Souza", color: "rosa" });
    expect(await renameProfessional(bia, { name: "Bia", color: "neon" as never })).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "color",
    });
  });
});
