// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

let me = { userId: "", tenantId: "", role: "owner" as const, professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Primeiro acesso com endereço opcional: tudo ou nada, validado antes de gravar. */
d("saveOnboardingSalon: endereço (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  let save: typeof import("@/features/salon/actions").saveOnboardingSalon;
  const NAME = "Onboarding Endereço";

  const form = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("firstName", "Carla");
    f.set("lastName", "Mendes");
    f.set("name", "Studio Carla");
    f.append("segments", "nail_designer");
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };
  const full = {
    cep: "12245-000",
    street: "Rua das Flores",
    number: "430",
    complement: "",
    district: "Centro",
    city: "São José dos Campos",
    state: "SP",
  };

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    ({ saveOnboardingSalon: save } = await import("@/features/salon/actions"));
  });
  afterAll(async () => {
    await admin`delete from tenants where name in (${NAME}, 'Studio Carla')`;
    await admin.end();
  });
  beforeEach(async () => {
    await admin`delete from tenants where name in (${NAME}, 'Studio Carla')`;
    [{ id: T }] = await admin`insert into tenants (name) values (${NAME}) returning id`;
    me = { userId: "u", tenantId: T, role: "owner", professionalId: null };
  });

  it("endereço parcial: erro no campo e nem o nome é alterado", async () => {
    const r = await save(form({ cep: "12245-000" }));
    expect(r).toMatchObject({ ok: false, code: "VALIDATION", field: "street" });
    const [t] = await admin`select name, address from tenants where id = ${T}`;
    expect(t.name).toBe(NAME);
    expect(t.address).toBeNull();
  });

  it("endereço vazio mantém o já salvo", async () => {
    await admin`update tenants set address = 'Rua Antiga, 1', address_street = 'Rua Antiga' where id = ${T}`;
    expect(await save(form())).toMatchObject({ ok: true });
    const [t] = await admin`select name, address, address_street from tenants where id = ${T}`;
    expect(t.name).toBe("Studio Carla");
    expect(t.address).toBe("Rua Antiga, 1");
    expect(t.address_street).toBe("Rua Antiga");
  });

  it("endereço completo grava os campos e a linha pronta", async () => {
    const { formatAddress } = await import("@/features/salon/address");
    expect(await save(form(full))).toMatchObject({ ok: true });
    const [t] = await admin`select address, address_cep, address_number, address_complement from tenants where id = ${T}`;
    expect(t.address).toBe(formatAddress({ ...full, cep: "12245000" }));
    expect(t.address_cep).toBe("12245000");
    expect(t.address_number).toBe("430");
    expect(t.address_complement).toBeNull();
  });
});
