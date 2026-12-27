// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = { userId: "", tenantId: "", role: "owner" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** O bloco da mensagem no agendar: SAIR e crédito saem do banco, e a conta bate com o que o servidor grava. */
d("conferência do agendar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, pix_key) values (${"Salão Agendar " + Date.now()}, 'pix@salao.com') returning id`;
    me.tenantId = T;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana',${"+55119" + String(Date.now()).slice(-8)}) returning id`;
    // Pagamento sem atendimento = crédito do cliente
    await admin`insert into client_ledger (tenant_id, client_id, kind, amount_cents) values (${T}, ${cli}, 'payment', 1000)`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("crédito e SAIR chegam à tela", async () => {
    const { loadClientPackages } = await import("@/features/wallet/actions");
    expect(await loadClientPackages(cli)).toMatchObject({ ok: true, data: { creditCents: 1000, optedOut: false } });
    await admin`update clients set opted_out_at = now() where id = ${cli}`;
    expect(await loadClientPackages(cli)).toMatchObject({ ok: true, data: { optedOut: true } });
    await admin`update clients set opted_out_at = null where id = ${cli}`;
  });

  it("profissional não lê crédito nem SAIR de cliente fora do recorte dela", async () => {
    const { loadClientPackages } = await import("@/features/wallet/actions");
    const [{ id: pro }] = await admin`insert into professionals (tenant_id, display_name) values (${T}, 'Bia') returning id`;
    Object.assign(me, { role: "professional", professionalId: pro });
    expect(await loadClientPackages(cli)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    Object.assign(me, { role: "owner", professionalId: null });
  });

  it("o pedido que o servidor manda é o que bookingMoney calcula", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertAppointment } = await import("@/features/appointments/core");
    const { bookingMoney } = await import("@/features/appointments/booking-notice");
    const { bookingPreview } = await import("@/features/messaging/booking-send");
    const r = await withTenant(T, (tx) =>
      insertAppointment(tx, T, {
        clientId: cli,
        serviceIds: [svc],
        date: "2030-06-12",
        time: "11:00",
        depositRequestCents: 2400,
      }),
    );
    if (!r.ok) throw new Error(r.code);
    expect(r.data.credit).toBe(1000);
    const money = bookingMoney({ request: 2400, paidNow: 0, totalCents: 8000, owedCents: 8000, creditCents: 1000 });
    expect(money.deposit).toEqual({ cents: 1400, full: false });
    expect(await bookingPreview(T, r.data.id)).toMatch(/R\$\s14,00/);
  });
});
