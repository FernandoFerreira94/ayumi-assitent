// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, expect, describe, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("limite de leituras da conversa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, O: string;
  let limite: typeof import("@/features/conversa/limite");
  const now = new Date("2031-03-10T15:00:00-03:00");
  const por = (t: string, n: number, quando: string, versao: string) =>
    admin`insert into ai_runs (tenant_id, output, model, prompt_version, created_at) select ${t}, 'papo', 'haiku', ${versao}, ${quando}::timestamptz from generate_series(1, ${n})`;

  beforeAll(async () => {
    limite = await import("@/features/conversa/limite");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Conversa limite') returning id`;
    [{ id: O }] = await admin`insert into tenants (name) values ('Conversa limite B') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${O})`;
    await admin.end();
  });

  it("200 hoje para; ontem, outra conta e outro uso de IA não contam", async () => {
    const V = "conversa-v1";
    await por(T, 300, "2031-03-09T20:00:00-03:00", V);
    await por(O, 300, "2031-03-10T10:00:00-03:00", V);
    await por(T, 300, "2031-03-10T10:00:00-03:00", "agenda-x");
    await por(T, 199, "2031-03-10T10:00:00-03:00", V);
    expect(await limite.podeLer(T, now)).toBe(true);
    await por(T, 1, "2031-03-10T10:00:00-03:00", V);
    expect(await limite.podeLer(T, now)).toBe(false);
  });

  it("registra o gasto sem o texto", async () => {
    await limite.registrar(O, "papo", { tokensIn: 900, tokensOut: 40, cacheRead: 0, costMicros: 1100, ms: 700, model: "claude-haiku-5-5" });
    const [r] = await admin`select * from ai_runs where tenant_id = ${O} and cost_micros = 1100`;
    expect(r).toMatchObject({ output: "papo", input_tokens: 900, prompt_version: "conversa-v1" });
  });
});
