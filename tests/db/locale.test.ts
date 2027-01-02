// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const state = vi.hoisted(() => ({ userId: "", cookies: [] as { name: string; value: string; opts: Record<string, unknown> }[] }));
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: { id: state.userId } }) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-proto": "https" }),
  cookies: async () => ({
    set: (name: string, value: string, opts: Record<string, unknown>) => state.cookies.push({ name, value, opts }),
  }),
}));

d("idioma da pessoa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  const owner = `loc-o-${Date.now()}`;
  const pro = `loc-p-${Date.now()}`;
  let saveLocale: typeof import("@/i18n/actions").saveLocale;
  const saved = async (id: string) => (await admin`select locale from memberships where user_id = ${id}`)[0]!.locale;

  beforeAll(async () => {
    ({ saveLocale } = await import("@/i18n/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Idioma " + owner}) returning id`;
    for (const [id, role] of [[owner, "owner"], [pro, "professional"]] as const) {
      await admin`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        values (${id}, 'Lia', ${id + "@x.com"}, true, now(), now())`;
      await admin`insert into memberships (user_id, tenant_id, role) values (${id}, ${T}, ${role})`;
    }
  });
  afterAll(async () => {
    await admin`delete from "user" where id in (${owner}, ${pro})`;
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });
  beforeEach(() => {
    state.userId = pro;
    state.cookies = [];
    vi.stubEnv("IDIOMAS", "on");
  });

  it("grava só na pessoa logada e põe o cookie de um ano", async () => {
    expect(await saveLocale("es")).toEqual({ ok: true, data: undefined });
    expect(await saved(pro)).toBe("es");
    expect(await saved(owner)).toBeNull();
    expect(state.cookies).toEqual([
      { name: "bubbly_lang", value: "es", opts: { path: "/", maxAge: 31536000, sameSite: "lax", secure: true } },
    ]);
  });
  it("recusa idioma que não existe", async () => {
    expect(await saveLocale("xx")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(state.cookies).toEqual([]);
  });
  it("recusa quem não tem a chave", async () => {
    vi.stubEnv("IDIOMAS", "admin");
    vi.stubEnv("ADMIN_USER_IDS", owner);
    expect(await saveLocale("en")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await saved(pro)).toBe("es");
  });
});
