// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Suporte IA: estrutura e base de ajuda (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;

  beforeAll(() => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    await admin.end();
  });

  it("a base de ajuda tem pelo menos 20 artigos ativos, com palavras-chave", async () => {
    const [row] = await admin`select count(*)::int as n from support_articles where active`;
    expect(row.n).toBeGreaterThanOrEqual(20);
    const [semChave] = await admin`select count(*)::int as n from support_articles where cardinality(keywords) = 0`;
    expect(semChave.n).toBe(0);
  });

  it("tem artigos para dono e para interessado, e nenhum cita o Fernando", async () => {
    const aud = await admin`select distinct audience from support_articles where active`;
    expect(aud.map((r) => r.audience)).toEqual(expect.arrayContaining(["todos", "interessado"]));
    const [fer] = await admin`select count(*)::int as n from support_articles where (title || body) ilike '%fernando%'`;
    expect(fer.n).toBe(0);
  });

  it("saída fora da lista é recusada pela check de support_ai_runs", async () => {
    await expect(admin`insert into support_ai_runs (phone, output) values ('+5511900000000', 'x')`).rejects.toThrow(
      /check/i,
    );
  });

  it("bolha_contacts ganhou tenant_id e verified_email_at", async () => {
    const cols = await admin`
      select column_name from information_schema.columns
      where table_name = 'bolha_contacts' and column_name in ('tenant_id', 'verified_email_at')`;
    expect(cols.map((c) => c.column_name).sort()).toEqual(["tenant_id", "verified_email_at"]);
  });

  it("support_unaccent funciona e a busca em português acha 'horario' em 'horário'", async () => {
    const [r] = await admin`select support_unaccent('Horário') as t`;
    expect(r.t).toBe('Horario');
    const [m] = await admin`
      select to_tsvector('portuguese', support_unaccent('marcar horário')) @@ plainto_tsquery('portuguese', support_unaccent('horario')) as ok`;
    expect(m.ok).toBe(true);
  });
});
