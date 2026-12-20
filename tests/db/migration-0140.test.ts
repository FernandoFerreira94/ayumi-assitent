// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0140_team_payments.sql";

d("migration 0140: pagamentos da equipe (Postgres real)", () => {
  const nome = "assist_mig0140_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let t1: string;
  let ana: string;
  let bia: string;
  let carla: string;
  let cliente: string;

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
    const pro = async (name: string, pos: number, bond: string, payoutTo: string) => {
      const [r] = await db`insert into professionals (tenant_id, display_name, position, bond, payout_to)
        values (${t1}, ${name}, ${pos}, ${bond}, ${payoutTo}) returning id`;
      return r.id as string;
    };
    ana = await pro("Ana", 0, "rent", "salon");
    bia = await pro("Bia", 1, "employee", "professional");
    carla = await pro("Carla", 2, "partner", "professional");
    [{ id: cliente }] = await db`insert into clients (tenant_id, name) values (${t1}, 'Cli') returning id`;
    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  }, 900_000); // banco novo com todas as migrations; o disco do Docker local é lento

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  }, 300_000);

  it("backfill: payout_to segue o vínculo", async () => {
    const rows = await db`select display_name, payout_to from professionals order by position`;
    expect(rows.map((r) => r.payout_to)).toEqual(["professional", "salon", "salon"]);
  });

  it("professionals.payroll_period aceita null e os 4 valores, recusa o resto", async () => {
    const [r] = await db`select payroll_period from professionals where id = ${ana}`;
    expect(r.payroll_period).toBeNull();
    for (const p of ["weekly", "biweekly", "semimonthly", "monthly"])
      await db`update professionals set payroll_period = ${p} where id = ${ana}`;
    await expect(db`update professionals set payroll_period = 'daily' where id = ${ana}`).rejects.toThrow();
  });

  it("client_ledger.payee é 'salon' por padrão e recusa outro valor", async () => {
    // o extrato é imutável (trigger da 0049): a regra se testa na inserção
    const novo = (payee: string) =>
      db`insert into client_ledger (tenant_id, client_id, kind, amount_cents, payee)
        values (${t1}, ${cliente}, 'payment', 100, ${payee}) returning payee`;
    const [r] = await db`insert into client_ledger (tenant_id, client_id, kind, amount_cents)
      values (${t1}, ${cliente}, 'payment', 100) returning payee`;
    expect(r.payee).toBe("salon");
    expect((await novo("professional"))[0].payee).toBe("professional");
    await expect(novo("x")).rejects.toThrow();
  });

  it("fechamento é único por profissional e início; antigos (sem profissional) continuam únicos por início", async () => {
    const fecha = (pro: string | null) =>
      db`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
        values (${t1}, ${pro}, '2026-11-01', '2026-11-30', 'u1')`;
    await fecha(ana);
    await fecha(bia);
    await expect(fecha(ana)).rejects.toThrow();
    await fecha(null);
    await expect(fecha(null)).rejects.toThrow();
    expect(carla).toBeTruthy();
  });
});
