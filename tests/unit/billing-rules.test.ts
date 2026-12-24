import { describe, expect, it } from "vitest";
import { ignoredAuthorization, mapPreapprovalStatus, matchesPlan, type SubStatus, pendingLinkAction, isStrayPreapproval } from "@/features/billing/rules";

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
  const sub = { id: "11111111-1111-4111-8111-111111111111", amountCents: 3990, interval: "month" as const };
  const ok = { externalReference: sub.id, amountCents: 3990, currency: "BRL", interval: "month" as const };

  it("aceita referência, valor, moeda e intervalo iguais", () => {
    expect(matchesPlan(sub, ok)).toBe(true);
    expect(matchesPlan({ ...sub, interval: "year", amountCents: 39900 }, { ...ok, amountCents: 39900, interval: "year" })).toBe(true);
  });

  it("compara com o valor gravado na linha: preço que mudou no plans.json não invalida o link aberto", () => {
    const old = { ...sub, amountCents: 2990 };
    expect(matchesPlan(old, { ...ok, amountCents: 2990 })).toBe(true);
    expect(matchesPlan(old, ok)).toBe(false);
  });

  it("recusa valor, moeda ou intervalo diferentes", () => {
    expect(matchesPlan(sub, { ...ok, amountCents: 3991 })).toBe(false);
    expect(matchesPlan(sub, { ...ok, currency: "USD" })).toBe(false);
    expect(matchesPlan(sub, { ...ok, interval: "year" })).toBe(false);
  });

  it("recusa referência de outra linha ou ausente", () => {
    expect(matchesPlan(sub, { ...ok, externalReference: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(matchesPlan(sub, { ...ok, externalReference: null })).toBe(false);
  });
});

describe("ignoredAuthorization: pendente que o MP já cobra (ou pausou) e que nunca vai ativar", () => {
  const row = { id: "11111111-1111-4111-8111-111111111111", amountCents: 3990, interval: "month" as const };
  const mp = {
    status: "authorized" as const,
    externalReference: row.id,
    amountCents: 3990,
    currency: "BRL",
    interval: "month" as const,
    collectorId: "1",
  };

  it("autorizada e dentro do padrão: nada a fazer, o apply ativa", () => {
    expect(ignoredAuthorization(row, mp, "1")).toBeNull();
    expect(ignoredAuthorization(row, mp, null)).toBeNull();
  });

  it("valor ou recebedor diferente: cancela", () => {
    expect(ignoredAuthorization(row, { ...mp, amountCents: 100 }, "1")).toBe("cancel");
    expect(ignoredAuthorization(row, mp, "2")).toBe("cancel");
  });

  it("pausada numa pendente nunca ativa: cancela", () => {
    expect(ignoredAuthorization(row, { ...mp, status: "paused" }, "1")).toBe("cancel");
  });

  it("referência que não é da linha: não é nossa, não cancela", () => {
    expect(ignoredAuthorization(row, { ...mp, externalReference: null }, "2")).toBe("not_ours");
    expect(ignoredAuthorization(row, { ...mp, externalReference: "outra" }, "1")).toBe("not_ours");
  });

  it.each(["pending", "cancelled"] as const)("%s: não está cobrando", (status) => {
    expect(ignoredAuthorization(row, { ...mp, status, amountCents: 100 }, "1")).toBeNull();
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
