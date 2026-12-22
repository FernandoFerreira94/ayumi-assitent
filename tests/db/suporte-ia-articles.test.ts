// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Usa os artigos da semente 0153. */
d("Suporte IA: busca na base de ajuda (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let searchArticles: typeof import("@/features/suporte-ia/articles").searchArticles;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    ({ searchArticles } = await import("@/features/suporte-ia/articles"));
  });
  afterAll(async () => {
    await admin`update support_articles set active = true where slug = 'whatsapp-conectar'`;
    await admin.end();
  });

  const slugs = async (q: string, a: "dono" | "staff" | "interessado") =>
    (await searchArticles(q, a)).map((r) => r.slug);

  it("'como conecto o whatsapp' traz o artigo de conectar primeiro", async () => {
    expect((await slugs("como conecto o whatsapp", "dono"))[0]).toBe("whatsapp-conectar");
  });
  it("'quanto custa' para interessado traz planos", async () => {
    expect((await slugs("quanto custa?", "interessado"))[0]).toBe("planos-resumo");
  });
  it("número não reconhecido também acha o passo a passo do dono", async () => {
    expect(await slugs("como marcar cliente na agenda", "interessado")).toContain("agenda-marcar-cliente");
    expect(await slugs("como marcar cliente na agenda", "dono")).toContain("agenda-marcar-cliente");
  });
  it("staff vê 'todos' mas não 'dono' nem 'interessado'", async () => {
    const r = await searchArticles("esqueci a senha", "staff");
    expect(r[0]?.slug).toBe("login-senha");
    expect(await slugs("conectar whatsapp", "staff")).not.toContain("whatsapp-conectar");
    expect(await slugs("o que é a bubbly", "staff")).not.toContain("bubbly-o-que-e");
  });
  it("só palavras vazias → []", async () => {
    expect(await searchArticles("como é que eu faço?", "dono")).toEqual([]);
  });
  it("artigo inativo nunca volta", async () => {
    await admin`update support_articles set active = false where slug = 'whatsapp-conectar'`;
    expect(await slugs("conectar whatsapp", "dono")).not.toContain("whatsapp-conectar");
  });
  it("respeita o limite", async () => {
    expect((await searchArticles("agenda horario cliente whatsapp", "dono", 2)).length).toBeLessThanOrEqual(2);
  });
});
