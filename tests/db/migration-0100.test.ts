// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0100_payroll.sql";
const TABELAS = ["payroll_closings", "payroll_lines", "payroll_adjustments", "payroll_receipts"];

d("migration 0100: fechamento e pagamento da equipe (Postgres real)", () => {
  const nome = "assist_mig0100_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let t1: string;
  let t2: string;
  let prof1: string;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));
    [{ id: t1 }] = await db`insert into tenants (name) values ('Um') returning id`;
    [{ id: t2 }] = await db`insert into tenants (name) values ('Dois') returning id`;
    [{ id: prof1 }] = await db`insert into professionals (tenant_id, display_name, position) values (${t1}, 'Ana', 0) returning id`;
    await db`insert into tenant_features (tenant_id) values (${t1})`;
    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("tenant_features ganha período (padrão mensal) e âncora", async () => {
    const [r] = await db`select payroll_period, payroll_anchor from tenant_features where tenant_id = ${t1}`;
    expect(r).toEqual({ payroll_period: "monthly", payroll_anchor: null });
    await expect(db`update tenant_features set payroll_period = 'anual'`).rejects.toThrow();
    await db`update tenant_features set payroll_period = 'weekly', payroll_anchor = '2026-12-07'`;
  });

  it("professionals ganha forma de pagamento com checks", async () => {
    await expect(db`update professionals set payout_method = 'cheque'`).rejects.toThrow();
    await expect(db`update professionals set payout_details = ${"x".repeat(201)}`).rejects.toThrow();
    await db`update professionals set payout_method = 'pix', payout_details = 'chave@x.com'`;
  });

  it("fechamento: unique (tenant, início) e status válido", async () => {
    await db`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${t1}, '2026-11-01', '2026-11-30', 'u1')`;
    await expect(
      db`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${t1}, '2026-11-01', '2026-11-30', 'u1')`,
    ).rejects.toThrow();
    await expect(db`update payroll_closings set status = 'x'`).rejects.toThrow();
  });

  it("linhas, ajustes e recibos respeitam checks e cascata", async () => {
    const [{ id: cl }] = await db`select id from payroll_closings where tenant_id = ${t1}`;
    const linha = (dir: string) => db`insert into payroll_lines
      (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${t1}, ${cl}, ${prof1}, 'partner', 1, 100, 50, 0, 0, 50, ${dir}, '[]'::jsonb) returning id`;
    await expect(linha("outro")).rejects.toThrow();
    const [{ id: ln }] = await linha("pay");
    await expect(linha("pay")).rejects.toThrow(); // unique(closing_id, professional_id)
    await expect(db`update payroll_lines set note = ${"x".repeat(201)}`).rejects.toThrow();

    await expect(
      db`insert into payroll_adjustments (tenant_id, professional_id, amount_cents, reason, source, created_by) values (${t1}, ${prof1}, 0, 'zero', 'manual', 'u1')`,
    ).rejects.toThrow();
    await expect(
      db`insert into payroll_adjustments (tenant_id, professional_id, amount_cents, reason, source, created_by) values (${t1}, ${prof1}, 10, '', 'manual', 'u1')`,
    ).rejects.toThrow();
    const corr = () => db`insert into payroll_adjustments (tenant_id, professional_id, closing_id, amount_cents, reason, source, origin_closing_id, created_by)
      values (${t1}, ${prof1}, ${cl}, 10, 'corrige', 'correction', ${cl}, 'u1')`;
    await corr();
    await expect(corr()).rejects.toThrow(); // índice parcial de correção
    await db`insert into payroll_adjustments (tenant_id, professional_id, amount_cents, reason, source, created_by) values (${t1}, ${prof1}, 10, 'a', 'manual', 'u1')`;
    await db`insert into payroll_adjustments (tenant_id, professional_id, amount_cents, reason, source, created_by) values (${t1}, ${prof1}, 10, 'b', 'manual', 'u1')`;

    await expect(
      db`insert into payroll_receipts (tenant_id, line_id, mime, bytes, size) values (${t1}, ${ln}, 'image/gif', ${Buffer.from("a")}, 1)`,
    ).rejects.toThrow();
    await expect(
      db`insert into payroll_receipts (tenant_id, line_id, mime, bytes, size) values (${t1}, ${ln}, 'image/png', ${Buffer.from("a")}, 2097153)`,
    ).rejects.toThrow();
    await db`insert into payroll_receipts (tenant_id, line_id, mime, bytes, size) values (${t1}, ${ln}, 'image/png', ${Buffer.from("a")}, 1)`;
    await db`delete from payroll_lines where id = ${ln}`;
    const [{ n }] = await db`select count(*)::int n from payroll_receipts`;
    expect(n).toBe(0);
  });

  it("RLS: salão de outro tenant não vê nenhuma linha das tabelas novas", async () => {
    const [{ id: cl }] = await db`select id from payroll_closings where tenant_id = ${t1}`;
    const [{ id: ln }] = await db`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${t1}, ${cl}, ${prof1}, 'partner', 1, 100, 50, 0, 0, 50, 'pay', '[]'::jsonb) returning id`;
    // recibo precisa existir, senão "outro = 0" vale só por tabela vazia
    await db`insert into payroll_receipts (tenant_id, line_id, mime, bytes, size) values (${t1}, ${ln}, 'image/png', ${Buffer.from("a")}, 1)`;
    for (const tab of TABELAS) {
      const contar = (tenant: string) =>
        db.begin(async (tx) => {
          await tx.unsafe("set local role app_user");
          await tx`select set_config('app.tenant_id', ${tenant}, true)`;
          return tx.unsafe(`select count(*)::int n from ${tab}`);
        });
      const dono = await contar(t1);
      const outro = await contar(t2);
      expect(outro[0].n, tab).toBe(0);
      expect(dono[0].n, tab).toBeGreaterThan(0);
    }
    const f = await db`select relname from pg_class where relname = any(${TABELAS}) and relforcerowsecurity`;
    expect(f).toHaveLength(4);
  });
});
