// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ tenantId: "", role: "owner" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/writable", () => ({
  writableOrReadOnly: async () => ({ ok: true, tenantId: h.tenantId, userId: "u1", userName: "Ana", role: h.role, professionalId: null }),
}));

const applyReservedGrant = vi.hoisted(() => vi.fn());
vi.mock("@/features/billing/trial-grant", () => ({ applyReservedGrant }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Meu perfil e Estabelecimento salvam sem apagar um ao outro (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string;
  let actions: typeof import("@/features/salon/actions");

  const row = async () =>
    (await admin`select name, owner_name, business_phone, segments, instagram from tenants where id = ${A}`)[0]!;
  const form = (entries: [string, string][]) => {
    const fd = new FormData();
    for (const [k, v] of entries) fd.append(k, v);
    return fd;
  };

  beforeAll(async () => {
    actions = await import("@/features/salon/actions");
    admin = postgres(url!, { max: 2 });
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${A}`;
    await admin.end();
  });
  beforeEach(async () => {
    if (A) await admin`delete from tenants where id = ${A}`;
    [{ id: A }] = await admin`insert into tenants (name, owner_name, business_phone, segments)
      values ('Studio', 'Ana', '+5511987654321', '{colorista}') returning id`;
    Object.assign(h, { tenantId: A, role: "owner" });
  });

  it("savePerson muda só o nome da pessoa", async () => {
    expect(await actions.savePerson(null, form([["ownerName", "Ana Lima"]]))).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ name: "Studio", owner_name: "Ana Lima", business_phone: "+5511987654321", segments: ["colorista"] });
  });

  it("saveEstablishment não toca no nome da pessoa", async () => {
    const fd = form([["name", "Studio Lua"], ["businessPhone", ""], ["segments", "barbeiro"]]);
    expect(await actions.saveEstablishment(null, fd)).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ name: "Studio Lua", owner_name: "Ana", business_phone: null, segments: ["barbeiro"] });
  });

  it("gerente não salva nenhum dos dois", async () => {
    h.role = "admin";
    expect(await actions.savePerson(null, form([["ownerName", "X"]]))).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const fd = form([["name", "Outro"], ["segments", "barbeiro"]]);
    expect(await actions.saveEstablishment(null, fd)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await row()).toMatchObject({ name: "Studio", owner_name: "Ana" });
  });

  it("telefone salvo no Estabelecimento aplica os dias reservados", async () => {
    applyReservedGrant.mockClear();
    const fd = form([["name", "Studio"], ["businessPhone", "(11) 98765-4321"], ["segments", "colorista"]]);
    expect(await actions.saveEstablishment(null, fd)).toMatchObject({ ok: true });
    expect(applyReservedGrant).toHaveBeenCalledWith(A);
  });

  const base: [string, string][] = [["name", "Studio"], ["businessPhone", ""], ["segments", "colorista"]];

  it.each([["@StudioLua", "studiolua"], ["https://instagram.com/studiolua/", "studiolua"], ["", null]])("grava o Instagram %s", async (raw, saved) => {
    expect(await actions.saveEstablishment(null, form([...base, ["instagram", raw!]]))).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ instagram: saved });
  });

  it("Instagram inválido volta como erro do campo", async () => {
    const res = await actions.saveEstablishment(null, form([...base, ["instagram", "studio lua!"]]));
    expect(res).toMatchObject({ ok: false, code: "VALIDATION", field: "instagram" });
  });

  it("formulário sem o campo mantém o Instagram salvo", async () => {
    await admin`update tenants set instagram = 'studiolua' where id = ${A}`;
    expect(await actions.saveEstablishment(null, form(base))).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ instagram: "studiolua" });
  });
});
