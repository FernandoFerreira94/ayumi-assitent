// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { BillingGateway } from "@/features/billing/gateway";

const gw = {
  createPreapproval: vi.fn(),
  getPreapproval: vi.fn(),
  getAuthorizedPayment: vi.fn(),
  cancelPreapproval: vi.fn(),
  updatePreapprovalAmount: vi.fn(),
  pausePreapproval: vi.fn(),
  resumePreapproval: vi.fn(),
  refundPayment: vi.fn(),
  createPackCheckout: vi.fn(),
  getPayment: vi.fn(),
  findPayments: vi.fn(),
  listAuthorizedPayments: vi.fn(),
} satisfies BillingGateway;

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const NEXT = "2027-01-07T12:00:00Z";
const now = new Date("2026-12-20T12:00:00Z");

d("proposta ao cancelar: 20% em uma mensalidade (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let R: typeof import("@/features/billing/retention");
  let C: typeof import("@/features/billing/courtesy");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let T: string;
  let S: string;

  const grants = () => admin`select * from billing_courtesy_grants where tenant_id = ${T}`;
  const sub = async () => (await admin`select * from billing_subscriptions where id = ${S}`)[0];
  const accept = () => R.acceptRetentionOffer(db, gw, T, now);
  const untouched = async () => {
    expect(await grants()).toHaveLength(0);
    expect(await sub()).toMatchObject({ amount_cents: 3990, pending_change: null, next_payment_at: new Date(NEXT) });
  };

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    R = await import("@/features/billing/retention");
    C = await import("@/features/billing/courtesy");
    db = (await import("@/db/client")).getDb();
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: S }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, current_period_end, next_payment_at)
      values (${T}, 'individual', 'month', 'active', 3990, 'pre-live', ${NEXT}, ${NEXT}) returning id`;
    Object.values(gw).forEach((f) => f.mockReset());
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("baixa só o valor no MP: a data não muda, nada é pausado e a volta ao cheio fica guardada", async () => {
    expect(await accept()).toEqual({ nextPaymentAt: new Date(NEXT) });
    expect(gw.updatePreapprovalAmount).toHaveBeenCalledExactlyOnceWith("pre-live", 3192);
    expect(gw.pausePreapproval).not.toHaveBeenCalled();
    expect(await sub()).toMatchObject({
      amount_cents: 3192,
      next_payment_at: new Date(NEXT),
      current_period_end: new Date(NEXT),
      pending_change: {
        planId: "individual",
        interval: "month",
        autoAgenda: false,
        amountCents: 3990,
        requestedAt: now.toISOString(),
        offer: { fullCents: 3990 },
      },
    });
    expect((await grants())[0]).toMatchObject({ source: "cancel_offer", days: 0, subscription_id: S });
    expect(await C.activeCourtesy(db, T, now)).toBeNull();
  });

  it("o registro de 0 dias não faz retomar pausa nenhuma", async () => {
    await accept();
    gw.getPreapproval.mockResolvedValue({ status: "paused" });
    expect(await C.resumeEndedCourtesies(gw, new Date(now.getTime() + 60_000))).toBe(0);
    expect(gw.resumePreapproval).not.toHaveBeenCalled();
  });

  it("o MP não baixa o valor: UNAVAILABLE, nada gravado e dá para tentar de novo", async () => {
    gw.updatePreapprovalAmount.mockRejectedValueOnce(new Error("boom"));
    await expect(accept()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await untouched();
    await accept();
    expect(await grants()).toHaveLength(1);
  });

  it("uma vez por conta: outra assinatura da mesma conta não ganha de novo", async () => {
    await accept();
    await expect(accept()).rejects.toMatchObject({ code: "OFFER_USED" });
    await admin`update billing_subscriptions set status = 'canceled' where id = ${S}`;
    await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, next_payment_at)
      values (${T}, 'individual', 'month', 'active', 3990, 'pre-2', ${NEXT})`;
    await expect(accept()).rejects.toMatchObject({ code: "OFFER_USED" });
    expect(gw.updatePreapprovalAmount).toHaveBeenCalledOnce();
  });

  it.each([
    ["anual", () => admin`update billing_subscriptions set interval = 'year', amount_cents = 39900 where id = ${S}`],
    [
      "cobrança em menos de um dia",
      () => admin`update billing_subscriptions set next_payment_at = ${new Date(now.getTime() + 3_600_000)} where id = ${S}`,
    ],
    ["cobrança recusada", () => admin`update billing_subscriptions set status = 'past_due' where id = ${S}`],
  ])("%s: NOT_ELIGIBLE sem chamar o MP", async (_, arrange) => {
    await arrange();
    await expect(accept()).rejects.toMatchObject({ code: "NOT_ELIGIBLE" });
    expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
  });
});
