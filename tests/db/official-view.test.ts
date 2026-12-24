// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const ON = { WHATSAPP_META_ENABLED: "1" };

d("WhatsApp oficial: quem usa e o que a tela mostra (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let official: typeof import("@/features/whatsapp/official");
  let T: string;

  const sub = (plan: string, status = "active") =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${T}, ${plan}, 'month', ${status}, 3990)`;
  const account = (extra: { quality?: string; reason?: string } = {}) =>
    admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token, display_phone, verified_name, quality, disconnected_at, disconnect_reason)
      values (${T}, 'w', 'p', 'x', '+55 11 93333-4444', 'Studio Lia', ${extra.quality ?? "GREEN"}, ${extra.reason ? new Date() : null}, ${extra.reason ?? null})`;
  const tpl = (key: string, status: string, category = "UTILITY") =>
    admin`insert into whatsapp_meta_templates (tenant_id, key, status, category) values (${T}, ${key}, ${status}, ${category})`;
  const clean = () => admin`truncate tenants cascade`;

  beforeAll(async () => {
    assertTestDatabase();
    official = await import("@/features/whatsapp/official");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    await clean();
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Lia') returning id`;
  });
  afterAll(async () => {
    await clean();
    await admin.end();
  });

  it("chave desligada: não usa, mesmo no plano Empresa", async () => {
    await sub("empresa_2_3");
    expect(await official.usesOfficialWhatsApp(T, {})).toBe(false);
  });
  it("Individual não usa; Empresa vigente usa", async () => {
    await sub("individual", "canceled");
    await sub("individual");
    expect(await official.usesOfficialWhatsApp(T, ON)).toBe(false);
    await clean();
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Lia') returning id`;
    await sub("empresa_4_6", "past_due");
    expect(await official.usesOfficialWhatsApp(T, ON)).toBe(true);
  });
  it("quem já é Meta continua mesmo sem assinatura", async () => {
    await admin`update tenants set whatsapp_provider = 'meta' where id = ${T}`;
    expect(await official.usesOfficialWhatsApp(T, ON)).toBe(true);
  });

  it("gupshup usa o cartão oficial, mesmo com a chave da Meta desligada: nunca o QR code", async () => {
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${T}`;
    expect(await official.usesOfficialWhatsApp(T, {})).toBe(true);
    // Com a Meta configurada, conectar por ela trocaria o provedor e o saldo comprado deixaria de valer
    const meta = { META_APP_ID: "a", META_ES_CONFIG_ID: "c", META_GRAPH_VERSION: "v99.0" };
    expect(await official.loadOfficialView(T, meta)).toMatchObject({ paidByBubbly: true, signup: null });
    await admin`update tenants set whatsapp_provider = 'meta' where id = ${T}`;
    expect((await official.loadOfficialView(T, meta)).signup).not.toBeNull();
  });

  it("sem conta: off", async () => {
    expect(await official.loadOfficialView(T, {})).toMatchObject({ status: "off", paidByBubbly: false });
  });
  it("conta os avisos de utilidade; aniversário fica fora do total", async () => {
    await account();
    for (const k of ["agendamento_confirmado", "remarcacao", "cancelamento", "cobranca", "link_vencido", "pacote"]) await tpl(k, "APPROVED");
    for (const k of ["pagamento_recebido", "preco_alterado"]) await tpl(k, "PENDING");
    await tpl("lembrete", "APPROVED", "MARKETING");
    const v = await official.loadOfficialView(T, {});
    expect(v).toMatchObject({ status: "connected", approved: 6, total: 9, pending: true, quality: "Boa", name: "Studio Lia" });
    expect(v.notices.find((n) => n.key === "lembrete")?.state).toBe("rejected");
    expect(v.notices.some((n) => n.key === "aniversario")).toBe(false);
    await admin`update tenants set birthday_auto_send = true where id = ${T}`;
    const v2 = await official.loadOfficialView(T, {});
    expect(v2.notices.some((n) => n.key === "aniversario")).toBe(true);
    expect(v2.total).toBe(9);
  });
  it.each([["YELLOW", "Atenção"], ["RED", "Ruim"], ["UNKNOWN", null]])("qualidade %s", async (q, label) => {
    await account({ quality: q as string });
    expect((await official.loadOfficialView(T, {})).quality).toBe(label);
  });
  it.each([["PRIMARY_INACTIVITY", "inactive"], ["PARTNER_REMOVED", "removed"]])("queda %s", async (reason, kind) => {
    await account({ reason });
    expect(await official.loadOfficialView(T, {})).toMatchObject({ status: "down", downReason: kind });
  });
});
