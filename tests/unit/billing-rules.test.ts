import { describe, expect, it } from "vitest";
import { mapPreapprovalStatus, matchesPlan, type SubStatus, pendingLinkAction, isStrayPreapproval } from "@/features/billing/rules";

describe("mapPreapprovalStatus", () => {
  it("traduz o status lido no Mercado Pago", () => {
    expect(mapPreapprovalStatus("authorized", "pending")).toBe("active");
    expect(mapPreapprovalStatus("authorized", "past_due")).toBe("active");
    expect(mapPreapprovalStatus("paused", "active")).toBe("past_due");
    expect(mapPreapprovalStatus("cancelled", "active")).toBe("canceled");
    // Nunca ativada: vence, não conta como cancelamento (o teste grátis dela ainda termina)
    expect(mapPreapprovalStatus("cancelled", "pending")).toBe("expired");
  });

  it("pending mantém o estado atual", () => {
    const all: SubStatus[] = ["pending", "active", "past_due", "canceled", "expired"];
    for (const s of all) expect(mapPreapprovalStatus("pending", s)).toBe(s);
  });

  it("canceled e expired nunca voltam", () => {
    for (const mp of ["pending", "authorized", "paused", "cancelled"] as const) {
      expect(mapPreapprovalStatus(mp, "canceled")).toBe("canceled");
      expect(mapPreapprovalStatus(mp, "expired")).toBe("expired");
    }
  });
});

describe("matchesPlan", () => {
  const sub = { id: "11111111-1111-4111-8111-111111111111", planId: "individual", interval: "month" as const };
  const ok = { externalReference: sub.id, amountCents: 3990, currency: "BRL", interval: "month" as const };

  it("com Agenda automática espera plano + Agenda (do plans.json) e recusa o valor sem ela", () => {
    const withAgenda = { ...sub, autoAgenda: true };
    expect(matchesPlan(withAgenda, { ...ok, amountCents: 7980 })).toBe(true);
    expect(matchesPlan(withAgenda, ok)).toBe(false);
    expect(matchesPlan(sub, { ...ok, amountCents: 7980 })).toBe(false);
    expect(matchesPlan(withAgenda, { ...ok, amountCents: 7981 })).toBe(false);
  });

  it("aceita referência, valor, moeda e intervalo iguais", () => {
    expect(matchesPlan(sub, ok)).toBe(true);
    expect(
      matchesPlan({ ...sub, interval: "year" }, { ...ok, amountCents: 39900, interval: "year" }),
    ).toBe(true);
  });

  it("recusa valor diferente do plans.json", () => {
    expect(matchesPlan(sub, { ...ok, amountCents: 3991 })).toBe(false);
    expect(matchesPlan(sub, { ...ok, amountCents: 100 })).toBe(false);
  });

  it("recusa moeda diferente de BRL", () => {
    expect(matchesPlan(sub, { ...ok, currency: "USD" })).toBe(false);
  });

  it("recusa intervalo trocado", () => {
    expect(matchesPlan(sub, { ...ok, interval: "year" })).toBe(false);
    expect(matchesPlan({ ...sub, interval: "year" }, { ...ok, amountCents: 39900 })).toBe(false);
  });

  it("recusa referência de outra linha ou ausente", () => {
    expect(matchesPlan(sub, { ...ok, externalReference: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(matchesPlan(sub, { ...ok, externalReference: null })).toBe(false);
  });

  it("recusa plano desconhecido", () => {
    expect(matchesPlan({ ...sub, planId: "gratis" }, ok)).toBe(false);
  });
});

describe("pendingLinkAction: o que fazer com o link pendente que o Mercado Pago já conhece", () => {
  const createdAt = new Date("2026-12-24T12:00:00Z");
  const link = { status: "pending" as const, initPoint: "https://mp.test/c", startAt: null };
  const ask = { sameChoice: true, wantedStart: null, createdAt };

  it("mesma escolha, com link e data certa: reaproveita", () => {
    expect(pendingLinkAction(link, ask)).toBe("reuse");
  });

  it.each(["authorized", "paused"] as const)("%s: já está sendo confirmada, nunca nasce outro link", (status) => {
    for (const sameChoice of [true, false]) {
      expect(pendingLinkAction({ ...link, status }, { ...ask, sameChoice })).toBe("confirming");
    }
  });

  it("outra escolha, data vencida ou link sem endereço: cancela e troca", () => {
    expect(pendingLinkAction(link, { ...ask, sameChoice: false })).toBe("replace");
    expect(pendingLinkAction(link, { ...ask, wantedStart: new Date("2027-01-08T03:00:00Z") })).toBe("replace");
    expect(pendingLinkAction({ status: "pending", startAt: null }, ask)).toBe("replace");
  });

  it("cancelado no MP ou desconhecido dele: link morto, nada a cancelar", () => {
    expect(pendingLinkAction({ ...link, status: "cancelled" }, ask)).toBe("dead");
    expect(pendingLinkAction(null, ask)).toBe("dead");
  });
});

describe("isStrayPreapproval: cobrança viva no MP de uma linha que já vencemos", () => {
  it.each(["authorized", "paused"] as const)("linha expired e MP %s: cancelar", (mp) => {
    expect(isStrayPreapproval("expired", mp)).toBe(true);
  });

  it("linha que ainda vale (ou link sem autorização) não é cancelada", () => {
    for (const row of ["pending", "active", "past_due", "canceled"] as const) {
      expect(isStrayPreapproval(row, "authorized")).toBe(false);
    }
    expect(isStrayPreapproval("expired", "pending")).toBe(false);
    expect(isStrayPreapproval("expired", "cancelled")).toBe(false);
  });
});
