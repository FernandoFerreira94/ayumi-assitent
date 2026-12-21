// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashInviteToken, newInviteToken } from "@/features/team/invite";

vi.mock("server-only", () => ({}));
// Push quebrado: o aviso de entrada nunca pode derrubar o aceite do convite
vi.mock("@/features/push/webpush", () => ({
  pushFromEnv: () => ({
    send: async () => {
      throw new Error("push fora do ar");
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** "Entrou na equipe": lista dos últimos 72 h (por salão) e push que nunca lança (Postgres real). */
d("convite aceito: aviso de entrada (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/team/invite-joined");
  let db: typeof import("@/db/client");
  let A = "";
  let B = "";
  const sfx = Date.now();
  const users = [`ij-dona-${sfx}`, `ij-novo-${sfx}`];

  const invite = async (tenant: string, role: string, prof: string | null, usedHoursAgo: number | null) =>
    admin`insert into team_invites (tenant_id, token_hash, role, professional_id, expires_at, used_at)
      values (${tenant}, ${hashInviteToken(newInviteToken())}, ${role}, ${prof},
        now() + interval '48 hours',
        ${usedHoursAgo == null ? null : admin`now() - ${usedHoursAgo + " hours"}::interval`})`;

  beforeAll(async () => {
    mod = await import("@/features/team/invite-joined");
    db = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: A }] = await admin`insert into tenants (name) values (${"Salão Entrada A " + sfx}) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values (${"Salão Entrada B " + sfx}) returning id`;
    const [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A}, 'Bia Souza', 1) returning id`;
    const [{ id: eva }] = await admin`insert into professionals (tenant_id, display_name, position) values (${B}, 'Eva', 1) returning id`;
    await invite(A, "professional", bia, 1); // entrou há 1 h
    await invite(A, "admin", null, 2); // gerente, sem profissional
    await invite(A, "professional", bia, 100); // fora da janela de 72 h
    await invite(A, "reception", null, null); // ainda não usado
    await invite(B, "professional", eva, 1); // de outro salão
    for (const id of users) await admin`insert into "user" (id, name, email) values (${id}, ${id}, ${id + "@x.com"})`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${users[0]!}, ${A}, 'owner')`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${A}, ${users[0]!}, 'https://push.test/dona', 'p', 'a')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${A}, ${B})`;
    for (const id of users) await admin`delete from "user" where id = ${id}`;
    await admin.end();
  });

  it("listRecentJoins traz só os usados nas últimas 72 h do salão ativo", async () => {
    const rows = await db.withTenant(A, (tx) => mod.listRecentJoins(tx, new Date()));
    expect(rows.map((r) => r.name).sort()).toEqual(["Bia Souza", "Gerente"]);
  });

  it("notifyInviteJoined com push quebrado não lança", async () => {
    await expect(mod.notifyInviteJoined(A, "Bia Souza", users[1])).resolves.toBeUndefined();
  });
});
