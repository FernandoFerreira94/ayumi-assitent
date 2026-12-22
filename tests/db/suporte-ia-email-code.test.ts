// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Suporte IA: vínculo por código no e-mail (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let store: typeof import("@/features/suporte-ia/store");
  let mod: typeof import("@/features/suporte-ia/email-code");
  const PHONE = "+5512992180000";
  const KEY = "1292180000";
  let tenantId = "";
  let uid = "";

  async function cleanup() {
    await admin`delete from support_email_codes where phone = ${KEY}`;
    await admin`delete from bolha_contacts where phone = ${PHONE}`;
    if (uid) {
      await admin`delete from memberships where user_id = ${uid}`;
      await admin`delete from "user" where id = ${uid}`;
    }
    if (tenantId) await admin`delete from tenants where id = ${tenantId}`;
    tenantId = uid = "";
  }

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    store = await import("@/features/suporte-ia/store");
    mod = await import("@/features/suporte-ia/email-code");
  });
  beforeEach(async () => {
    await cleanup();
    const [t] = await admin<{ id: string }[]>`insert into tenants (name) values ('Bella') returning id`;
    tenantId = t.id;
    uid = `u-${tenantId}`;
    await admin`insert into "user" (id, name, email) values (${uid}, 'Carla', 'Carla.Teste@Bella.test')`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${uid}, ${tenantId}, 'owner')`;
  });
  afterAll(async () => {
    await cleanup();
    await admin.end();
  });

  function deps() {
    const sent: string[] = [];
    const real = store.dbEmailCodeDeps();
    return {
      sent,
      deps: { ...real, random: () => "246810", sendEmail: vi.fn(async (_to: string, code: string) => (sent.push(code), true)) },
    };
  }

  it("acha o estúdio pelo e-mail do dono, sem diferenciar maiúsculas", async () => {
    expect(await store.findTenantByOwnerEmail(" carla.teste@bella.test ")).toBe(tenantId);
    expect(await store.findTenantByOwnerEmail("outra@bella.test")).toBeNull();
  });

  it("código certo grava o estúdio e verified_email_at no contato e apaga o código", async () => {
    const { deps: dd, sent } = deps();
    expect(await mod.startEmailLink(PHONE, "carla.teste@bella.test", dd)).toBe("enviado");
    expect(sent).toEqual(["246810"]);
    const [row] = await admin`select code_hash, attempts from support_email_codes where phone = ${KEY}`;
    expect(row.code_hash).toBe(mod.hashCode(PHONE, "246810"));
    expect(await mod.confirmEmailCode(PHONE, "246810", dd)).toEqual({ status: "ok", tenantId });
    const [c] = await admin`select tenant_id, verified_email_at from bolha_contacts where phone = ${PHONE}`;
    expect(c.tenant_id).toBe(tenantId);
    expect(c.verified_email_at).not.toBeNull();
    expect(await admin`select 1 from support_email_codes where phone = ${KEY}`).toHaveLength(0);
  });

  it("5 erros bloqueiam; pedir de novo não destrava enquanto o código vive, só depois de vencer", async () => {
    const { deps: dd } = deps();
    await mod.startEmailLink(PHONE, "carla.teste@bella.test", dd);
    for (let i = 0; i < 5; i++) expect((await mod.confirmEmailCode(PHONE, "000000", dd)).status).toBe("errado");
    expect((await mod.confirmEmailCode(PHONE, "246810", dd)).status).toBe("bloqueado");
    expect(await admin`select 1 from bolha_contacts where phone = ${PHONE} and tenant_id is not null`).toHaveLength(0);
    await mod.startEmailLink(PHONE, "carla.teste@bella.test", dd);
    const [still] = await admin`select attempts from support_email_codes where phone = ${KEY}`;
    expect(still.attempts).toBe(6);
    await admin`update support_email_codes set expires_at = now() - interval '1 minute' where phone = ${KEY}`;
    await mod.startEmailLink(PHONE, "carla.teste@bella.test", dd);
    const [row] = await admin`select attempts from support_email_codes where phone = ${KEY}`;
    expect(row.attempts).toBe(0);
  });

  it("código vencido não vincula", async () => {
    const { deps: dd } = deps();
    await mod.startEmailLink(PHONE, "carla.teste@bella.test", dd);
    await admin`update support_email_codes set expires_at = now() - interval '1 minute' where phone = ${KEY}`;
    expect((await mod.confirmEmailCode(PHONE, "246810", dd)).status).toBe("vencido");
  });
});
