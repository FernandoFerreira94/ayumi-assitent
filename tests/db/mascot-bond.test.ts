// @vitest-environment node
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("intimidade com o mascote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  const user = `mb-${Date.now()}`;
  let getDb: typeof import("@/db/client").getDb;
  let touchBond: typeof import("@/features/salon/mascot-bond").touchBond;
  const touch = async (day: string) => (await touchBond(getDb(), user, day)).days;
  const wear = (kind: string) => getDb().execute(sql`update memberships set mascot = ${kind} where user_id = ${user}`);

  beforeAll(async () => {
    ({ getDb } = await import("@/db/client"));
    ({ touchBond } = await import("@/features/salon/mascot-bond"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Intimidade " + user}) returning id`;
    await admin`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      values (${user}, 'Lia', ${user + "@x.com"}, true, now(), now())`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${user}, ${T}, 'owner')`;
  });
  afterAll(async () => {
    await admin`delete from "user" where id = ${user}`;
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("conta um dia por data, mesmo em paralelo", async () => {
    const both = await Promise.all([touch("2026-12-01"), touch("2026-12-01")]);
    expect(both).toEqual([1, 1]);
    expect(await touch("2026-12-01")).toBe(1);
    expect(await touch("2026-12-02")).toBe(2);
    expect(await touch("2026-12-07")).toBe(3); // dias pulados somam só 1
    expect(await touch("2026-12-03")).toBe(3); // data anterior não muda nada
  });

  it("cada mascote tem a sua contagem", async () => {
    await wear("gorila");
    expect(await touch("2026-12-08")).toBe(1);
    await wear("bolha");
    expect(await touch("2026-12-08")).toBe(4);
  });

  it("app_user não lê a tabela e apagar a pessoa apaga as linhas", async () => {
    await expect(
      admin.begin(async (tx) => {
        await tx`set local role app_user`;
        return tx`select * from mascot_bonds`;
      }),
    ).rejects.toThrow(/permission denied/);
    await admin`delete from "user" where id = ${user}`;
    expect(await admin`select 1 from mascot_bonds where user_id = ${user}`).toHaveLength(0);
  });
});
