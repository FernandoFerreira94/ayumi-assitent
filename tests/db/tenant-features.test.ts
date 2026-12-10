// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "", tenantId: "", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Recursos do salão (tenant_features), plano que vira Empresa sozinho e quem criou a cliente. */
d("recursos, plano e quem criou a cliente (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, anaA: string, biaA: string;
  const sfx = Date.now();
  let db: typeof import("@/db/client");
  let features: typeof import("@/features/salon/features");
  let team: typeof import("@/features/team/core");
  let createClient: typeof import("@/features/clients/actions").createClient;

  const planOf = async (id: string) => (await admin`select plan from tenants where id = ${id}`)[0]!.plan as string;
  const form = (name: string, phone: string) => {
    const fd = new FormData();
    fd.set("name", name);
    fd.set("phone", phone);
    return fd;
  };
  const createdBy = async (id: string) =>
    (await admin`select created_by_professional_id from clients where id = ${id}`)[0]!.created_by_professional_id as
      | string
      | null;

  beforeAll(async () => {
    db = await import("@/db/client");
    features = await import("@/features/salon/features");
    team = await import("@/features/team/core");
    ({ createClient } = await import("@/features/clients/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: A }] = await admin`insert into tenants (name) values (${"Salão Recursos A " + sfx}) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values (${"Salão Recursos B " + sfx}) returning id`;
    [{ id: anaA }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A},'Ana',0) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  it("sem linha: os padrões (tudo desligado)", async () => {
    const f = await db.withTenant(A, (tx) => features.getFeatures(tx));
    expect(f).toEqual(features.DEFAULT_FEATURES);
    expect(f.commissionEnabled).toBe(false);
    expect(f.professionalSeesAllClients).toBe(false);
  });

  it("setFeatures parcial preserva o outro campo", async () => {
    await db.withTenant(A, (tx) => features.setFeatures(tx, { commissionEnabled: true }));
    await db.withTenant(A, (tx) => features.setFeatures(tx, { professionalSeesAllClients: true }));
    expect(await db.withTenant(A, (tx) => features.getFeatures(tx))).toMatchObject({
      commissionEnabled: true,
      professionalSeesAllClients: true,
    });
    await db.withTenant(A, (tx) => features.setFeatures(tx, { commissionEnabled: false }));
    expect(await db.withTenant(A, (tx) => features.getFeatures(tx))).toMatchObject({
      commissionEnabled: false,
      professionalSeesAllClients: true,
    });
  });

  it("o salão B não lê nem escreve os recursos do A", async () => {
    expect(await db.withTenant(B, (tx) => features.getFeatures(tx))).toEqual(features.DEFAULT_FEATURES);
    await db.withTenant(B, (tx) => features.setFeatures(tx, { commissionEnabled: true }));
    expect(await db.withTenant(A, (tx) => features.getFeatures(tx))).toMatchObject({ commissionEnabled: false });
    const rows = await admin`select tenant_id from tenant_features where tenant_id in (${A}, ${B}) order by tenant_id`;
    expect(rows).toHaveLength(2);
  });

  it("getFeatures filtra pelo salão ativo mesmo sem RLS (dono do banco, script ou worker)", async () => {
    const { sql } = await import("drizzle-orm");
    // Sem `set role app_user`: o dono do banco passa por cima do RLS; só o filtro explícito separa os salões
    const [{ id: C }] = await admin`insert into tenants (name) values (${"Salão Recursos C " + sfx}) returning id`;
    try {
      await db.withTenant(A, (tx) => features.setFeatures(tx, { professionalSeesAllClients: true }));
      const f = await db.getDb().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.tenant_id', ${C}, true)`);
        return features.getFeatures(tx);
      });
      expect(f).toEqual(features.DEFAULT_FEATURES);
    } finally {
      await admin`delete from tenants where id = ${C}`;
    }
  });

  it("criar a 2ª profissional ativa vira Empresa; desativar não volta para Individual", async () => {
    expect(await planOf(A)).toBe("individual");
    const r = await db.withTenant(A, (tx) => team.createProfessional(tx, A, { name: "Bia" }));
    if (!r.ok) throw new Error(r.code);
    biaA = r.data.id;
    expect(await planOf(A)).toBe("empresa");
    const off = await db.withTenant(A, (tx) => team.deactivateProfessional(tx, biaA, { kind: "none" }, new Date()));
    expect(off.ok).toBe(true);
    expect(await planOf(A)).toBe("empresa");
  });

  it("reativar a 2ª profissional ativa vira Empresa", async () => {
    const [{ id: x }] = await admin`insert into professionals (tenant_id, display_name, position, active) values (${B},'Xis',0,true) returning id`;
    const [{ id: y }] = await admin`insert into professionals (tenant_id, display_name, position, active) values (${B},'Ypsilon',1,false) returning id`;
    expect(x).toBeTruthy();
    expect(await planOf(B)).toBe("individual");
    const r = await db.withTenant(B, (tx) => team.activateProfessional(tx, B, y));
    expect(r.ok).toBe(true);
    expect(await planOf(B)).toBe("empresa");
  });

  it("salão com uma profissional só continua Individual ao cadastrar e reativar a mesma", async () => {
    const [{ id: C }] = await admin`insert into tenants (name) values (${"Salão Solo " + sfx}) returning id`;
    const [{ id: so }] = await admin`insert into professionals (tenant_id, display_name, position) values (${C},'Solo',0) returning id`;
    await db.withTenant(C, (tx) => team.activateProfessional(tx, C, so));
    expect(await planOf(C)).toBe("individual");
    await admin`delete from tenants where id = ${C}`;
  });

  it("cliente criada pela profissional grava quem criou; pela dona ou gerente, null", async () => {
    const tail = String(sfx).slice(-7);
    me = { userId: "u-ana", tenantId: A, role: "professional", professionalId: anaA };
    const r1 = await createClient(null, form("Da Ana", `(11) 9${tail.slice(0, 4)}-${tail.slice(4)}1`));
    if (!r1.ok) throw new Error(r1.code);
    expect(await createdBy(r1.data.id)).toBe(anaA);

    me = { userId: "u-dona", tenantId: A, role: "owner", professionalId: anaA };
    const r2 = await createClient(null, form("Da Dona", `(11) 9${tail.slice(0, 4)}-${tail.slice(4)}2`));
    if (!r2.ok) throw new Error(r2.code);
    expect(await createdBy(r2.data.id)).toBeNull();

    me = { userId: "u-ger", tenantId: A, role: "admin", professionalId: null };
    const r3 = await createClient(null, form("Da Gerente", `(11) 9${tail.slice(0, 4)}-${tail.slice(4)}3`));
    if (!r3.ok) throw new Error(r3.code);
    expect(await createdBy(r3.data.id)).toBeNull();
  });
});
