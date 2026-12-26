// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const API = "https://partner.gupshup.io/partner/app/app-1";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

d("modelos na Gupshup (Postgres real, fetch falso)", () => {
  let admin: ReturnType<typeof postgres>;
  let gt: typeof import("@/features/messaging/gupshup-templates");
  let total: number;
  let T: string;
  let calls: { method: string; url: string; auth: string; form: Record<string, string> }[];

  const fake = (respond: (form: Record<string, string>, url: string) => Response) =>
    vi.fn(async (u: string, init?: RequestInit) => {
      const form = Object.fromEntries(new URLSearchParams(String(init?.body ?? "")));
      const auth = (init?.headers as Record<string, string>).Authorization;
      calls.push({ method: init?.method ?? "GET", url: String(u), auth, form });
      return respond(form, String(u));
    }) as unknown as typeof fetch;
  const created = () => json({ status: "success", template: { status: "PENDING", category: "UTILITY" } });
  const app = { appId: "app-1", token: "sk_app" };
  const rows = () =>
    admin`select key, status, category, rejected_reason from whatsapp_meta_templates where tenant_id = ${T} order by key`;
  const keys = async () => (await rows()).map((r) => r.key as string);

  beforeAll(async () => {
    assertTestDatabase();
    gt = await import("@/features/messaging/gupshup-templates");
    total = Object.keys((await import("@/features/messaging/templates")).TEMPLATES).length;
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    calls = [];
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_provider) values ('Salão Gupshup', 'gupshup') returning id`;
    await admin`insert into whatsapp_gupshup_accounts (tenant_id, app_id, phone_number_id, webhook_secret)
      values (${T}, 'app-1', '111111', 'enc')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("cria o catálogo inteiro na conta do app, com o token puro, e não repete os já gravados", async () => {
    const f = fake(created);
    await gt.submitGupshupTemplates(T, app, f);

    expect(calls).toHaveLength(total);
    expect(calls.every((c) => c.method === "POST" && c.url === `${API}/templates` && c.auth === "sk_app")).toBe(true);
    expect(calls.map((c) => c.form.elementName)).toContain("bubbly_codigo");
    expect(await rows()).toHaveLength(total);

    await gt.submitGupshupTemplates(T, app, f);
    expect(calls).toHaveLength(total);
  });

  it.each([
    ["429", json({ status: "error" }, 429)],
    ["código 4001", json({ status: "error", code: 4001 }, 400)],
  ])("limite (%s) no terceiro modelo: dois gravados, sem exceção, e a próxima chamada cria só os que faltam", async (_, limit) => {
    let n = 0;
    await gt.submitGupshupTemplates(T, app, fake(() => (++n === 3 ? limit.clone() : created())));
    expect(calls).toHaveLength(3);
    const first = await keys();
    expect(first).toHaveLength(2);

    calls = [];
    await gt.submitGupshupTemplates(T, app, fake(created));
    expect(calls).toHaveLength(total - 2);
    for (const key of first) expect(calls.map((c) => c.form.elementName)).not.toContain(`bubbly_${key}`);
    expect(await rows()).toHaveLength(total);
  });

  it("falha de um modelo não para os outros; apagado na Gupshup é enviado de novo", async () => {
    await admin`insert into whatsapp_meta_templates (tenant_id, key, status, category, rejected_reason) values
      (${T}, 'pacote', 'DELETED', 'UTILITY', 'x'), (${T}, 'cancelamento', 'REJECTED', 'UTILITY', 'INVALID_FORMAT')`;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await gt.submitGupshupTemplates(
      T,
      app,
      fake((form) => (form.elementName === "bubbly_lembrete" ? json({ status: "error" }, 500) : created())),
    );

    expect(calls.map((c) => c.form.elementName)).toContain("bubbly_pacote");
    expect(calls.map((c) => c.form.elementName)).not.toContain("bubbly_cancelamento");
    const saved = await rows();
    expect(saved).toHaveLength(total - 1);
    expect(saved.find((r) => r.key === "pacote")).toMatchObject({ status: "PENDING", rejected_reason: null });
    expect(JSON.stringify(log.mock.calls)).not.toContain("sk_app");
    log.mockRestore();
  });

  it("lê as páginas até vir uma incompleta, ignora o que não é nosso e não apaga o motivo da recusa", async () => {
    await admin`insert into whatsapp_meta_templates (tenant_id, key, status, category, rejected_reason)
      values (${T}, 'cobranca', 'PENDING', 'UTILITY', 'INVALID_FORMAT')`;
    const t = (elementName: string, status: string, languageCode = "pt_BR") => ({
      elementName,
      status,
      category: "UTILITY",
      languageCode,
    });
    const page1 = [
      t("bubbly_lembrete", "APPROVED"),
      t("bubbly_pacote", "APPROVED", "en_US"),
      ...Array.from({ length: 98 }, (_, i) => t(`outro_${i}`, "APPROVED")),
    ];

    await gt.syncGupshupTemplates(
      T,
      app,
      fake((_f, u) => json({ status: "success", templates: u.includes("pageNo=1&") ? page1 : [t("bubbly_cobranca", "REJECTED")] })),
    );

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET ${API}/template/list?pageNo=1&pageSize=100`,
      `GET ${API}/template/list?pageNo=2&pageSize=100`,
    ]);
    expect(await rows()).toEqual([
      { key: "cobranca", status: "REJECTED", category: "UTILITY", rejected_reason: "INVALID_FORMAT" },
      { key: "lembrete", status: "APPROVED", category: "UTILITY", rejected_reason: null },
    ]);
    const [a] = await admin`select templates_synced_at from whatsapp_gupshup_accounts where tenant_id = ${T}`;
    expect(a.templates_synced_at).not.toBeNull();
  });

  const listed = (status: string, category?: string) => ({
    elementName: "bubbly_cobranca",
    languageCode: "pt_BR",
    status,
    category,
  });
  const sync = (templates: unknown[]) => gt.syncGupshupTemplates(T, app, fake(() => json({ status: "success", templates })));

  it("item sem categoria não apaga a categoria gravada", async () => {
    await admin`insert into whatsapp_meta_templates (tenant_id, key, status, category)
      values (${T}, 'cobranca', 'PENDING', 'UTILITY')`;
    await sync([listed("APPROVED")]);
    expect(await rows()).toEqual([{ key: "cobranca", status: "APPROVED", category: "UTILITY", rejected_reason: null }]);
  });

  it.each([
    ["antes", ["DELETED", "APPROVED"]],
    ["depois", ["APPROVED", "DELETED"]],
  ])("um apagado de mesmo nome listado %s não vence o ativo", async (_, statuses) => {
    await sync(statuses.map((s) => listed(s, "UTILITY")));
    expect(await rows()).toEqual([{ key: "cobranca", status: "APPROVED", category: "UTILITY", rejected_reason: null }]);
  });

  it("só apagado na lista: grava apagado", async () => {
    await sync([listed("DELETED", "UTILITY")]);
    expect(await rows()).toMatchObject([{ key: "cobranca", status: "DELETED" }]);
  });

  it("lista que nunca acaba para num teto de páginas", async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ elementName: `outro_${i}`, status: "APPROVED", languageCode: "pt_BR" }));
    await gt.syncGupshupTemplates(T, app, fake(() => json({ status: "success", templates: full })));
    expect(calls).toHaveLength(60);
  });

  it("falha na leitura lança e não marca a conferência", async () => {
    await expect(gt.syncGupshupTemplates(T, app, fake(() => json({ status: "error" }, 500)))).rejects.toThrow("500");
    const [a] = await admin`select templates_synced_at from whatsapp_gupshup_accounts where tenant_id = ${T}`;
    expect(a.templates_synced_at).toBeNull();
  });
});
