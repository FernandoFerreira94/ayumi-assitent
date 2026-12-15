// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "dona", tenantId: "", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("código Pix do fechamento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, bia: string, cash: string, elis: string;
  let biaLine: string, cashLine: string, paidLine: string, rentLine: string;
  let actions: typeof import("@/features/payroll/actions");

  const owner = () => (me = { userId: "dona", tenantId: T, role: "owner", professionalId: null });
  const as = (professionalId: string) => (me = { userId: "p", tenantId: T, role: "professional", professionalId });
  const line = async (pro: string, start: string, total: number, direction: string, status = "due") => {
    const [{ id: c }] = await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
      values (${T}, ${pro}, ${start}, ${start}, 'seed') returning id`;
    const [{ id }] = await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents,
      share_cents, rent_cents, adjust_cents, total_cents, direction, detail, status)
      values (${T}, ${c}, ${pro}, 'partner', 1, 0, 0, 0, 0, ${total}, ${direction}, '{"services":[],"days":[]}', ${status}) returning id`;
    return id as string;
  };

  beforeAll(async () => {
    actions = await import("@/features/payroll/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, pix_key, address_city) values ('Salão Pix', 'salao@pix.com', 'Santos') returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values ('Outro Pix') returning id`;
    const pro = async (name: string, method: string, details: string | null) => {
      const [{ id }] = await admin`insert into professionals (tenant_id, display_name, payout_method, payout_details)
        values (${T}, ${name}, ${method}, ${details}) returning id`;
      return id as string;
    };
    bia = await pro("Bia", "pix", "bia@pix.com");
    cash = await pro("Caio", "cash", null);
    elis = await pro("Elis", "pix", "elis@pix.com");
    biaLine = await line(bia, "2026-11-01", 163000, "pay");
    paidLine = await line(bia, "2026-10-01", 1000, "pay", "paid");
    cashLine = await line(cash, "2026-11-01", 1000, "pay");
    rentLine = await line(elis, "2026-11-01", 15000, "receive");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("a dona recebe o copia e cola com a chave de 'Como recebe' e o total da linha", async () => {
    owner();
    const r = await actions.payPixCode(biaLine);
    expect(r).toMatchObject({ ok: true, data: { cents: 163000 } });
    if (!r.ok) return;
    expect(r.data.code.startsWith("000201")).toBe(true);
    expect(r.data.code).toContain("54071630.00");
    expect(r.data.code).toContain("bia@pix.com");
    expect(r.data.keyMasked).not.toBe("bia@pix.com");
  });

  it("gerente, profissional e outro salão: NOT_FOUND, sem vazar se existe", async () => {
    me = { userId: "g", tenantId: T, role: "admin", professionalId: null };
    expect(await actions.payPixCode(biaLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    as(elis);
    expect(await actions.payPixCode(biaLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.rentPixCode(biaLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    as(bia);
    expect(await actions.rentPixCode(rentLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    me = { userId: "dona", tenantId: X, role: "owner", professionalId: null };
    expect(await actions.payPixCode(biaLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("linha paga ou a receber: NOT_FOUND; sem Pix em 'Como recebe': VALIDATION", async () => {
    owner();
    expect(await actions.payPixCode(paidLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.payPixCode(rentLine)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.payPixCode(cashLine)).toMatchObject({ ok: false, code: "VALIDATION", field: "payout" });
  });

  it("quem aluga recebe o Pix do salão com o valor do aluguel; sem chave do salão: VALIDATION", async () => {
    as(elis);
    const r = await actions.rentPixCode(rentLine);
    expect(r).toMatchObject({ ok: true, data: { cents: 15000 } });
    if (r.ok) expect(r.data.code).toContain("salao@pix.com");
    await admin`update tenants set pix_key = null where id = ${T}`;
    expect(await actions.rentPixCode(rentLine)).toMatchObject({ ok: false, code: "VALIDATION", field: "salonPix" });
  });
});
