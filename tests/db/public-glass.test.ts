// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { linkGlass } from "@/features/public-booking/glass";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const env = { ADMIN_USER_IDS: "link-dona", LIQUID_GLASS: "admin" };

d("Liquid Glass no link público (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let ours: string, other: string;

  beforeAll(() => {
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    for (const id of ["link-dona", "link-outra"])
      await admin`insert into "user" (id, name, email, "emailVerified") values (${id}, 'x', ${`${id}@db.test`}, true) on conflict (id) do nothing`;
    [{ id: ours }] = await admin`insert into tenants (name) values ('Nosso') returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    await admin`insert into memberships (tenant_id, user_id, role) values (${ours}, 'link-dona', 'owner'), (${other}, 'link-outra', 'owner')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id in ('link-dona', 'link-outra')`;
    await admin.end();
  });

  it("vale só para o estabelecimento cujo dono tem a chave", async () => {
    expect(await linkGlass(ours, env)).toBe(true);
    expect(await linkGlass(other, env)).toBe(false);
  });

  it("quem tem a chave mas só trabalha no estabelecimento não liga o vidro dele", async () => {
    await admin`update memberships set role = 'professional' where tenant_id = ${ours}`;
    expect(await linkGlass(ours, env)).toBe(false);
  });

  it("off desliga para todos; sem a variável vale para todos", async () => {
    expect(await linkGlass(ours, { ...env, LIQUID_GLASS: "off" })).toBe(false);
    expect(await linkGlass(other, {})).toBe(true);
  });
});
