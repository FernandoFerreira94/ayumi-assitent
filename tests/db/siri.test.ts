// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const USERS = ["u-dona-a", "u-prof-a", "u-dona-b", "u-sem-vinculo", "u-prof-sem", "u-recepcao-a"];

d("chave de aparelho da Siri (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, P1: string;
  let key: typeof import("@/features/atalhos/device-key");

  beforeAll(async () => {
    key = await import("@/features/atalhos/device-key");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin`delete from tenants`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Studio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Studio B') returning id`;
    [{ id: P1 }] =
      await admin`insert into professionals (tenant_id,display_name,position) values (${A},'P1',0) returning id`;
    await admin`insert into professionals (tenant_id,display_name,position) values (${A},'P2',1)`;
    for (const u of USERS) await admin`insert into "user" (id, name, email) values (${u}, ${u}, ${u + "@t.test"})`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-dona-a',${A},'owner')`;
    await admin`insert into memberships (user_id,tenant_id,role,professional_id) values ('u-prof-a',${A},'professional',${P1})`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-dona-b',${B},'owner')`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-prof-sem',${A},'professional')`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-recepcao-a',${A},'reception')`;
  });

  afterAll(async () => {
    await admin`delete from tenants`;
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin.end();
  });

  it("chave da Siri não vale no widget nem o contrário", async () => {
    const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
    const w = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "widget");
    expect(await key.resolveDevice(s, "widget")).toBeNull();
    expect(await key.resolveDevice(w, "siri")).toBeNull();
  });

  it("a 4ª chave da Siri desliga só a mais antiga da Siri, nunca a do widget", async () => {
    const me = { tenantId: A, userId: "u-dona-a" };
    const w = await key.issueDeviceToken(me, "widget");
    const s: string[] = [];
    for (let i = 0; i < 4; i++) s.push(await key.issueDeviceToken(me, "siri"));
    expect(await key.resolveDevice(s[0]!, "siri")).toBeNull();
    expect(await key.resolveDevice(s[3]!, "siri")).not.toBeNull();
    expect(await key.resolveDevice(w, "widget")).not.toBeNull();
  });

  it("profissional resolve para a própria agenda; sem profissional ligada, null", async () => {
    const p = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-a" }, "siri");
    expect(await key.resolveDevice(p, "siri")).toMatchObject({ professionalId: P1 });
    const x = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-sem" }, "siri");
    expect(await key.resolveDevice(x, "siri")).toBeNull();
  });

  it("recepção resolve com o próprio papel e vê todas as agendas", async () => {
    const r = await key.issueDeviceToken({ tenantId: A, userId: "u-recepcao-a" }, "siri");
    const access = await key.resolveDevice(r, "siri");
    expect(access).toMatchObject({ tenantId: A, actor: { role: "reception", professionalId: null } });
    expect(access).toHaveProperty("professionalId", undefined);
  });

  it("revogar só vale para o dono da chave e no escopo certo", async () => {
    const me = { tenantId: A, userId: "u-dona-a" };
    const s = await key.issueDeviceToken(me, "siri");
    await key.revokeDeviceToken({ tenantId: A, userId: "u-prof-a" }, "siri", s);
    await key.revokeDeviceToken(me, "widget", s);
    expect(await key.resolveDevice(s, "siri")).not.toBeNull();
    await key.revokeDeviceToken(me, "siri", s);
    expect(await key.resolveDevice(s, "siri")).toBeNull();
  });

  it('passou do limite por chave: "limite"', async () => {
    const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
    for (let i = 0; i < 30; i++) expect(await key.resolveDevice(s, "siri")).not.toBe("limite");
    expect(await key.resolveDevice(s, "siri")).toBe("limite");
  });
});
