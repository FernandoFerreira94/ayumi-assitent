// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { NoticeDeps } from "@/features/suporte-ia/notice";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-21T15:00:00Z");
const PHONE = "+5511988887777";
/** O mesmo número como o WhatsApp às vezes entrega: sem o nono dígito. */
const PHONE_OLD = "+551188887777";

d("aviso ativo: dona, PARAR e reserva (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let deps: NoticeDeps;
  let T: string;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const { dbNoticeDeps } = await import("@/features/suporte-ia/notice-db");
    deps = dbNoticeDeps({ SUPPORT_NOTICES_ENABLED: "true" }, () => NOW);
  });
  beforeEach(async () => {
    [{ id: T }] = await admin`insert into tenants (name, business_phone) values ('Studio Lia', '+551133334444') returning id`;
    await admin`insert into "user" (id, name, email) values
      ('notice-1', 'Lia Souza', 'lia@notice.test'), ('notice-2', 'Bia', 'bia@notice.test')`;
    await admin`insert into memberships (user_id, tenant_id, role, phone_e164) values
      ('notice-1', ${T}, 'owner', ${PHONE}), ('notice-2', ${T}, 'professional', '+5511977776666')`;
  });
  afterEach(async () => {
    await admin`delete from bolha_contacts where phone in (${PHONE}, ${PHONE_OLD})`;
    await admin`delete from memberships where tenant_id = ${T}`;
    await admin`delete from "user" where id in ('notice-1', 'notice-2')`;
    await admin`delete from tenants where id = ${T}`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("dona: primeiro nome e telefone pessoal; sem ele, o do estúdio; sem nenhum, null", async () => {
    expect(await deps.owner(T)).toEqual({ phone: PHONE, name: "Lia" });
    await admin`update memberships set phone_e164 = null where user_id = 'notice-1'`;
    expect(await deps.owner(T)).toEqual({ phone: "+551133334444", name: "Lia" });
    await admin`update tenants set business_phone = null where id = ${T}`;
    expect(await deps.owner(T)).toBeNull();
  });

  it("PARAR vale mesmo quando o WhatsApp entrega o número sem o nono dígito", async () => {
    expect(await deps.optedOut(PHONE)).toBe(false);
    await admin`insert into bolha_contacts (phone, opted_out_at) values (${PHONE_OLD}, now())`;
    expect(await deps.optedOut(PHONE)).toBe(true);
    expect(await deps.optedOut("+5521988887777")).toBe(false);
  });

  it("reserva uma vez só, entra na conversa já existente do número e pode ser liberada", async () => {
    await admin`insert into bolha_contacts (phone) values (${PHONE_OLD})`;
    const n = { id: "notice:x", phone: PHONE, text: "Oi" };
    expect(await deps.claim(n, NOW)).toBe(true);
    expect(await deps.claim(n, NOW)).toBe(false);
    const rows = await admin`select phone, role, kind, text from bolha_messages where id = 'notice:x'`;
    expect(rows.map((r) => ({ ...r }))).toEqual([{ phone: PHONE_OLD, role: "out", kind: "notice", text: "Oi" }]);
    await deps.release("notice:x");
    expect(await deps.claim(n, NOW)).toBe(true);
  });

  it("número novo ganha contato", async () => {
    expect(await deps.claim({ id: "notice:y", phone: PHONE, text: "Oi" }, NOW)).toBe(true);
    expect(await admin`select 1 from bolha_contacts where phone = ${PHONE}`).toHaveLength(1);
  });

  it("sem a variável ligada, fica desligado", async () => {
    const { dbNoticeDeps } = await import("@/features/suporte-ia/notice-db");
    expect(dbNoticeDeps({}).enabled).toBe(false);
  });
});
