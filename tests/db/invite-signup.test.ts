// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashInviteToken, newInviteToken } from "@/features/team/invite";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Convite sem entrada implícita: o cadastro nunca põe a conta no salão; só a confirmação explícita põe. */
d("convite: cadastro não entra sozinho, confirmação entra (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/team/invite-accept");
  let A = "";
  let P = "";
  const token = newInviteToken();
  const USERS = ["sig-sobra", "sig-sem-convite", "sig-outro"];

  beforeAll(async () => {
    mod = await import("@/features/team/invite-accept");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Studio Convite') returning id`;
    [{ id: P }] = await admin`insert into professionals (tenant_id, display_name) values (${A}, 'Bia') returning id`;
    await admin`insert into team_invites (tenant_id, token_hash, role, professional_id, expires_at)
      values (${A}, ${hashInviteToken(token)}, 'professional', ${P}, now() + interval '7 days')`;
    for (const id of USERS) await admin`insert into "user" (id, name, email) values (${id}, ${id}, ${id + "@x.com"})`;
  });

  afterAll(async () => {
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  const memberships = (user: string) => admin`select tenant_id, role, professional_id from memberships where user_id = ${user}`;

  it("cookie de convite que sobrou + cadastro de outra pessoa: não entra no salão e o convite segue sem uso", async () => {
    expect(await mod.onUserCreated({ id: "sig-sobra", name: "Sobra" }, token)).toBe("awaiting_invite");
    expect(await memberships("sig-sobra")).toHaveLength(0);
    const [i] = await admin`select used_at from team_invites where token_hash = ${hashInviteToken(token)}`;
    expect(i.used_at).toBeNull();
  });

  it("cadastro sem convite (ou com convite inválido) ganha o próprio estúdio, como sempre", async () => {
    expect(await mod.onUserCreated({ id: "sig-sem-convite", name: "Ana" }, null)).toBe("own_studio");
    expect(await mod.onUserCreated({ id: "sig-outro", name: "Cris" }, newInviteToken())).toBe("own_studio");
    const [m] = await memberships("sig-sem-convite");
    expect(m!.role).toBe("owner");
    expect(m!.tenant_id).not.toBe(A);
    // Nome vazio: o primeiro acesso pergunta o nome do estabelecimento
    const [t] = await admin`select name, second_reminder_hours from tenants where id = ${m!.tenant_id}`;
    expect(t!.second_reminder_hours).toBeNull(); // 2º aviso nasce desligado
    expect(t!.name).toBe("");
    // A dona já nasce ligada à profissional do salão (como o backfill da 0073): a Equipe a mostra com login
    const [p] = await admin`select id, display_name, active from professionals where tenant_id = ${m!.tenant_id}`;
    expect(p).toMatchObject({ display_name: "Ana", active: true });
    expect(m!.professional_id).toBe(p!.id);
  });

  it("confirmação explícita entra no salão com o papel e a profissional do convite", async () => {
    expect(await mod.acceptInvite(token, "sig-sobra")).toEqual({ ok: true, tenantId: A });
    expect(await memberships("sig-sobra")).toEqual([{ tenant_id: A, role: "professional", professional_id: P }]);
  });

  it("confirmar de novo (convite usado) ou com conta que já tem salão é recusado com o código certo", async () => {
    expect(await mod.acceptInvite(token, "sig-outro")).toEqual({ ok: false, code: "INVITE_USED" });
    expect(await mod.acceptInvite("nao-e-token", "sig-outro")).toEqual({ ok: false, code: "INVITE_INVALID" });
    expect((await memberships("sig-outro")).every((m) => m.tenant_id !== A)).toBe(true);
  });
});
