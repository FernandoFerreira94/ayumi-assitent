// @vitest-environment node
import postgres from "postgres";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

  it("apagar a cliente leva as fichas", async () => {
    await admin`delete from clients where id = ${ctx[A].c}`;
    expect(await admin`select 1 from client_fichas where tenant_id = ${A}`).toHaveLength(0);
  });
});
