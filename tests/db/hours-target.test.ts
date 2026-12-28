// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ tenantId: "", role: "owner", professionalId: null as string | null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/writable", () => ({
  writableOrReadOnly: async () => ({ ok: true, tenantId: h.tenantId, userId: "u1", userName: "Ana", role: h.role, professionalId: h.professionalId }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("expediente: de quem é o horário gravado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, first: string, second: string;
  let actions: typeof import("@/features/hours/actions");

  const week = (opens: string, who?: string) => {
    const fd = new FormData();
    fd.set("open-1", "on");
    fd.set("opens-1", opens);
    fd.set("closes-1", "18:00");
    if (who) fd.set("professional-id", who);
    return fd;
  };
  const opensOf = async (p: string) => (await admin`select opens from working_hours where professional_id = ${p}`).map((r) => String(r.opens).slice(0, 5));

  beforeAll(async () => {
    actions = await import("@/features/hours/actions");
    admin = postgres(url!, { max: 2 });
  });
  afterAll(async () => admin.end());

  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance) values ('Studio', 'inst-a') returning id`;
    [{ id: first }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A}, 'Ana', 0) returning id`;
    [{ id: second }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A}, 'Bia', 1) returning id`;
    Object.assign(h, { tenantId: A, role: "owner", professionalId: null });
  });

  it("responsável ligado à 2ª pessoa grava o próprio; a 1ª não muda", async () => {
    h.professionalId = second;
    expect(await actions.saveWorkingHours(null, week("10:00"))).toMatchObject({ ok: true });
    expect(await opensOf(second)).toEqual(["10:00"]);
    expect(await opensOf(first)).toEqual([]);
  });

  it("gerente sem agenda grava o da primeira, como antes", async () => {
    h.role = "admin";
    expect(await actions.saveWorkingHours(null, week("11:00"))).toMatchObject({ ok: true });
    expect(await opensOf(first)).toEqual(["11:00"]);
  });

  it("profissional grava o próprio e não o de outra pessoa", async () => {
    Object.assign(h, { role: "professional", professionalId: second });
    expect(await actions.saveWorkingHours(null, week("12:00"))).toMatchObject({ ok: true });
    expect(await opensOf(second)).toEqual(["12:00"]);
    expect(await actions.saveWorkingHours(null, week("13:00", first))).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});
