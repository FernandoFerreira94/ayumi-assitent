import { describe, expect, it } from "vitest";
import { exitPlan, exitTasks, withdrawalStart, type ExitSub } from "@/features/billing/exit-rules";

// 28/12 15h em Brasília
const NOW = new Date("2026-12-28T18:00:00Z");
const END = new Date("2027-01-21T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const paid = (at: Date) => ({ status: "approved" as const, at });
const sub = (o: Partial<ExitSub> = {}): ExitSub => ({
  id: "s1",
  status: "active",
  mpPreapprovalId: "mp-1",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: END,
  payments: [paid(daysAgo(20))],
  ...o,
});

describe("excluir conta: regras do plano", () => {
  it("o prazo começa à meia-noite de Brasília de 7 dias atrás", () => {
    expect(withdrawalStart(NOW).toISOString()).toBe("2026-12-21T03:00:00.000Z");
  });

  it("sem assinatura nem pacote não há o que avisar nem fazer", () => {
    expect(exitPlan([], [], NOW)).toBeNull();
    expect(exitTasks([], [], NOW)).toEqual([]);
  });

  it("ativa paga há 20 dias: perde os dias, sem reembolso, e só volta o que for cobrado depois", () => {
    expect(exitPlan([sub()], [], NOW)).toEqual({ renews: true, paidUntil: END.toISOString(), refund: false });
    expect(exitTasks([sub()], [], NOW)).toEqual([{ mpPreapprovalId: "mp-1", refundSince: NOW }]);
  });

  it("paga no 7º dia de calendário devolve; no 8º não", () => {
    const seventh = sub({ payments: [paid(new Date("2026-12-21T03:00:00Z"))] });
    expect(exitPlan([seventh], [], NOW)?.refund).toBe(true);
    expect(exitTasks([seventh], [], NOW)).toEqual([{ mpPreapprovalId: "mp-1", refundSince: withdrawalStart(NOW) }]);
    const eighth = sub({ payments: [paid(new Date("2026-12-21T02:59:00Z"))] });
    expect(exitPlan([eighth], [], NOW)?.refund).toBe(false);
  });

  it("renovação recente de assinatura antiga não abre outro prazo", () => {
    const s = sub({ payments: [paid(daysAgo(40)), paid(daysAgo(2))] });
    expect(exitPlan([s], [], NOW)?.refund).toBe(false);
    expect(exitTasks([s], [], NOW)).toEqual([{ mpPreapprovalId: "mp-1", refundSince: NOW }]);
  });

  it("no teste, sem pagamento: cancela, não fala em dias pagos e devolve se o MP já tiver cobrado", () => {
    const s = sub({ payments: [] });
    expect(exitPlan([s], [], NOW)).toEqual({ renews: true, paidUntil: null, refund: false });
    expect(exitTasks([s], [], NOW)).toEqual([{ mpPreapprovalId: "mp-1", refundSince: withdrawalStart(NOW) }]);
  });

  it("já cancelada com dias por vir: avisa que perde, sem falar em cobrança", () => {
    const s = sub({ cancelAtPeriodEnd: true });
    expect(exitPlan([s], [], NOW)).toEqual({ renews: false, paidUntil: END.toISOString(), refund: false });
    expect(exitPlan([sub({ status: "canceled", currentPeriodEnd: daysAgo(1) })], [], NOW)).toBeNull();
  });

  it("link pendente é cancelado sem aviso; vencida não gera nada", () => {
    const pending = sub({ status: "pending", payments: [], currentPeriodEnd: null });
    expect(exitPlan([pending], [], NOW)).toBeNull();
    expect(exitTasks([pending], [], NOW)).toHaveLength(1);
    expect(exitTasks([sub({ status: "expired" })], [], NOW)).toEqual([]);
  });

  it("pacote pago há 3 dias volta; há 20 não", () => {
    const pack = (n: number) => ({ mpPaymentId: "p1", status: "approved" as const, paidAt: daysAgo(n) });
    expect(exitPlan([], [pack(3)], NOW)).toEqual({ renews: false, paidUntil: null, refund: true });
    expect(exitTasks([], [pack(3)], NOW)).toEqual([{ mpPaymentId: "p1" }]);
    expect(exitPlan([], [pack(20)], NOW)).toBeNull();
    expect(exitTasks([], [pack(20)], NOW)).toEqual([]);
  });
});
