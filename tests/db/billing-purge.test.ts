// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2027-04-08T12:00:00Z");
const DAY = 24 * 3_600_000;
const PURGE_AT = new Date("2027-04-07T03:00:00Z");

d("limpeza dos 90 dias (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/billing/purge");
  let T: string;
  let U: string;
  let revoked: string[];
  let removed: string[];
  const deps = () => ({
    revokeGoogle: async (id: string) => void revoked.push(id),
    disconnect: async (wa: { instance: string | null }) => void (wa.instance && removed.push(wa.instance)),
  });

  /** Dados de operação encadeados por FK sem cascata (ledger→agendamento, stock→despesa) para provar a ordem. */
  const populate = async (tenant: string, tag: string) => {
    const [{ id: cid }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${tenant}, ${"Ana " + tag}, '+5511999990001') returning id`;
    const [{ id: sid }] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${tenant}, 'Unha', 60, 5000) returning id`;
    const [{ id: aid }] = await admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${cid}, ${sid}, '2027-05-01T12:00:00Z', '2027-05-01T13:00:00Z', 5000, 'confirmed') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents) values (${tenant}, ${cid}, ${aid}, 'payment', 5000)`;
    await admin`insert into messages (tenant_id, client_id, direction, kind, body) values (${tenant}, ${cid}, 'in', 'client', 'oi')`;
    const [{ id: eid }] = await admin`insert into expenses (tenant_id, spent_on, amount_cents, category) values (${tenant}, '2027-01-01', 1000, 'aluguel') returning id`;
    const [{ id: pid }] = await admin`insert into products (tenant_id, name, price_cents) values (${tenant}, 'Esmalte', 1500) returning id`;
    await admin`insert into stock_moves (tenant_id, product_id, expense_id, kind, qty) values (${tenant}, ${pid}, ${eid}, 'purchase', 3)`;
    await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${tenant}, 1, '09:00', '18:00')`;
    await admin`insert into owner_notices (tenant_id, kind, day, title, body) values (${tenant}, 'morning', '2027-01-01', 't', 'b')`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${tenant}, 'u-own', ${"https://x/" + tag}, 'k', 'a')`;
    await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status) values (${tenant}, 'msgs_500', 500, 1000, 'approved')`;
  };
  const sub = async (tenant: string, tag: string) => {
    const [{ id }] = await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end)
      values (${tenant}, 'individual', 'month', 'canceled', 3990, ${new Date("2027-01-07T03:00:00Z")}) returning id`;
    await admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status) values (${tenant}, ${id}, ${"pay-" + tag}, 3990, 'approved')`;
    await admin`insert into billing_courtesy_grants (tenant_id, subscription_id, days, source, starts_at, ends_at)
      values (${tenant}, ${id}, 14, 'admin', '2026-12-01', '2026-12-15')`;
  };
  const tenantTables = async (): Promise<string[]> =>
    (
      await admin`select c.table_name as t from information_schema.columns c
        join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
        where c.table_schema = 'public' and c.column_name = 'tenant_id' and x.table_type = 'BASE TABLE' order by 1`
    ).map((r) => r.t as string);
  /** Contagem de linhas por tabela com tenant_id para um estabelecimento. */
  const counts = async (tenant: string) => {
    const out: Record<string, number> = {};
    for (const t of await tenantTables())
      out[t] = (await admin.unsafe(`select count(*)::int as n from "${t}" where tenant_id = $1`, [tenant]))[0].n;
    return out;
  };

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    vi.stubEnv("BILLING_COURTESY_EMAILS", "");
    mod = await import("@/features/billing/purge");
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
    revoked = [];
    removed = [];
    await admin`insert into "user" (id, name, email) values ('u-own', 'Lia', 'lia@example.test')`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, address, pix_key, calendar_token_hash, instagram, read_only_since, purge_at)
      values ('Studio Lia', 'inst-lia', 'Rua A, 1', 'chave-pix', 'hash-cal', '@lia', '2027-01-07T03:00:00Z', ${PURGE_AT}) returning id`;
    [{ id: U }] = await admin`insert into tenants (name, whatsapp_instance, address) values ('Outro Studio', 'inst-outro', 'Rua B, 2') returning id`;
    // A dona que também atende: o vínculo aponta para uma profissional (FK sem cascata, 0073)
    const [{ id: prof }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Lia', 0) returning id`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values ('u-own', ${T}, 'owner', ${prof})`;
    await populate(T, "T");
    await populate(U, "U");
    await sub(T, "T");
    await sub(U, "U");
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
    await admin.end();
  });

  it("apaga toda tabela com tenant_id fora de KEEP_TABLES (lista vinda do banco) e deixa o outro estabelecimento intacto", async () => {
    const otherBefore = await counts(U);
    const keep = new Set<string>(mod.KEEP_TABLES);
    expect(Object.entries(await counts(T)).filter(([t, n]) => !keep.has(t) && n > 0).length).toBeGreaterThan(8); // fixture de verdade
    await mod.purgeTenantData(T, deps(), NOW);
    const after = await counts(T);
    for (const [t, n] of Object.entries(after)) if (!keep.has(t)) expect(n, `tabela ${t}`).toBe(0);
    expect(await counts(U)).toEqual(otherBefore); // nada fora do alvo
    expect(removed).toEqual(["inst-lia"]);
    expect(revoked).toEqual(["u-own"]);
  });

  it("a conta da Meta (token cifrado) é apagada na limpeza e nunca entra em KEEP_TABLES", async () => {
    expect(mod.KEEP_TABLES).not.toContain("whatsapp_meta_accounts");
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token)
      values (${T}, 'waba-T', 'pn-T', 'enc:t'), (${U}, 'waba-U', 'pn-U', 'enc:u')`;
    expect((await tenantTables()).includes("whatsapp_meta_accounts")).toBe(true);
    await mod.purgeTenantData(T, deps(), NOW);
    expect((await counts(T)).whatsapp_meta_accounts).toBe(0);
    expect((await counts(U)).whatsapp_meta_accounts).toBe(1);
  });

  it("a conta e os ids da Gupshup são apagados na limpeza e nunca entram em KEEP_TABLES", async () => {
    const tables = ["whatsapp_gupshup_accounts", "whatsapp_gupshup_ids"];
    for (const t of tables) expect(mod.KEEP_TABLES).not.toContain(t);
    await admin`insert into whatsapp_gupshup_accounts (tenant_id, app_id, phone_number_id, webhook_secret)
      values (${T}, 'app-T', 'pn-T', 'enc:t'), (${U}, 'app-U', 'pn-U', 'enc:u')`;
    await admin`insert into whatsapp_gupshup_ids (tenant_id, wamid, gs_id) values (${T}, 'w-T', 'g-T'), (${U}, 'w-U', 'g-U')`;
    await mod.purgeTenantData(T, deps(), NOW);
    expect(await counts(T)).toMatchObject({ whatsapp_gupshup_accounts: 0, whatsapp_gupshup_ids: 0 });
    expect(await counts(U)).toMatchObject({ whatsapp_gupshup_accounts: 1, whatsapp_gupshup_ids: 1 });
  });

  it("preserva o exigido por lei e o acesso: assinaturas, pagamentos, pacotes pagos, cortesias, vínculo e usuário", async () => {
    await mod.purgeTenantData(T, deps(), NOW);
    expect(await counts(T)).toMatchObject({
      billing_subscriptions: 1,
      billing_payments: 1,
      billing_courtesy_grants: 1,
      billing_message_packs: 1,
      memberships: 1,
    });
    expect((await admin`select count(*)::int as n from "user" where id = 'u-own'`)[0].n).toBe(1);
  });

  it("a linha do estabelecimento fica encerrada e sem dado pessoal nem link que funcione", async () => {
    await mod.purgeTenantData(T, deps(), NOW);
    const [t] = await admin`select * from tenants where id = ${T}`;
    expect(t.name).toBe("Estabelecimento encerrado");
    expect(t.closed_at).toEqual(NOW);
    expect(t.whatsapp_instance).toBeNull();
    expect(t.calendar_token_hash).toBeNull();
    expect(t.address).toBeNull(); // derruba o link do mapa
    expect(t.pix_key).toBeNull();
    expect(t.instagram).toBeNull();
    const [o] = await admin`select * from tenants where id = ${U}`;
    expect(o.name).toBe("Outro Studio");
    expect(o.whatsapp_instance).toBe("inst-outro");
    expect(o.closed_at).toBeNull();
  });

  it("falha ao revogar Google ou remover instância não impede a limpeza", async () => {
    await mod.purgeTenantData(
      T,
      { revokeGoogle: async () => Promise.reject(new Error("x")), disconnect: async () => Promise.reject(new Error("y")) },
      NOW,
    );
    expect((await admin`select closed_at from tenants where id = ${T}`)[0].closed_at).toEqual(NOW);
  });

  it("não age se ainda não venceu, se já reativou ou se já foi encerrado (nada apagado, nada chamado)", async () => {
    const before = await counts(T);
    await mod.purgeTenantData(T, deps(), new Date(PURGE_AT.getTime() - DAY)); // não venceu
    await admin`update tenants set read_only_since = null, purge_at = null where id = ${T}`; // reativou
    await mod.purgeTenantData(T, deps(), NOW);
    expect(await counts(T)).toEqual(before);
    expect(removed).toEqual([]);
    expect(revoked).toEqual([]);
    await admin`update tenants set read_only_since = '2027-01-07', purge_at = ${PURGE_AT}, closed_at = ${NOW} where id = ${T}`; // já encerrado
    await mod.purgeTenantData(T, deps(), new Date(NOW.getTime() + DAY));
    expect(await counts(T)).toEqual(before);
  });

  it("tabela nova com tenant_id também é apagada (a lista não é escrita à mão)", async () => {
    await admin`create table zz_purge_probe (id serial primary key, tenant_id uuid not null references tenants(id) on delete cascade)`;
    try {
      await admin`insert into zz_purge_probe (tenant_id) values (${T}), (${U})`;
      await mod.purgeTenantData(T, deps(), NOW);
      expect((await admin`select count(*)::int as n from zz_purge_probe where tenant_id = ${T}`)[0].n).toBe(0);
      expect((await admin`select count(*)::int as n from zz_purge_probe where tenant_id = ${U}`)[0].n).toBe(1);
    } finally {
      await admin.unsafe("drop table zz_purge_probe");
    }
  });
});
