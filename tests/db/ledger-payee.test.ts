// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaultPayee } from "@/features/wallet/rules";

it("quem recebe por padrão: aluguel pessoalmente é dela; pelo MP ou chave do salão é do salão", () => {
  expect(defaultPayee("rent", "in_person")).toBe("professional");
  expect(defaultPayee("rent", "pro_key")).toBe("professional");
  expect(defaultPayee("rent", "salon_mp")).toBe("salon");
  expect(defaultPayee("rent", "salon_key")).toBe("salon");
  expect(defaultPayee("employee", "in_person")).toBe("salon");
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("quem recebeu fica no extrato (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, rent: string, emp: string;
  let db: typeof import("@/db/client");
  let wallet: typeof import("@/features/wallet/core");
  let core: typeof import("@/features/appointments/core");
  let st: typeof import("@/features/payments/statement");
  let day = 0;

  const appt = async (prof: string) => {
    const at = new Date(Date.UTC(2030, 11, 1 + day++, 15));
    const [{ id }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${prof}, ${at}, ${new Date(at.getTime() + 3600_000)}, 10000, 'confirmed') returning id`;
    return id as string;
  };
  const rows = (a: string) =>
    admin<{ kind: string; amount_cents: number; payee: string }[]>`select kind, amount_cents, payee from client_ledger
      where appointment_id = ${a} order by created_at, amount_cents desc`;
  const pay = (a: string, over: { payee?: "salon" | "professional"; externalId?: string } = {}) =>
    db.withTenant(T, (tx) =>
      wallet.recordPayment(tx, { tenantId: T, clientId: cli, appointmentId: a, amountCents: 3000, method: "pix", ...over }),
    );

  beforeAll(async () => {
    db = await import("@/db/client");
    wallet = await import("@/features/wallet/core");
    core = await import("@/features/appointments/core");
    st = await import("@/features/payments/statement");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Salão Payee') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli','+5511900000077') returning id`;
    [{ id: rent }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Elis',0,'rent',15000,'week') returning id`;
    [{ id: emp }] = await admin`insert into professionals (tenant_id, display_name, position, bond) values (${T},'Ana',1,'employee') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("padrão: quem aluga recebe pessoalmente; funcionária é do salão; Mercado Pago é do salão", async () => {
    const a = await appt(rent);
    await pay(a);
    const b = await appt(emp);
    await pay(b);
    const c = await appt(rent);
    await pay(c, { externalId: "mp:payee-1" });
    expect((await rows(a))[0]!.payee).toBe("professional");
    expect((await rows(b))[0]!.payee).toBe("salon");
    expect((await rows(c))[0]!.payee).toBe("salon");
  });

  it("'profissional' em atendimento de funcionária é recusado", async () => {
    const a = await appt(emp);
    await expect(pay(a, { payee: "professional" })).rejects.toThrow("PAYEE_NOT_ALLOWED");
    expect(await rows(a)).toEqual([]);
  });

  it("estorno copia quem recebeu", async () => {
    const a = await appt(rent);
    await pay(a);
    await db.withTenant(T, (tx) => wallet.reverseAppointmentPayments(tx, a));
    expect((await rows(a)).map((r) => [r.amount_cents, r.payee])).toEqual([
      [3000, "professional"],
      [-3000, "professional"],
    ]);
  });

  it("sinal retido na falta segue o dinheiro que está com ela", async () => {
    await admin`insert into tenant_features (tenant_id) values (${T}) on conflict do nothing`;
    const a = await appt(rent);
    await pay(a);
    const [ap] = await admin`select starts_at from appointments where id = ${a}`;
    await db.withTenant(T, (tx) =>
      wallet.settleStatusChange(tx, { id: a, tenantId: T, clientId: cli, startsAt: ap!.starts_at, priceCents: 10000 }, "confirmed", "no_show"),
    );
    const settled = (await rows(a)).filter((r) => r.kind !== "payment");
    expect(settled.length).toBeGreaterThan(0);
    expect(settled.every((r) => r.payee === "professional")).toBe(true);
  });

  it("marcar pago com 'recebido por' grava a escolha; trocar só quem recebeu regrava", async () => {
    const a = await appt(rent);
    await db.withTenant(T, (tx) => core.setPayment(tx, a, { method: "pix", amountCents: 10000, payee: "salon" }));
    expect((await rows(a)).at(-1)!.payee).toBe("salon");
    await db.withTenant(T, (tx) => core.setPayment(tx, a, { method: "pix", amountCents: 10000, payee: "professional" }));
    const net = (p: string, list: Awaited<ReturnType<typeof rows>>) =>
      list.filter((r) => r.payee === p).reduce((s, r) => s + r.amount_cents, 0);
    const list = await rows(a);
    expect([net("salon", list), net("professional", list)]).toEqual([0, 10000]);
  });

  it("Movimentos do salão não lista o que caiu na conta dela", async () => {
    const mine = await appt(emp);
    await pay(mine);
    const hers = await appt(rent);
    await pay(hers);
    const range: [Date, Date] = [new Date("2020-01-01T00:00:00Z"), new Date("2040-01-01T00:00:00Z")];
    const moves = await db.withTenant(T, (tx) => st.loadStatement(tx, range));
    const ids = moves.filter((m) => m.kind === "paid").map((m) => m.appointmentId);
    expect(ids).toContain(mine);
    expect(ids).not.toContain(hers);
  });
});
