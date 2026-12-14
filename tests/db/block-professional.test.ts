// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = {
  userId: "u",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Empresa: a folha Bloquear escolhe entre o estabelecimento todo e uma profissional. */
d("bloquear por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, p1: string, p2: string, off: string;
  let actions: typeof import("@/features/blocks/actions");
  let day = 0;

  beforeAll(async () => {
    actions = await import("@/features/blocks/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Bloqueio " + Date.now()}) returning id`;
    me.tenantId = T;
    const pro = async (name: string, position: number, active = true) =>
      (await admin`insert into professionals (tenant_id, display_name, position, active) values (${T}, ${name}, ${position}, ${active}) returning id`)[0]!
        .id as string;
    p1 = await pro("Ana", 1);
    p2 = await pro("Bia", 2);
    off = await pro("Saiu", 3, false);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  /** Cada bloqueio num dia próprio, para um não interferir no outro. */
  async function block(professionalId?: string) {
    const fd = new FormData();
    fd.set("date", `2030-07-${String(++day).padStart(2, "0")}`);
    fd.set("start", "12:00");
    fd.set("end", "13:00");
    if (professionalId !== undefined) fd.set("professionalId", professionalId);
    const res = await actions.createBlock(null, fd);
    if (!res.ok) return res;
    const [row] = await admin`select professional_id from blocks where id = ${res.data.id}`;
    return { ...res, owner: row!.professional_id as string | null };
  }

  it("dona: vazio = estabelecimento todo; com escolha, só a dela", async () => {
    expect(await block("")).toMatchObject({ ok: true, owner: null });
    expect(await block(p2)).toMatchObject({ ok: true, owner: p2 });
  });

  it("recusa profissional desativada", async () => {
    expect(await block(off)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("profissional logada bloqueia sempre a própria agenda, ignorando o campo", async () => {
    Object.assign(me, { role: "professional", professionalId: p1 });
    expect(await block(p2)).toMatchObject({ ok: true, owner: p1 });
    expect(await block("")).toMatchObject({ ok: true, owner: p1 });
    Object.assign(me, { role: "owner", professionalId: null });
  });
});
