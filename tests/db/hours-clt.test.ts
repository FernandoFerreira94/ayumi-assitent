// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sfx = Date.now();
let me = { userId: "", tenantId: "", role: "professional" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const fd = (open: boolean) => {
  const f = new FormData();
  if (open) {
    f.set("open-1", "on");
    f.set("opens-1", "09:00");
    f.set("closes-1", "17:00");
  }
  return f;
};

d("expediente da CLT (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, clt: string, parceira: string;
  const U = { clt: `u-hours-clt-${sfx}`, parceira: `u-hours-par-${sfx}` };
  let actions: typeof import("@/features/hours/actions");
  const hours = async (id: string) =>
    admin`select weekday, opens::text as opens from working_hours where professional_id = ${id} order by weekday`;

  beforeAll(async () => {
    actions = await import("@/features/hours/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Expediente CLT " + sfx}) returning id`;
    [{ id: clt }] =
      await admin`insert into professionals (tenant_id, display_name, bond, position) values (${T},'Clara','employee',1) returning id`;
    [{ id: parceira }] =
      await admin`insert into professionals (tenant_id, display_name, bond, position) values (${T},'Paula','partner',2) returning id`;
    for (const u of Object.values(U)) await admin`insert into "user" (id, name, email) values (${u}, ${u}, ${u + "@x.com"})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${U.clt}, ${T}, 'professional', ${clt})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${U.parceira}, ${T}, 'professional', ${parceira})`;
  }, 120_000);
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id in (${U.clt}, ${U.parceira})`;
    await admin.end();
  });

  it("CLT chama saveWorkingHours direto: FORBIDDEN e nada muda", async () => {
    me = { userId: U.clt, tenantId: T, role: "professional", professionalId: clt };
    const before = await hours(clt);
    expect(await actions.saveWorkingHours(null, fd(true))).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await hours(clt)).toEqual(before);
  });

  it("parceira salva o próprio expediente", async () => {
    me = { userId: U.parceira, tenantId: T, role: "professional", professionalId: parceira };
    expect((await actions.saveWorkingHours(null, fd(true))).ok).toBe(true);
    expect((await hours(parceira)).map((r) => r.weekday)).toEqual([1]);
  });
});
