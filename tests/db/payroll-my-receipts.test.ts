// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "p", tenantId: "", role: "professional" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/* Meus recebimentos (quem aluga): a própria chave Pix, o que ela recebeu no mês e o aluguel em aberto. */
d("Meus recebimentos de quem aluga (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, elis: string, bia: string, svc: string, cli: string;
  let team: typeof import("@/features/team/actions");
  let load: typeof import("@/features/management/load");
  const NOW = new Date("2026-12-20T12:00:00-03:00");
  const range: [Date, Date] = [new Date("2026-12-01T00:00:00-03:00"), new Date("2027-01-01T00:00:00-03:00")];

  const as = (professionalId: string | null, role: typeof me.role = "professional") =>
    (me = { userId: "p", tenantId: T, role, professionalId });
  const keyOf = async (id: string) =>
    (await admin`select payout_method, payout_details from professionals where id = ${id}`)[0]!;
  const appt = async (pro: string, at: string) =>
    (
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${pro}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, 'done') returning id`
    )[0]!.id as string;
  const money = async (apptId: string, at: string, cents: number, payee: string, kind = "payment", reverses: string | null = null) =>
    (
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, payee, occurred_at, reverses_id)
      values (${T}, ${cli}, ${apptId}, ${kind}, ${cents}, 0, ${payee}, ${at}, ${reverses}) returning id`
    )[0]!.id as string;

  beforeAll(async () => {
    team = await import("@/features/team/actions");
    load = await import("@/features/management/load");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, pix_key) values ('Salão Recebimentos', 'salao@pix.com') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(Date.now()).slice(-8)}) returning id`;
    [{ id: elis }] = await admin`insert into professionals (tenant_id, display_name, bond, rent_cents, rent_period)
      values (${T},'Elis','rent',15000,'week') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, bond, payout_method, payout_details)
      values (${T},'Bia','employee','pix','bia@pix.com') returning id`;

    const a = await appt(elis, "2026-12-03T10:00:00-03:00");
    await money(a, "2026-12-03T11:00:00-03:00", 10000, "professional");
    await money(a, "2026-12-03T11:00:00-03:00", 2000, "salon");
    // Desfeito: não conta nem o pagamento nem a anulação
    const undone = await money(a, "2026-12-04T11:00:00-03:00", 5000, "professional");
    await money(a, "2026-12-05T11:00:00-03:00", -5000, "professional", "payment", undone);
    await money(a, "2026-12-06T11:00:00-03:00", 1000, "professional", "refund");
    const old = await appt(elis, "2026-11-10T10:00:00-03:00");
    await money(old, "2026-11-10T11:00:00-03:00", 7000, "professional");

    const [{ id: c }] = await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
      values (${T}, ${elis}, '2026-12-07', '2026-12-13', 'dona') returning id`;
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents,
      rent_cents, adjust_cents, total_cents, direction, detail)
      values (${T}, ${c}, ${elis}, 'rent', 0, 0, 0, 15000, 0, 15000, 'receive', '{"services":[],"days":[]}')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const numbers = (id: string) => load.loadMyNumbers({ tenantId: T, role: "professional", professionalId: id }, range, range, "dezembro", NOW);

  it("recebido no mês = só o que caiu para ela, sem o desfeito e menos o devolvido; aluguel a pagar na lista", async () => {
    const { receipts } = await numbers(elis);
    expect(receipts).toMatchObject({ month: "dez", receivedCents: 9000, pixKey: null, rentCents: 15000, rentPeriod: "week" });
    expect(receipts!.due).toEqual([{ lineId: expect.any(String), cents: 15000, periodLabel: "7 a 13 dez" }]);
  });

  it("quem não aluga não recebe o bloco", async () => {
    expect((await numbers(bia)).receipts).toBeNull();
  });

  it("quem aluga grava a própria chave e o sinal passa a ir para ela", async () => {
    as(elis);
    expect(await team.saveMyPix("  elis@pix.com ")).toMatchObject({ ok: true });
    expect(await keyOf(elis)).toMatchObject({ payout_method: "pix", payout_details: "elis@pix.com" });
    expect((await numbers(elis)).receipts!.pixKey).toBe("elis@pix.com");
  });

  it("chave que o Pix não reconhece: VALIDATION, sem gravar", async () => {
    as(elis);
    expect(await team.saveMyPix("minha chave")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await keyOf(elis)).toMatchObject({ payout_details: "elis@pix.com" });
  });

  it("funcionária, gerente e login sem profissional: FORBIDDEN, sem mudar nada", async () => {
    as(bia);
    expect(await team.saveMyPix("outra@pix.com")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    as(null, "admin");
    expect(await team.saveMyPix("outra@pix.com")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    as(null);
    expect(await team.saveMyPix("outra@pix.com")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await keyOf(bia)).toMatchObject({ payout_details: "bia@pix.com" });
    expect(await keyOf(elis)).toMatchObject({ payout_details: "elis@pix.com" });
  });
});
