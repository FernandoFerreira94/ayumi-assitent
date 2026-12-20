// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sfx = Date.now();
const OWNER = `u-setup-owner-${sfx}`;
const PRO = `u-setup-pro-${sfx}`;
let me = { userId: PRO, tenantId: "", role: "professional" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
let pushed: { userId: string; title: string }[] = [];
vi.mock("@/features/push/webpush", () => ({
  pushFromEnv: () => ({
    send: async (sub: { userId: string }, payload: { title: string }) => {
      pushed.push({ userId: sub.userId, title: payload.title });
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("primeiro acesso do profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, bia: string, outra: string;
  let actions: typeof import("@/features/team/setup-actions");
  let needsSetup: (id: string) => Promise<boolean>;

  const row = async (id: string) =>
    (await admin`select full_name, birth_date::text as birth_date, instagram, payout_method, payout_details,
      pix_key_type, payout_holder, setup_done_at from professionals where id = ${id}`)[0];

  beforeAll(async () => {
    actions = await import("@/features/team/setup-actions");
    const core = await import("@/features/team/core");
    const { withTenant } = await import("@/db/client");
    needsSetup = (id) => withTenant(T, (tx) => core.needsSetup(tx, id));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Primeiro acesso " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Vizinho " + sfx}) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: outra }] =
      await admin`insert into professionals (tenant_id, display_name) values (${X},'Outra') returning id`;
    for (const u of [OWNER, PRO]) await admin`insert into "user" (id, name, email) values (${u}, ${u}, ${u + "@x.com"})`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${OWNER}, ${T}, 'owner')`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id)
      values (${PRO}, ${T}, 'professional', ${bia})`;
    for (const u of [OWNER, PRO])
      await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
        values (${T}, ${u}, ${"https://push.test/" + u}, 'k', 'a')`;
    me = { userId: PRO, tenantId: T, role: "professional", professionalId: bia };
  }, 120_000);
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin`delete from "user" where id in (${OWNER}, ${PRO})`;
    await admin.end();
  });

  it("profissional novo precisa do primeiro acesso; quem já terminou não", async () => {
    expect(await needsSetup(bia)).toBe(true);
    const [{ id }] = await admin`insert into professionals (tenant_id, display_name, setup_done_at)
      values (${T}, 'Antiga', now()) returning id`;
    expect(await needsSetup(id)).toBe(false);
  });

  it("saveMyProfile grava nome completo, nascimento e Instagram", async () => {
    const res = await actions.saveMyProfile({ fullName: "Beatriz  dos Santos", birthDate: "1998-05-20", instagram: "@Bia.Studio" });
    expect(res.ok).toBe(true);
    expect(await row(bia)).toMatchObject({ full_name: "Beatriz dos Santos", birth_date: "1998-05-20", instagram: "bia.studio" });
    expect(await actions.saveMyProfile({ fullName: "Bia", birthDate: "1998-05-20", instagram: null })).toMatchObject({
      ok: false,
      field: "fullName",
    });
  });

  it("saveMyPix grava e avisa só a dona, e só quando a chave muda", async () => {
    pushed = [];
    const pix = { type: "phone" as const, key: "(12) 98123-4567", holder: "Beatriz dos Santos" };
    expect((await actions.saveMyPix(pix)).ok).toBe(true);
    expect(await row(bia)).toMatchObject({
      payout_method: "pix",
      payout_details: "+5512981234567",
      pix_key_type: "phone",
      payout_holder: "Beatriz dos Santos",
    });
    expect((await actions.saveMyPix(pix)).ok).toBe(true);
    expect(pushed).toEqual([{ userId: OWNER, title: "Bia atualizou a chave Pix" }]);
    expect(await actions.saveMyPix({ ...pix, key: "123" })).toMatchObject({ ok: false, field: "key" });
  });

  it("saveMyContact grava nome e telefone e recusa número de outra pessoa ou do salão", async () => {
    const phoneOf = async (id: string) => (await admin`select phone_e164 from professionals where id = ${id}`)[0].phone_e164;
    expect((await actions.saveMyContact({ fullName: "Bia  Souza", phone: "(11) 98888-7777" })).ok).toBe(true);
    expect(await row(bia)).toMatchObject({ full_name: "Bia Souza" });
    expect(await phoneOf(bia)).toBe("+5511988887777");
    expect(await actions.saveMyContact({ fullName: "Bia", phone: "(11) 98888-7777" })).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "fullName",
    });
    expect(await actions.saveMyContact({ fullName: "Bia Souza", phone: "123" })).toMatchObject({ ok: false, field: "phone" });
    // Outra pessoa da equipe
    await admin`insert into professionals (tenant_id, display_name, phone_e164) values (${T}, 'Carla', '+5511977776666')`;
    expect(await actions.saveMyContact({ fullName: "Bia Souza", phone: "(11) 97777-6666" })).toMatchObject({
      ok: false,
      code: "PHONE_IN_TEAM",
      field: "phone",
    });
    // Telefone do estabelecimento
    await admin`update tenants set business_phone = '+5511966665555' where id = ${T}`;
    expect(await actions.saveMyContact({ fullName: "Bia Souza", phone: "(11) 96666-5555" })).toMatchObject({
      ok: false,
      code: "PHONE_IS_SALON",
      field: "phone",
    });
    // Nada mudou nas recusas
    expect(await phoneOf(bia)).toBe("+5511988887777");
  });

  it("finishSetup grava setup_done_at e avisa a dona uma vez", async () => {
    pushed = [];
    expect((await actions.finishSetup()).ok).toBe(true);
    expect((await actions.finishSetup()).ok).toBe(true);
    expect((await row(bia))!.setup_done_at).not.toBeNull();
    expect(await needsSetup(bia)).toBe(false);
    expect(pushed).toEqual([{ userId: OWNER, title: "Bia entrou na equipe" }]);
  });

  it("não altera profissional de outro salão (NOT_FOUND) e só o papel profissional usa", async () => {
    const mine = me;
    me = { ...mine, professionalId: outra };
    expect(await actions.saveMyProfile({ fullName: "Invasora Silva", birthDate: "1990-01-01", instagram: null })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect(await actions.finishSetup()).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.saveMyContact({ fullName: "Invasora Silva", phone: "(11) 95555-4444" })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect((await row(outra))!.full_name).toBeNull();
    me = { ...mine, userId: OWNER, role: "owner" };
    expect(await actions.finishSetup()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await actions.saveMyContact({ fullName: "Dona Souza", phone: "(11) 94444-3333" })).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    me = mine;
  });
});
