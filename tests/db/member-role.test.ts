// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// O login de quem chama a action é trocado a cada teste; o resto (banco, RLS) é de verdade.
let me = { userId: "", tenantId: "", role: "owner" as "owner" | "admin" | "professional" | "reception", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Dona troca o papel de quem já entrou (profissional ↔ gerente); só ela, nunca o papel de dona. */
d("trocar o papel de quem já entrou (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, ana: string, bia: string, carla: string, livre: string;
  const sfx = Date.now();
  const users = { dona: `mr-dona-${sfx}`, bia: `mr-bia-${sfx}`, carla: `mr-carla-${sfx}`, ger: `mr-ger-${sfx}`, fora: `mr-fora-${sfx}` };
  let setMemberRole: typeof import("@/features/team/actions").setMemberRole;
  let inviteMember: typeof import("@/features/team/actions").inviteMember;

  const roleOf = async (userId: string) =>
    (await admin`select role, professional_id from memberships where user_id = ${userId}`)[0] as {
      role: string;
      professional_id: string | null;
    };
  const as = (userId: string, role: typeof me.role, professionalId: string | null) => {
    me = { userId, tenantId: T, role, professionalId };
  };

  beforeAll(async () => {
    ({ setMemberRole, inviteMember } = await import("@/features/team/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Papel " + sfx}) returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values (${"Outro Papel " + sfx}) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',2) returning id`;
    [{ id: livre }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Livre',3) returning id`;
    for (const [k, id] of Object.entries(users))
      await admin`insert into "user" (id, name, email, "createdAt") values (${id}, ${k}, ${id + "@x.com"}, now())`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.dona}, ${T}, 'owner', ${ana})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.bia}, ${T}, 'professional', ${bia})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.carla}, ${T}, 'professional', ${carla})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.ger}, ${T}, 'admin', null)`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${users.fora}, ${T2}, 'professional')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${T2})`;
    for (const id of Object.values(users)) await admin`delete from "user" where id = ${id}`;
    await admin.end();
  });

  it("a dona troca a Bia de profissional para gerente e de volta", async () => {
    as(users.dona, "owner", ana);
    expect(await setMemberRole(users.bia, "admin")).toEqual({ ok: true, data: undefined });
    expect(await roleOf(users.bia)).toEqual({ role: "admin", professional_id: bia });
    expect(await setMemberRole(users.bia, "professional")).toEqual({ ok: true, data: undefined });
    expect(await roleOf(users.bia)).toEqual({ role: "professional", professional_id: bia });
  });

  it("trocar a dona: FORBIDDEN (nem ela mesma)", async () => {
    as(users.dona, "owner", ana);
    expect(await setMemberRole(users.dona, "admin")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect((await roleOf(users.dona)).role).toBe("owner");
  });

  it("a gerente e a profissional não trocam papel: FORBIDDEN", async () => {
    as(users.ger, "admin", null);
    expect(await setMemberRole(users.bia, "admin")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    as(users.bia, "professional", bia);
    expect(await setMemberRole(users.ger, "professional", livre)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect((await roleOf(users.bia)).role).toBe("professional");
  });

  it("login de outro salão: NOT_FOUND", async () => {
    as(users.dona, "owner", ana);
    expect(await setMemberRole(users.fora, "admin")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await roleOf(users.fora)).role).toBe("professional");
  });

  it("gerente sem profissional ligada fica com professional_id null; voltar exige uma profissional livre", async () => {
    as(users.dona, "owner", ana);
    // Sem profissional ligada e sem escolher uma: recusado
    expect(await setMemberRole(users.ger, "professional")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await roleOf(users.ger)).toEqual({ role: "admin", professional_id: null });
    // Profissional que já tem outro login (Carla): recusado
    expect(await setMemberRole(users.ger, "professional", carla)).toMatchObject({ ok: false, code: "VALIDATION" });
    // Profissional livre: vale
    expect(await setMemberRole(users.ger, "professional", livre)).toEqual({ ok: true, data: undefined });
    expect(await roleOf(users.ger)).toEqual({ role: "professional", professional_id: livre });
  });

  it("só a dona passa alguém para a recepção; a agenda ligada continua", async () => {
    as(users.ger, "admin", null);
    expect(await setMemberRole(users.bia, "reception")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    as(users.dona, "owner", ana);
    expect(await setMemberRole(users.bia, "reception")).toEqual({ ok: true, data: undefined });
    expect(await roleOf(users.bia)).toEqual({ role: "reception", professional_id: bia });
    expect(await setMemberRole(users.bia, "professional")).toEqual({ ok: true, data: undefined });
  });

  it("convite de recepção: sem agenda ou com; a gerente pode, mas não convida gerente", async () => {
    await admin`update memberships set role = 'admin', professional_id = null where user_id = ${users.ger}`;
    as(users.ger, "admin", null);
    expect(await inviteMember({ role: "reception" }, "Júlia")).toMatchObject({ ok: true });
    expect(await inviteMember({ role: "admin" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const [{ id: nova }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Júlia',4) returning id`;
    expect(await inviteMember({ role: "reception", professionalId: nova }, "Júlia")).toMatchObject({ ok: true });
    const rows = await admin`select professional_id from team_invites where tenant_id = ${T} and role = 'reception' order by created_at`;
    expect(rows.map((r) => r.professional_id)).toEqual([null, nova]);
    // Profissional que já tem login não recebe outro
    expect(await inviteMember({ role: "reception", professionalId: bia })).toMatchObject({
      ok: false,
      code: "PROFESSIONAL_HAS_LOGIN",
    });
  });

  it("profissional de outro salão não serve como livre", async () => {
    const [{ id: alheia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T2},'Alheia',0) returning id`;
    await admin`update memberships set role = 'admin', professional_id = null where user_id = ${users.ger}`;
    as(users.dona, "owner", ana);
    expect(await setMemberRole(users.ger, "professional", alheia)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await roleOf(users.ger)).toEqual({ role: "admin", professional_id: null });
  });
});
