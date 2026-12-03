import { describe, expect, it } from "vitest";
import { AUTO_DONE_REASON } from "@/features/wallet/core";
import {
  AUTO_DONE,
  chargeKind,
  dayLabel,
  filterCounts,
  filterMoves,
  groupByDay,
  ledgerSource,
  methodLabel,
  moveAction,
  statementTotals,
  type LedgerRow,
  type PayMove,
} from "@/features/payments/statement-rules";

const row = (over: Partial<LedgerRow> = {}): LedgerRow => ({
  id: "l1",
  kind: "payment",
  cents: 4000,
  method: "pix",
  reason: null,
  externalId: null,
  clientPackageId: null,
  appointmentId: "a1",
  occurredAt: new Date("2026-12-03T17:32:00Z"),
  ...over,
});

const move = (over: Partial<PayMove> = {}): PayMove => ({
  id: "m",
  kind: "paid",
  source: "manual",
  method: "pix",
  cents: 4000,
  at: new Date("2026-12-03T17:32:00Z"),
  clientId: "c1",
  clientName: "Ana Souza",
  appointmentId: "a1",
  service: "Escova",
  startsAt: new Date("2026-12-05T17:00:00Z"),
  restCents: 8000,
  expiresAt: null,
  reason: null,
  proofId: null,
  ...over,
});

describe("ledgerSource", () => {
  const none = new Set<string>();
  it("Mercado Pago pelo id externo, antes de tudo", () => {
    expect(ledgerSource(row({ externalId: "mp:123", reason: AUTO_DONE }), none)).toBe("mercadopago");
  });
  it("pacote, baixa ao concluir, crédito avulso, comprovante e manual", () => {
    expect(ledgerSource(row({ clientPackageId: "p1" }), none)).toBe("package");
    expect(ledgerSource(row({ reason: AUTO_DONE }), none)).toBe("done");
    expect(ledgerSource(row({ appointmentId: null }), none)).toBe("credit");
    expect(ledgerSource(row(), new Set(["a1"]))).toBe("proof");
    expect(ledgerSource(row(), none)).toBe("manual");
  });
  it("o texto da baixa automática é o mesmo da carteira", () => {
    expect(AUTO_DONE).toBe(AUTO_DONE_REASON);
  });
});

describe("chargeKind", () => {
  const now = new Date("2026-12-03T20:00:00Z");
  it("aberto e no prazo = aguardando; passou do prazo ou expirado = vencido; resto some", () => {
    expect(chargeKind("open", new Date("2026-12-03T21:00:00Z"), now)).toBe("waiting");
    expect(chargeKind("open", new Date("2026-12-03T19:00:00Z"), now)).toBe("expired");
    expect(chargeKind("expired", new Date("2026-12-04T00:00:00Z"), now)).toBe("expired");
    expect(chargeKind("paid", new Date(), now)).toBeNull();
    expect(chargeKind("refunded", new Date(), now)).toBeNull();
  });
});

describe("statementTotals", () => {
  it("recebido = pagos − devoluções; aguardando à parte; conta os do Mercado Pago", () => {
    const t = statementTotals([
      move({ cents: 4000, source: "mercadopago" }),
      move({ cents: 2500, source: "proof" }),
      move({ kind: "refund", cents: 1000 }),
      move({ kind: "waiting", cents: 3000 }),
      move({ kind: "expired", cents: 2000 }),
    ]);
    expect(t).toMatchObject({
      receivedCents: 5500,
      paidCount: 2,
      viaMp: 1,
      refundCents: 1000,
      refundCount: 1,
      waitingCents: 3000,
      waitingCount: 1,
      expiredCount: 1,
    });
  });
});

describe("filtros e grupos", () => {
  const moves = [
    move({ id: "a", at: new Date("2026-12-03T12:00:00Z") }),
    move({ id: "b", kind: "waiting", at: new Date("2026-12-03T15:00:00Z") }),
    move({ id: "c", kind: "refund", at: new Date("2026-12-02T12:00:00Z") }),
  ];
  it("filtra pelo tipo e conta cada filtro", () => {
    expect(filterMoves(moves, "pagos").map((m) => m.id)).toEqual(["a"]);
    expect(filterMoves(moves, "todos")).toHaveLength(3);
    expect(filterCounts(moves)).toEqual({ todos: 3, pagos: 1, aguardando: 1, vencidos: 0, estornos: 1 });
  });
  it("agrupa por dia no fuso do estabelecimento, mais novo primeiro", () => {
    const now = new Date("2026-12-03T20:00:00Z");
    const g = groupByDay(moves, now);
    expect(g.map((x) => x.key)).toEqual(["2026-12-03", "2026-12-02"]);
    expect(g[0]!.items.map((m) => m.id)).toEqual(["b", "a"]);
    expect(g[0]!.label).toMatch(/^Hoje · /);
    expect(g[1]!.label).toMatch(/^Ontem · /);
  });
  it("01h UTC ainda é o dia anterior em São Paulo", () => {
    const g = groupByDay([move({ at: new Date("2026-12-04T01:00:00Z") })], new Date("2026-12-10T12:00:00Z"));
    expect(g[0]!.key).toBe("2026-12-03");
    expect(dayLabel("2026-12-03", new Date("2026-12-10T12:00:00Z"))).not.toMatch(/Hoje|Ontem/);
  });
});

describe("rótulos e ação do detalhe", () => {
  it("forma de pagamento", () => {
    expect(methodLabel(move({ source: "mercadopago", method: "cartao" }))).toBe("Cartão · Mercado Pago");
    expect(methodLabel(move({ source: "proof" }))).toBe("Comprovante");
    expect(methodLabel(move({ kind: "waiting", source: "pix_key" }))).toBe("Pix próprio");
    expect(methodLabel(move({ kind: "expired", source: "mercadopago" }))).toBe("Link do Mercado Pago");
  });
  it("link do Mercado Pago aberto ou vencido = mandar de novo; comprovante = ver; resto = horário/ficha", () => {
    expect(moveAction(move({ kind: "expired", source: "mercadopago" }))).toBe("resend");
    expect(moveAction(move({ kind: "waiting", source: "pix_key" }))).toBe("agenda");
    expect(moveAction(move({ source: "proof" }))).toBe("proof");
    expect(moveAction(move({ appointmentId: null, source: "credit" }))).toBe("client");
  });
});
