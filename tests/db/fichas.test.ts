// @vitest-environment node
import postgres from "postgres";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = { tenantId: "", userId: "" };
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ tenantId: session.tenantId, userId: session.userId }),
  requireWritableTenant: async () => ({ tenantId: session.tenantId, userId: session.userId }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("ficha técnica da cliente: banco (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let withTenant: typeof import("@/db/client").withTenant;
  let clientFichas: typeof import("@/db/schema").clientFichas;
  let A: string, B: string;

  const seedTenant = async (name: string) => {
    const [{ id: t }] = await admin`insert into tenants (name) values (${name}) returning id`;
    const [{ id: s }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Cílios',60,7000) returning id`;
    const [{ id: c }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${t},'Ana Souza',${"+5511" + Math.floor(Math.random() * 1e8)}) returning id`;
    const [{ id: a }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${t},${c},${s},now() - interval '2 hours',now() - interval '1 hour',7000,'confirmed') returning id`;
    return { t: t as string, c: c as string, a: a as string };
  };
  const ctx: Record<string, { c: string; a: string }> = {};

  const insertFicha = (tenant: string, over: Partial<{ kind: "lash" | "color"; appointmentId: string | null }> = {}) =>
    withTenant(tenant, (tx) =>
      tx.insert(clientFichas).values({
        tenantId: tenant,
        clientId: ctx[tenant].c,
        kind: over.kind ?? "lash",
        data: { technique: "volume_brasileiro" },
        appointmentId: over.appointmentId ?? null,
      }),
    );

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ clientFichas } = await import("@/db/schema"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const a = await seedTenant("Estúdio A");
    const b = await seedTenant("Estúdio B");
    A = a.t;
    B = b.t;
    ctx[A] = a;
    ctx[B] = b;
  });
  afterAll(async () => admin.end());

  it("tenant B não enxerga ficha do A", async () => {
    await insertFicha(A);
    expect(await withTenant(A, (tx) => tx.select().from(clientFichas))).toHaveLength(1);
    expect(await withTenant(B, (tx) => tx.select().from(clientFichas))).toEqual([]);
  });

  it("app não edita nem apaga versão", async () => {
    await expect(
      withTenant(A, (tx) => tx.update(clientFichas).set({ kind: "color" }).where(eq(clientFichas.tenantId, A))),
      // Drizzle embrulha o erro do Postgres: o código fica em cause (42501 = insufficient_privilege)
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(
      withTenant(A, (tx) => tx.delete(clientFichas).where(eq(clientFichas.tenantId, A))),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("kind fora da lista é recusado", async () => {
    await expect(
      admin`insert into client_fichas (tenant_id,client_id,kind,data) values (${A},${ctx[A].c},'nails','{}'::jsonb)`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("data precisa ser objeto", async () => {
    await expect(
      admin`insert into client_fichas (tenant_id,client_id,kind,data) values (${A},${ctx[A].c},'lash','[]'::jsonb)`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("apagar o agendamento mantém a ficha", async () => {
    await insertFicha(A, { kind: "color", appointmentId: ctx[A].a });
    await admin`delete from appointments where id = ${ctx[A].a}`;
    const rows = await admin`select appointment_id from client_fichas where tenant_id = ${A} and kind = 'color'`;
    expect(rows).toHaveLength(1);
    expect(rows[0].appointment_id).toBeNull();
  });

  describe("gravar e ler versões", () => {
    let core: typeof import("@/features/fichas/core");
    const lash = (right: number[] = [8, 9, 10, 11, 12]) => ({
      technique: "volume_brasileiro" as const,
      curl: "D" as const,
      thickness: "0.07" as const,
      right,
      left: null,
    });
    const color = { base: "6", target: "9", products: [{ name: "Tinta 9.1", amount: 40, unit: "g" as const }] };

    // Estúdio novo por teste: os cenários não dependem da ordem nem dos dados dos outros.
    const fresh = async () => {
      const s = await seedTenant(`Estúdio ${Math.random()}`);
      return { tenant: s.t, client: s.c };
    };
    const save = (
      s: { tenant: string; client: string },
      kind: "lash" | "color",
      data: Parameters<typeof core.insertFicha>[1]["data"],
    ) =>
      withTenant(s.tenant, (tx) =>
        core.insertFicha(tx, { tenantId: s.tenant, clientId: s.client, kind, data, appointmentId: null, createdBy: USER }),
      );

    const USER = "user-fichas-core";
    beforeAll(async () => {
      core = await import("@/features/fichas/core");
      // created_by é FK para "user": a versão precisa de quem salvou
      await admin`insert into "user" (id, name, email) values (${USER}, 'Dona', 'fichas-core@t.test') on conflict do nothing`;
    });

    it("duas versões: a última é a mais nova e count = 2", async () => {
      const s = await fresh();
      await save(s, "lash", lash([8, 9, 10, 11, 12]));
      const second = await save(s, "lash", lash([7, 8, 9, 10, 11]));
      expect(second.duplicate).toBe(false);

      const [card] = await withTenant(s.tenant, (tx) => core.fichaCardData(tx, s.client, ["lash"]));
      expect(card.count).toBe(2);
      expect(card.last?.id).toBe(second.id);
      expect(card.last?.data).toMatchObject({ right: [7, 8, 9, 10, 11] });
    });

    it("mesmo dado em menos de 60 s não duplica", async () => {
      const s = await fresh();
      const first = await save(s, "lash", lash());
      const again = await save(s, "lash", lash());
      expect(again).toEqual({ id: first.id, duplicate: true });

      const [card] = await withTenant(s.tenant, (tx) => core.fichaCardData(tx, s.client, ["lash"]));
      expect(card.count).toBe(1);
    });

    it("mesmo dado depois de 60 s vira versão nova", async () => {
      const s = await fresh();
      await save(s, "lash", lash());
      await admin`update client_fichas set created_at = now() - interval '2 minutes' where client_id = ${s.client}`;
      expect((await save(s, "lash", lash())).duplicate).toBe(false);
    });

    it("versão com JSON inválido é pulada", async () => {
      const s = await fresh();
      const valid = await save(s, "lash", lash());
      await admin`insert into client_fichas (tenant_id,client_id,kind,data,created_at)
        values (${s.tenant},${s.client},'lash','{"x":1}'::jsonb, now() + interval '1 second')`;

      const [card] = await withTenant(s.tenant, (tx) => core.fichaCardData(tx, s.client, ["lash"]));
      expect(card.last?.id).toBe(valid.id);
      expect(card.count).toBe(1);
      const history = await withTenant(s.tenant, (tx) => core.listFichaVersions(tx, s.client, "lash"));
      expect(history.map((v) => v.id)).toEqual([valid.id]);
    });

    it("dois tipos no mesmo cartão", async () => {
      const s = await fresh();
      await save(s, "lash", lash());

      const cards = await withTenant(s.tenant, (tx) => core.fichaCardData(tx, s.client, ["lash", "color"]));
      expect(cards.map((c) => c.kind)).toEqual(["lash", "color"]);
      expect(cards[0].last).not.toBeNull();
      expect(cards[1]).toEqual({ kind: "color", last: null, count: 0 });

      await save(s, "color", color);
      const both = await withTenant(s.tenant, (tx) => core.fichaCardData(tx, s.client, ["lash", "color"]));
      expect(both.map((c) => c.count)).toEqual([1, 1]);
    });

    it("histórico vem da mais nova para a mais antiga", async () => {
      const s = await fresh();
      const a = await save(s, "color", color);
      const b = await save(s, "color", { ...color, target: "10" });
      const history = await withTenant(s.tenant, (tx) => core.listFichaVersions(tx, s.client, "color", 1));
      expect(history.map((v) => v.id)).toEqual([b.id]);
      const all = await withTenant(s.tenant, (tx) => core.listFichaVersions(tx, s.client, "color"));
      expect(all.map((v) => v.id)).toEqual([b.id, a.id]);
    });

    it("tenantFichaKinds segue os segmentos", async () => {
      const s = await fresh();
      await admin`update tenants set segments = '{lash_designer}' where id = ${s.tenant}`;
      expect(await withTenant(s.tenant, (tx) => core.tenantFichaKinds(tx))).toEqual(["lash"]);
      await admin`update tenants set segments = '{lash_designer,colorista}' where id = ${s.tenant}`;
      expect(await withTenant(s.tenant, (tx) => core.tenantFichaKinds(tx))).toEqual(["lash", "color"]);
      await admin`update tenants set segments = '{}' where id = ${s.tenant}`;
      expect(await withTenant(s.tenant, (tx) => core.tenantFichaKinds(tx))).toEqual([]);
    });
  });

  describe("ações e cartão da cliente", () => {
    let actions: typeof import("@/features/fichas/actions");
    let clientActions: typeof import("@/features/clients/actions");
    let formatShortDate: typeof import("@/lib/dates").formatShortDate;
    let todayStr: typeof import("@/lib/dates").todayStr;
    const USER = "user-fichas-actions";
    const lash = {
      technique: "volume_brasileiro",
      curl: "D",
      thickness: "0.07",
      right: [8, 9, 10, 11, 12],
      left: null,
    };

    const fresh = async (segments: string) => {
      const s = await seedTenant(`Estúdio ${Math.random()}`);
      await admin`update tenants set segments = ${segments}::text[] where id = ${s.t}`;
      session.tenantId = s.t;
      session.userId = USER;
      return s;
    };
    const rowCount = async (clientId: string) =>
      (await admin`select 1 from client_fichas where client_id = ${clientId}`).length;

    beforeAll(async () => {
      actions = await import("@/features/fichas/actions");
      clientActions = await import("@/features/clients/actions");
      ({ formatShortDate, todayStr } = await import("@/lib/dates"));
      await admin`insert into "user" (id, name, email) values (${USER}, 'Dona', 'fichas-actions@t.test') on conflict do nothing`;
    });

    it("saveFicha recusa tipo sem o segmento", async () => {
      const s = await fresh("{nail_designer}");
      const res = await actions.saveFicha({ clientId: s.c, kind: "lash", data: lash });
      expect(res).toMatchObject({ ok: false, code: "VALIDATION" });
      expect(await rowCount(s.c)).toBe(0);
    });

    it("saveFicha recusa dado inválido", async () => {
      const s = await fresh("{lash_designer}");
      const res = await actions.saveFicha({ clientId: s.c, kind: "lash", data: { technique: "x" } });
      expect(res).toMatchObject({ ok: false, code: "VALIDATION" });
      expect(await rowCount(s.c)).toBe(0);
    });

    it("saveFicha recusa cliente inexistente e id inválido", async () => {
      const s = await fresh("{lash_designer}");
      const missing = await actions.saveFicha({ clientId: "00000000-0000-0000-0000-000000000000", kind: "lash", data: lash });
      expect(missing).toMatchObject({ ok: false, code: "NOT_FOUND" });
      const bad = await actions.saveFicha({ clientId: "nao-e-uuid", kind: "lash", data: lash });
      expect(bad).toMatchObject({ ok: false, code: "VALIDATION" });
      expect(await rowCount(s.c)).toBe(0);
    });

    it("salva, aparece no cartão e no histórico", async () => {
      const s = await fresh("{lash_designer}");
      const saved = await actions.saveFicha({ clientId: s.c, kind: "lash", data: lash });
      expect(saved.ok).toBe(true);

      const card = await clientActions.loadClientCard(s.c);
      if (!card.ok) throw new Error("cartão não carregou");
      expect(card.data.fichas).toHaveLength(1);
      expect(card.data.fichas[0]).toMatchObject({ kind: "lash", count: 1 });
      expect(card.data.fichas[0].last?.day).toBe(formatShortDate(todayStr()));
      expect(card.data.fichas[0].last?.summary).toBe("Volume brasileiro, D 0,07");

      const hint = await actions.loadFichaHint(s.c);
      expect(hint.ok && hint.data).toEqual(card.data.fichas);
      const versions = await actions.loadFichaVersions(s.c, "lash");
      expect(versions.ok && versions.data).toHaveLength(1);
    });

    it("segmento desmarcado esconde mas não apaga", async () => {
      const s = await fresh("{lash_designer}");
      expect((await actions.saveFicha({ clientId: s.c, kind: "lash", data: lash })).ok).toBe(true);
      await admin`update tenants set segments = '{}' where id = ${s.t}`;

      const card = await clientActions.loadClientCard(s.c);
      expect(card.ok && card.data.fichas).toEqual([]);
      expect(await rowCount(s.c)).toBe(1);
    });
  });

  it("apagar a cliente leva as fichas", async () => {
    await admin`delete from clients where id = ${ctx[A].c}`;
    expect(await admin`select 1 from client_fichas where tenant_id = ${A}`).toHaveLength(0);
  });
});
