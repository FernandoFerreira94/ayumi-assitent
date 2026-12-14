import { describe, expect, it } from "vitest";
import {
  toOverviewRow,
  toPaymentRow,
  toTrialRow,
  type BillingPaymentJoinRow,
  type BillingSubJoinRow,
} from "@/features/admin/billing-rows";

const now = new Date("2026-12-10T12:00:00Z");
const sub: BillingSubJoinRow = {
  tenantId: "t1",
  salonName: "Studio A",
  ownerName: "Ana",
  ownerEmail: "ana@x.test",
  planId: "individual",
  interval: "year",
  paymentMethod: "card",
  status: "active",
  amountCents: 39900,
  mpPreapprovalId: "pre_1",
  currentPeriodEnd: new Date("2027-12-01T00:00:00Z"),
  nextPaymentAt: new Date("2027-12-01T00:00:00Z"),
  canceledAt: null,
  createdAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
  lastPaidAt: new Date("2026-12-01T00:00:00Z"),
};

describe("toOverviewRow", () => {
  it("anual de R$ 399 vira mrr de 3325 e usa os valores fixos da spec", () => {
    const r = toOverviewRow(sub, now);
    expect(r).toMatchObject({
      mrrCents: 3325, amountCents: 39900, founder: false, trialEndsAt: null, seats: 1, activeProfessionals: 1,
      cancelReason: null, planName: "Individual", planKind: "individual", providerSubscriptionId: "pre_1",
      pastDueSince: null, daysPastDue: null,
    });
  });
  it("cancelReason vem da coluna, com o texto do motivo; valor desconhecido passa como veio", () => {
    expect(toOverviewRow({ ...sub, cancelReason: "caro" }, now).cancelReason).toBe("Está caro para mim agora");
    expect(toOverviewRow({ ...sub, cancelReason: "xyz" }, now).cancelReason).toBe("xyz");
    expect(toOverviewRow({ ...sub, cancelReason: null }, now).cancelReason).toBeNull();
  });
  it("past_due há 3 dias calcula daysPastDue = 3", () => {
    const updatedAt = new Date("2026-12-07T11:00:00Z");
    const r = toOverviewRow({ ...sub, interval: "month", amountCents: 3990, status: "past_due", updatedAt }, now);
    expect(r.pastDueSince).toEqual(updatedAt);
    expect(r.daysPastDue).toBe(3);
    expect(r.mrrCents).toBe(3990);
  });
  it("cancelada preenche canceledAt e não conta no mrr", () => {
    const canceledAt = new Date("2026-12-05T00:00:00Z");
    const r = toOverviewRow({ ...sub, status: "canceled", canceledAt }, now);
    expect(r.canceledAt).toEqual(canceledAt);
    expect(r.mrrCents).toBe(0);
  });
});

describe("toPaymentRow", () => {
  const pay: BillingPaymentJoinRow = {
    id: "p1", tenantId: "t1", salonName: "Studio A", planId: "individual", status: "rejected",
    amountCents: 3990, statusDetail: "cc_rejected", paidAt: null, mpPaymentId: "123",
    createdAt: new Date("2026-12-02T00:00:00Z"), paymentMethod: "card",
  };
  it("mapeia com campos fixos nulos", () => {
    expect(toPaymentRow(pay)).toMatchObject({
      paymentId: "p1", method: "card", failureCode: "cc_rejected", providerPaymentId: "123",
      feeCents: null, netCents: null, periodStart: null, periodEnd: null, dueAt: null,
    });
  });
  it("aprovado não tem failureCode", () => {
    expect(toPaymentRow({ ...pay, status: "approved", statusDetail: "accredited" }).failureCode).toBeNull();
  });
});

describe("toTrialRow", () => {
  it("conta em teste: trialing, sem valor nem MRR, com o fim do teste", () => {
    const trialEndsAt = new Date("2027-01-15T02:59:59.999Z");
    const createdAt = new Date("2026-12-01T00:00:00Z");
    const r = toTrialRow({ tenantId: "t2", salonName: "Studio B", ownerName: "Bia", ownerEmail: "bia@x.test", trialEndsAt, createdAt });
    expect(r).toMatchObject({
      tenantId: "t2", status: "trialing", planName: "Teste grátis", amountCents: 0, mrrCents: 0,
      trialEndsAt, createdAt, paymentMethod: null, providerSubscriptionId: null, canceledAt: null, founder: false,
    });
  });
});
