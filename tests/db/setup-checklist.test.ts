// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = {
  userId: "",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
const shell = vi.hoisted(() => ({ google: false, whatsapp: "other" as "open" | "other" | "unavailable" }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
const shellStatus = vi.hoisted(() => vi.fn());
vi.mock("@/features/shell/status", () => ({ shellStatus }));
// Espiões nas leituras caras: o salão de uma pessoa não pode pagar por elas no Painel
const membersOfSpy = vi.hoisted(() => vi.fn());
vi.mock("@/features/team/membership", async (orig) => {
  const real = await orig<typeof import("@/features/team/membership")>();
  membersOfSpy.mockImplementation(real.membersOf);
  return { ...real, membersOf: membersOfSpy };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Passo a passo da equipe com dados reais: cada passo se marca pelo banco; dispensar grava a data. */
d("teamSetupState (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, dona: string, bia: string, carla: string;
  const sfx = Date.now();
  const uDona = `ts-dona-${sfx}`,
    uBia = `ts-bia-${sfx}`;
  let teamSetupState: typeof import("@/features/team/setup-checklist-server").teamSetupState;
  let dismissTeamSetup: typeof import("@/features/team/actions").dismissTeamSetup;
  let saveFeatures: typeof import("@/features/salon/actions").saveFeatures;
  const owner = () => ({ tenantId: T, role: "owner" as const, professionalId: dona });
  const stepsOf = async () => Object.fromEntries((await teamSetupState(owner())).steps.map((s) => [s.step, s.done]));

  beforeAll(async () => {
    shellStatus.mockImplementation(async () => ({ ...shell, pendencias: [] }));
    ({ teamSetupState } = await import("@/features/team/setup-checklist-server"));
    ({ dismissTeamSetup } = await import("@/features/team/actions"));
    ({ saveFeatures } = await import("@/features/salon/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Passos " + sfx}) returning id`;
    [{ id: dona }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    for (const [id, name] of [
      [uDona, "Dona"],
      [uBia, "Bia"],
    ])
      await admin`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        values (${id}, ${name}, ${id + "@x.com"}, true, now(), now())`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${uDona}, ${T}, 'owner', ${dona})`;
    me = { userId: uDona, tenantId: T, role: "owner", professionalId: dona };
  });
  afterAll(async () => {
    await admin`delete from memberships where tenant_id = ${T}`;
    await admin`delete from "user" where id in (${uDona}, ${uBia})`;
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("salão individual só com a dona: não aparece e para antes das leituras da equipe", async () => {
    membersOfSpy.mockClear();
    shellStatus.mockClear();
    expect((await teamSetupState(owner())).show).toBe(false);
    expect(membersOfSpy).not.toHaveBeenCalled();
    expect(shellStatus).not.toHaveBeenCalled();
  });

  it("gerente e profissional: não aparece", async () => {
    await admin`update tenants set plan = 'empresa' where id = ${T}`;
    expect((await teamSetupState({ tenantId: T, role: "admin", professionalId: null })).show).toBe(false);
    expect((await teamSetupState({ tenantId: T, role: "professional", professionalId: dona })).show).toBe(false);
    await admin`update tenants set plan = 'individual' where id = ${T}`;
  });

  it("respondeu 'com equipe' no primeiro acesso: aparece para a dona, com nada feito", async () => {
    const { saveOnboardingSalon } = await import("@/features/salon/actions");
    const fd = (team?: string) => {
      const f = new FormData();
      f.set("firstName", "Carla");
      f.set("lastName", "Mendes");
      f.set("name", "Studio Carla");
      f.append("segments", "nail_designer");
      if (team) f.set("team", team);
      return f;
    };
    expect(await saveOnboardingSalon(fd("x"))).toMatchObject({ ok: false, code: "VALIDATION", field: "team" });
    expect(await saveOnboardingSalon(fd())).toMatchObject({ ok: true });
    expect(await admin`select 1 from tenant_features where tenant_id = ${T}`).toHaveLength(0);
    expect(await saveOnboardingSalon(fd("team"))).toMatchObject({ ok: true });
    const s = await teamSetupState(owner());
    expect(s.show).toBe(true);
    expect(s.doneCount).toBe(0);
  });

  it("cada passo se marca pelos dados", async () => {
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: carla }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',2) returning id`;
    expect(await stepsOf()).toMatchObject({
      add_professionals: true,
      send_invites: false,
      hours: false,
      roles_and_terms: false,
    });

    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${uBia}, ${T}, 'professional', ${bia})`;
    await admin`insert into team_invites (tenant_id, role, professional_id, token_hash, expires_at)
      values (${T}, 'professional', ${carla}, ${"h" + sfx}, now() + interval '7 days')`;
    // Convite só conta quando chega no celular (0143)
    await admin`update team_invites set delivery = 'sent' where professional_id = ${carla}`;
    expect((await stepsOf()).send_invites).toBe(false);
    await admin`update team_invites set delivery = 'delivered' where professional_id = ${carla}`;
    expect((await stepsOf()).send_invites).toBe(true);
    expect((await teamSetupState(owner())).accepted).toBe(1);

    for (const p of [dona, bia, carla])
      await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${p}, 1, '09:00', '18:00')`;
    expect((await stepsOf()).hours).toBe(true);

    await admin`update professionals set terms_saved_at = now() where id in (${bia}, ${carla})`;
    expect((await stepsOf()).roles_and_terms).toBe(true);

    expect(await saveFeatures({ commissionEnabled: true })).toMatchObject({ ok: true });
    expect((await stepsOf()).features).toBe(true);

    await admin`update professionals set calendar_token_hash = ${"feed" + sfx} where id = ${dona}`;
    expect((await stepsOf()).salon_calendar).toBe(true);

    expect((await stepsOf()).whatsapp).toBe(false);
    shell.whatsapp = "open";
    const s = await teamSetupState(owner());
    expect(s.doneCount).toBe(7);
    expect(s.show).toBe(false);
    shell.whatsapp = "other";
  });

  it("Fazer depois grava team_setup_dismissed_at (só a dona)", async () => {
    await admin`update professionals set terms_saved_at = null where id = ${carla}`;
    expect((await teamSetupState(owner())).show).toBe(true);
    me = { userId: uBia, tenantId: T, role: "admin", professionalId: bia };
    expect(await dismissTeamSetup()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    me = { userId: uDona, tenantId: T, role: "owner", professionalId: dona };
    expect(await dismissTeamSetup()).toMatchObject({ ok: true });
    const [f] = await admin`select team_setup_dismissed_at from tenant_features where tenant_id = ${T}`;
    expect(f!.team_setup_dismissed_at).not.toBeNull();
    expect((await teamSetupState(owner())).show).toBe(false);
  });
});
