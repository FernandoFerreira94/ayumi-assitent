// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Pendências por papel: a profissional vê (e o "Concluir todos" manda) só os atendimentos dela;
 * a dona, o salão todo, como antes. Vale para a tela, o cartão do Painel e o número do menu.
 */
d("Pendências da profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string;
  let mod: typeof import("@/features/appointments/pendencias");
  let dash: typeof import("@/features/dashboard/data");
  let status: typeof import("@/features/shell/status");
  let db: typeof import("@/db/client");
  const now = new Date();
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    mod = await import("@/features/appointments/pendencias");
    dash = await import("@/features/dashboard/data");
    status = await import("@/features/shell/status");
    db = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Pend " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    const tail = String(Date.now()).slice(-8);
    const [{ id: cAna }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Ana',${"+55119" + tail}) returning id`;
    const [{ id: cBia }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente da Bia',${"+55118" + tail}) returning id`;
    const appt = (cli: string, prof: string, day: string, h: string, st: string) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${T},${cli},${svc},${prof},${`${day}T${h}:00-03:00`},${`${day}T${h.slice(0, 2)}:59:00-03:00`},8000,${st})`;
    // passados e abertos (a fechar) e futuros a confirmar, um de cada para cada profissional
    await appt(cAna, ana, day(-2), "09:00", "confirmed");
    await appt(cBia, bia, day(-2), "10:00", "confirmed");
    await appt(cAna, ana, day(5), "09:00", "pending_confirmation");
    await appt(cBia, bia, day(5), "10:00", "pending_confirmation");
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const names = (rows: { clientName: string }[]) => rows.map((r) => r.clientName).sort();

  it("profissional: só as pendências dela (as que o Concluir todos manda)", async () => {
    const p = await db.withTenant(T, (tx) => mod.listPendencias(tx, now, [], bia));
    expect(names(p.toClose)).toEqual(["Cliente da Bia"]);
    expect(names(p.toConfirm)).toEqual(["Cliente da Bia"]);
    expect(mod.countPendencias(p)).toBe(2);
  });

  it("dona: todas as pendências do salão, como antes", async () => {
    const p = await db.withTenant(T, (tx) => mod.listPendencias(tx, now, []));
    expect(names(p.toClose)).toEqual(["Cliente da Ana", "Cliente da Bia"]);
    expect(mod.countPendencias(p)).toBe(4);
  });

  it("cartão do Painel: a profissional conta só as dela; a dona, todas", async () => {
    const own = await dash.loadDashboard(T, day(0), bia);
    expect(own.pend.total).toBe(2);
    const all = await dash.loadDashboard(T, day(0));
    expect(all.pend.total).toBe(4);
  });

  it("número do menu: a profissional conta só as dela; a dona, todas", async () => {
    const own = await status.shellStatus(T, bia, bia);
    expect(own.pendencias.toClose.every((r) => r.clientName === "Cliente da Bia")).toBe(true);
    const all = await status.shellStatus(T, null);
    expect(all.pendencias.toClose.length).toBeGreaterThanOrEqual(own.pendencias.toClose.length);
    expect(names(all.pendencias.toClose)).toContain("Cliente da Ana");
  });
});
