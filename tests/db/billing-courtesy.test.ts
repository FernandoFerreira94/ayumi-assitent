// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { BillingGateway, MpPreapproval } from "@/features/billing/gateway";

const gw = {
  createPreapproval: vi.fn(),
  getPreapproval: vi.fn(),
  getAuthorizedPayment: vi.fn(),
  cancelPreapproval: vi.fn(),
  updatePreapprovalAmount: vi.fn(),
  pausePreapproval: vi.fn(),
  resumePreapproval: vi.fn(),
  createPackCheckout: vi.fn(),
  getPayment: vi.fn(),
  findPayments: vi.fn(),
} satisfies BillingGateway;

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const NEXT = "2027-01-07T12:00:00Z";
const now = new Date("2026-12-20T12:00:00Z");

d("cortesia por período (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let C: typeof import("@/features/billing/courtesy");
  let apply: typeof import("@/features/billing/apply");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let T: string;
  let S: string;

  const grants = () => admin`select * from billing_courtesy_grants where tenant_id = ${T} order by created_at`;
  const sub = async () => (await admin`select * from billing_subscriptions where id = ${S}`)[0];
  const mp = (status: MpPreapproval["status"], next = new Date(NEXT)): MpPreapproval => ({
    id: "pre-live",
    status,
    externalReference: S,
    amountCents: 3990,
    currency: "BRL",
    interval: "month",
    nextPaymentAt: next,
  });

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    C = await import("@/features/billing/courtesy");
    apply = await import("@/features/billing/apply");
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

  it("14 dias com próxima cobrança em 07/01: nova data 21/01, uma linha na tabela e a cobrança pausada", async () => {
    const r = await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    expect(r.nextPaymentAt).toEqual(new Date("2027-01-21T12:00:00Z"));
    expect(r.endsAt).toEqual(r.nextPaymentAt);
    const g = await grants();
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ source: "cancel_offer", days: 14, subscription_id: S });
    expect(gw.pausePreapproval).toHaveBeenCalledWith("pre-live");
    expect(await sub()).toMatchObject({
      next_payment_at: new Date("2027-01-21T12:00:00Z"),
      current_period_end: new Date("2027-01-21T12:00:00Z"),
    });
  });

  it("segunda cancel_offer na mesma assinatura: OFFER_USED; admin pode conceder de novo", async () => {
    await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    await expect(C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now)).rejects.toMatchObject({
      code: "OFFER_USED",
    });
    expect(await grants()).toHaveLength(1);
    expect(gw.pausePreapproval).toHaveBeenCalledTimes(1);
    await C.grantCourtesy(db, gw, { tenantId: T, days: 30, source: "admin", reason: "Parceira" }, now);
    expect(await grants()).toHaveLength(2);
  });

  it("MP falha ao pausar: nada é gravado e a data não muda", async () => {
    gw.pausePreapproval.mockRejectedValueOnce(new Error("boom"));
    await expect(C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    expect(await grants()).toHaveLength(0);
    expect((await sub()).next_payment_at).toEqual(new Date(NEXT));
  });

  it("admin sem assinatura: registra a cortesia a partir de agora, sem chamar o MP", async () => {
    await admin`delete from billing_subscriptions where id = ${S}`;
    const r = await C.grantCourtesy(db, gw, { tenantId: T, days: 90, source: "admin", reason: "Lançamento" }, now);
    expect(r.endsAt).toEqual(new Date("2027-03-20T12:00:00Z"));
    expect((await grants())[0]).toMatchObject({ subscription_id: null, reason: "Lançamento", days: 90 });
    expect(gw.pausePreapproval).not.toHaveBeenCalled();
  });

  it("activeCourtesy enxerga só a que ainda não acabou", async () => {
    await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    expect(await C.activeCourtesy(db, T, now)).toEqual({ endsAt: new Date("2027-01-21T12:00:00Z") });
    expect(await C.activeCourtesy(db, T, new Date("2027-01-21T12:00:01Z"))).toBeNull();
  });

  it("paused vindo do MP durante a cortesia não vira past_due e não desfaz a data empurrada", async () => {
    await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    const r = await apply.applyPreapproval(db, mp("paused"), now);
    expect(r.applied).toBe("unchanged");
    expect(await sub()).toMatchObject({ status: "active", next_payment_at: new Date("2027-01-21T12:00:00Z") });
  });

  it("paused sem cortesia continua virando past_due", async () => {
    expect((await apply.applyPreapproval(db, mp("paused"), now)).applied).toBe("past_due");
  });

  it("depois da cortesia o MP volta a mandar a data e o fim do período acompanha a próxima cobrança", async () => {
    await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    const later = new Date("2027-01-22T00:00:00Z");
    await apply.applyPreapproval(db, mp("authorized", new Date("2027-02-21T12:00:00Z")), later);
    expect(await sub()).toMatchObject({
      status: "active",
      next_payment_at: new Date("2027-02-21T12:00:00Z"),
      current_period_end: new Date("2027-02-21T12:00:00Z"),
    });
  });

  describe("com link anual pendente", () => {
    const yearly = async () =>
      (
        await admin`insert into billing_subscriptions
          (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
          values (${T}, 'individual', 'year', 'pending', 39900, 'pre-y', ${S}) returning id`
      )[0].id as string;
    const grant = () => C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
    const yearStatus = async (id: string) => (await admin`select status from billing_subscriptions where id = ${id}`)[0].status;

    it("cancela o link no MP antes de pausar e vence a linha", async () => {
      const y = await yearly();
      gw.getPreapproval.mockResolvedValue({ ...mp("pending"), id: "pre-y" });
      await grant();
      expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("pre-y");
      expect(gw.cancelPreapproval.mock.invocationCallOrder[0]).toBeLessThan(gw.pausePreapproval.mock.invocationCallOrder[0]);
      expect(await yearStatus(y)).toBe("expired");
    });

    it("o MP não cancela: UNAVAILABLE, nada pausado nem gravado", async () => {
      const y = await yearly();
      gw.getPreapproval.mockResolvedValue({ ...mp("pending"), id: "pre-y" });
      gw.cancelPreapproval.mockRejectedValueOnce(new Error("boom"));
      await expect(grant()).rejects.toMatchObject({ code: "UNAVAILABLE" });
      expect(gw.pausePreapproval).not.toHaveBeenCalled();
      expect(await grants()).toHaveLength(0);
      expect(await yearStatus(y)).toBe("pending");
    });

    it("link já autorizado no MP: UNAVAILABLE, sem cancelar nem pausar", async () => {
      await yearly();
      gw.getPreapproval.mockResolvedValue({ ...mp("authorized"), id: "pre-y" });
      await expect(grant()).rejects.toMatchObject({ code: "UNAVAILABLE" });
      expect(gw.cancelPreapproval).not.toHaveBeenCalled();
      expect(gw.pausePreapproval).not.toHaveBeenCalled();
    });
  });

  describe("resumeEndedCourtesies", () => {
    it("retoma só as vencidas e é idempotente", async () => {
      await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
      gw.getPreapproval.mockResolvedValue(mp("paused"));

      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-20T00:00:00Z"))).toBe(0);
      expect(gw.resumePreapproval).not.toHaveBeenCalled();

      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-21T12:00:01Z"))).toBe(1);
      expect(gw.resumePreapproval).toHaveBeenCalledWith("pre-live");

      // Depois de retomada o MP diz authorized: nada a fazer na rodada seguinte
      gw.getPreapproval.mockResolvedValue(mp("authorized"));
      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-21T12:15:00Z"))).toBe(0);
      expect(gw.resumePreapproval).toHaveBeenCalledTimes(1);
    });

    it("não retoma se há outra cortesia em curso, se é velha demais ou se a assinatura foi cancelada", async () => {
      await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
      gw.getPreapproval.mockResolvedValue(mp("paused"));
      await C.grantCourtesy(db, gw, { tenantId: T, days: 90, source: "admin" }, new Date("2027-01-21T00:00:00Z"));
      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-22T00:00:00Z"))).toBe(0);
      expect(await C.resumeEndedCourtesies(gw, new Date("2028-01-01T00:00:00Z"))).toBe(0);
      await admin`update billing_subscriptions set cancel_at_period_end = true where id = ${S}`;
      expect(await C.resumeEndedCourtesies(gw, new Date("2027-04-25T00:00:00Z"))).toBe(0);
      expect(gw.resumePreapproval).not.toHaveBeenCalled();
    });

    it("falha numa retomada não derruba a rodada e a próxima tenta de novo", async () => {
      await C.grantCourtesy(db, gw, { tenantId: T, days: 14, source: "cancel_offer" }, now);
      gw.getPreapproval.mockResolvedValue(mp("paused"));
      gw.resumePreapproval.mockRejectedValueOnce(new Error("boom"));
      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-22T00:00:00Z"))).toBe(0);
      expect(await C.resumeEndedCourtesies(gw, new Date("2027-01-22T00:15:00Z"))).toBe(1);
    });
  });
});
