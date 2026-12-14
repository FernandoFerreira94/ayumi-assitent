// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = { userId: "u1", tenantId: "", role: "owner", professionalId: null as string | null };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => me);
  return { requireTenant: t, requireWritableTenant: t };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("quem pode criar pacote e promoção (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, corte: string, ana: string, bia: string, cli: string, doSalao: string;
  let wallet: typeof import("@/features/wallet/actions");

  beforeAll(async () => {
    wallet = await import("@/features/wallet/actions");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Quem Cria') returning id`;
    me.tenantId = T;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name) values (${T},'Ana') returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, bond, salon_pct) values (${T},'Bia','partner',40) returning id`;
    [{ id: corte }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,5000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Maria','+5511955500001') returning id`;
    [{ id: doSalao }] = await admin`insert into package_templates
      (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents)
      values (${T}, 'sessions', 'Do salão', ${corte}, ${[corte]}, 4, 16000) returning id`;
  });
  afterAll(async () => admin.end());

  const as = (role: "owner" | "professional", professionalId: string | null) =>
    Object.assign(me, { role, professionalId });
  const create = (name: string, professionalIds?: string[]) =>
    wallet.createPackageTemplateAction({
      kind: "sessions",
      name,
      serviceIds: [corte],
      sessionsPaid: "",
      sessionsTotal: "4",
      price: "160,00",
      professionalIds,
    });
  const saved = async (name: string) =>
    (await admin`select professional_ids, created_by_professional_id from package_templates
      where tenant_id = ${T} and name = ${name}`)[0];

  it("funcionária sem a chave recebe FORBIDDEN", async () => {
    as("professional", ana);
    expect(await create("Da Ana")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await saved("Da Ana")).toBeUndefined();
  });

  it("parceira cria: o escopo é sempre ela, mesmo mandando outra", async () => {
    as("professional", bia);
    expect(await create("Da Bia", [ana])).toMatchObject({ ok: true });
    expect(await saved("Da Bia")).toEqual({ professional_ids: [bia], created_by_professional_id: bia });
  });

  it("parceira não edita, pausa nem exclui a oferta do salão, mas vende", async () => {
    as("professional", bia);
    const forbidden = { ok: false, code: "FORBIDDEN" };
    expect(await wallet.updatePackageTemplateAction({ id: doSalao, name: "X" })).toMatchObject(forbidden);
    expect(await wallet.promotionControlAction({ target: "package", id: doSalao, action: "pause" })).toMatchObject(
      forbidden,
    );
    expect(await wallet.deleteOfferAction({ target: "package", id: doSalao, confirm: "excluir" })).toMatchObject(
      forbidden,
    );
    // Vender: cliente do recorte dela (aqui, uma que ela atendeu ou cadastrou)
    await admin`update clients set created_by_professional_id = ${bia} where id = ${cli}`;
    expect(await wallet.sellPackageAction({ clientId: cli, templateId: doSalao, method: "pix" })).toMatchObject({
      ok: true,
    });
  });

  it("na lista de venda, parceira recebe as dela e as do salão com preço; as de outra não", async () => {
    as("owner", null);
    expect(await create("Só da Ana", [ana])).toMatchObject({ ok: true });
    as("professional", bia);
    const r = await wallet.loadPackageTemplates();
    if (!r.ok) throw new Error(r.code);
    const byName = new Map(r.data.templates.map((t) => [t.name, t]));
    expect([...byName.keys()].sort()).toEqual(["Da Bia", "Do salão"]);
    expect(byName.get("Do salão")!.pricedCents).toBe(16000);
    expect(byName.get("Da Bia")!.pricedCents).toBe(16000);
  });

  it("dona cria para a Bia e a Ana e isso é gravado; profissional de fora é recusada", async () => {
    as("owner", null);
    expect(await create("Dupla", [bia, ana])).toMatchObject({ ok: true });
    expect((await saved("Dupla"))!.professional_ids).toEqual([ana, bia].sort());
    expect((await saved("Dupla"))!.created_by_professional_id).toBeNull();
    expect(await create("Fora", ["11111111-1111-4111-8111-111111111111"])).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "professionalIds",
    });
  });
});
