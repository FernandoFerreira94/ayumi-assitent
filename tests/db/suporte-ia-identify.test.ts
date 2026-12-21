// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Onde mora cada telefone: o do dono é `tenants.business_phone` (comercial) ou `memberships.phone_e164`
 * (pessoal, role owner); o da profissional é `professionals.phone_e164` ou a membership professional.
 */
d("Suporte IA: identificação pelo número (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let store: typeof import("@/features/suporte-ia/store");
  const OWNER = "+5512992184940";
  const STAFF = "+5511988887777";
  const ids: string[] = [];

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    store = await import("@/features/suporte-ia/store");
  });
  beforeEach(async () => {
    if (ids.length) await admin`delete from tenants where id = any(${ids})`;
    ids.length = 0;
    await admin`delete from bolha_contacts where phone = ${OWNER}`;
  });
  afterAll(async () => {
    if (ids.length) await admin`delete from tenants where id = any(${ids})`;
    await admin`delete from bolha_contacts where phone = ${OWNER}`;
    await admin.end();
  });

  async function tenant(name: string, phone: string | null, closed = false) {
    const [t] = await admin<{ id: string }[]>`
      insert into tenants (name, business_phone, closed_at, read_only_since)
      values (${name}, ${phone}, ${closed ? new Date() : null}, ${closed ? new Date() : null})
      returning id`;
    ids.push(t.id);
    return t.id;
  }

  it("owners() acha pelo telefone comercial, em qualquer formato e sem o 9", async () => {
    const a = await tenant("Bella", "+5512992184940");
    await tenant("Outro", "+5521911112222");
    const lookup = store.dbSenderLookup();
    expect(await lookup.owners("5512992184940")).toEqual([{ id: a, name: "Bella" }]);
    expect(await lookup.owners("+551292184940")).toEqual([{ id: a, name: "Bella" }]);
  });

  it("owners() acha também pelo telefone pessoal do dono (memberships.phone_e164)", async () => {
    const a = await tenant("Bella", null);
    const uid = `u-${a}`;
    await admin`insert into "user" (id, name, email) values (${uid}, 'Carla', ${`${uid}@t.test`})`;
    await admin`insert into memberships (user_id, tenant_id, role, phone_e164) values (${uid}, ${a}, 'owner', ${OWNER})`;
    try {
      expect(await store.dbSenderLookup().owners(OWNER)).toEqual([{ id: a, name: "Bella" }]);
      expect(await store.dbSenderLookup().staff(OWNER)).toEqual([]);
    } finally {
      await admin`delete from memberships where user_id = ${uid}`;
      await admin`delete from "user" where id = ${uid}`;
    }
  });

  it("estúdio fechado ainda aparece", async () => {
    const a = await tenant("Fechado", OWNER, true);
    expect(await store.dbSenderLookup().owners(OWNER)).toEqual([{ id: a, name: "Fechado" }]);
  });

  it("staff() acha pelo telefone da profissional", async () => {
    const b = await tenant("Espaço Lu", null);
    await admin`insert into professionals (tenant_id, display_name, phone_e164) values (${b}, 'Ana', ${STAFF})`;
    expect(await store.dbSenderLookup().staff("+55 (11) 98888-7777")).toEqual([{ id: b, name: "Espaço Lu" }]);
    expect(await store.dbSenderLookup().owners(STAFF)).toEqual([]);
  });

  it("guarda e lê o estúdio escolhido no contato", async () => {
    const a = await tenant("Bella", OWNER);
    await admin`insert into bolha_contacts (phone) values (${OWNER})`;
    expect(await store.getContactTenant(OWNER)).toBeNull();
    await store.setContactTenant(OWNER, a);
    expect(await store.getContactTenant(OWNER)).toBe(a);
    await store.setContactTenant(OWNER, null);
    expect(await store.getContactTenant(OWNER)).toBeNull();
  });
});
