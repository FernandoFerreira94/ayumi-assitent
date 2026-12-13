// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = { tenantId: "", userId: "u", role: "owner" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("quem atende na ficha (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let ana: string, bia: string, client: string;
  let actions: typeof import("@/features/clients/actions");
  const row = async (table: "tenants" | "professionals" | "services" | "clients", values: Record<string, unknown>) =>
    (await admin`insert into ${admin(table)} ${admin(values)} returning id`)[0]!.id as string;

  beforeAll(async () => {
    actions = await import("@/features/clients/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    me.tenantId = await row("tenants", { name: "Salão Ficha" });
    const tenant_id = me.tenantId;
    const svc = await row("services", { tenant_id, name: "Unha", duration_min: 60, price_cents: 5000 });
    ana = await row("professionals", { tenant_id, display_name: "Ana Paula", position: 0 });
    bia = await row("professionals", { tenant_id, display_name: "Bia", position: 1 });
    client = await row("clients", { tenant_id, name: "X", created_by_professional_id: bia });
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tenant_id}, ${client}, ${svc}, ${ana}, '2026-09-01T13:00:00Z', '2026-09-01T14:00:00Z', 5000, 'done')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${me.tenantId}`;
    await admin.end();
  });

  const serves = async () => {
    const card = await actions.loadClientCard(client);
    if (!card.ok) throw new Error(card.code);
    return card.data.serves;
  };

  it("dona vê quem atende, na ordem da regra", async () => {
    Object.assign(me, { role: "owner", professionalId: null });
    expect((await serves())!.map((s) => [s.name, s.done, s.onlyCreated])).toEqual([
      ["Ana", 1, false],
      ["Bia", 0, true],
    ]);
  });

  it("profissional não vê o bloco", async () => {
    Object.assign(me, { role: "professional", professionalId: bia });
    expect(await serves()).toBeNull();
  });
});
