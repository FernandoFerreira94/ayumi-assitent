import { describe, expect, it } from "vitest";
import {
  appointmentPaid,
  cancelOutcome,
  cardFeeCents,
  cardFeePctText,
  creditAlreadySpent,
  maskPercentInput,
  cashIn,
  owedCents,
  sessionCover,
  DEFAULT_POLICY,
  type Move,
  packageExpiresOn,
  parsePolicy,
  payXPrice,
  remainingCents,
  sessionValue,
  suggestedDeposit,
  walletBalance,
  walletStatement,
  packagePreview,
  packageSessionsLeft,
  parsePackageDraft,
  promoLine,
  promoStatus,
} from "@/features/wallet/rules";

const A = "appt-a";
const m = (kind: Move["kind"], amountCents: number, appointmentId: string | null = A): Move => ({
  kind,
  amountCents,
  appointmentId,
});

describe("valor devido (preço menos a sessão do pacote)", () => {
  it("a sessão reservada cobre parte do preço; devolvida (cancelou) deixa de cobrir", () => {
    const moves = [m("session_reserve", 3000), m("payment", 2000), m("session_reserve", 900, "outra")];
    expect(sessionCover(moves, A)).toBe(3000);
    expect(owedCents(10000, sessionCover(moves, A))).toBe(7000);
    expect(sessionCover([...moves, m("session_return", 3000)], A)).toBe(0);
  });
  it("nunca fica negativo e sem sessão é o preço todo", () => {
    expect(owedCents(10000, 0)).toBe(10000);
    expect(owedCents(2000, 3000)).toBe(0);
  });
});

describe("saldos da carteira", () => {
  it("sinal pago conta no atendimento e no caixa, não no crédito", () => {
    const moves = [m("payment", 3000)];
    expect(appointmentPaid(moves, A)).toBe(3000);
    expect(remainingCents(10000, appointmentPaid(moves, A))).toBe(7000);
    expect(walletBalance(moves)).toBe(0);
    expect(cashIn(moves)).toBe(3000);
  });
  it("anulação (mesmo tipo, valor negativo) desfaz o pagamento", () => {
    const moves = [m("payment", 3000), m("payment", -3000)];
    expect(appointmentPaid(moves, A)).toBe(0);
    expect(cashIn(moves)).toBe(0);
  });
  it("cancelado: o pago passa ao crédito e é usado em outro atendimento", () => {
    const moves = [m("payment", 3000), m("credit_in", 3000), m("credit_use", 2000, "appt-b")];
    expect(appointmentPaid(moves, A)).toBe(0);
    expect(appointmentPaid(moves, "appt-b")).toBe(2000);
    expect(walletBalance(moves)).toBe(1000);
    expect(cashIn(moves)).toBe(3000);
  });
  it("devolução sai do caixa; retido fica para o salão", () => {
    const moves = [m("payment", 10000), m("retained", 3000), m("credit_in", 7000), m("refund", 7000, null)];
    expect(appointmentPaid(moves, A)).toBe(0);
    expect(walletBalance(moves)).toBe(0);
    expect(cashIn(moves)).toBe(3000);
  });
  it("pagamento sem atendimento entra no crédito; vencimento tira", () => {
    expect(walletBalance([m("payment", 20000, null), m("expire", 5000, null)])).toBe(15000);
  });
  it("falta nunca é negativa", () => {
    expect(remainingCents(5000, 8000)).toBe(0);
  });
});

describe("sinal sugerido", () => {
  it("arredonda para reais inteiros, mínimo R$ 1 e no máximo o total", () => {
    expect(suggestedDeposit(9900, 30)).toBe(3000);
    expect(suggestedDeposit(10000, 30)).toBe(3000);
    expect(suggestedDeposit(250, 10)).toBe(100);
    expect(suggestedDeposit(50, 30)).toBe(50);
    expect(suggestedDeposit(12000, 100)).toBe(12000);
    expect(suggestedDeposit(0, 30)).toBe(0);
  });
});

describe("cancelar ou faltar com valor pago", () => {
  const startsAt = new Date("2030-05-10T15:00:00Z");
  const hoursBefore = (h: number) => new Date(startsAt.getTime() - h * 3_600_000);
  const base = { policy: DEFAULT_POLICY, startsAt, totalCents: 10000 };

  it("com antecedência: tudo vira crédito e a sessão volta", () => {
    expect(cancelOutcome({ ...base, status: "cancelled", at: hoursBefore(30), paidCents: 3000 })).toEqual({
      toCredit: 3000,
      retained: 0,
      sessionBack: true,
      late: false,
    });
  });
  it("em cima da hora: o sinal fica, o resto vira crédito", () => {
    expect(cancelOutcome({ ...base, status: "cancelled", at: hoursBefore(5), paidCents: 10000 })).toMatchObject({
      toCredit: 7000,
      retained: 3000,
      late: true,
    });
    expect(cancelOutcome({ ...base, status: "cancelled", at: hoursBefore(5), paidCents: 2000 })).toMatchObject({
      toCredit: 0,
      retained: 2000,
    });
  });
  it("em cima da hora com a política desligada: tudo vira crédito", () => {
    const policy = { ...DEFAULT_POLICY, lateCancelKeepsDeposit: false };
    expect(cancelOutcome({ ...base, policy, status: "cancelled", at: hoursBefore(1), paidCents: 3000 })).toMatchObject({
      toCredit: 3000,
      retained: 0,
    });
  });
  it("faltou: sinal fica e a sessão é consumida (padrão); dá para devolver a sessão", () => {
    expect(cancelOutcome({ ...base, status: "no_show", at: startsAt, paidCents: 3000 })).toMatchObject({
      retained: 3000,
      toCredit: 0,
      sessionBack: false,
    });
    const policy = { ...DEFAULT_POLICY, noShowUsesSession: false, noShowKeepsDeposit: false };
    expect(cancelOutcome({ ...base, policy, status: "no_show", at: startsAt, paidCents: 3000 })).toMatchObject({
      retained: 0,
      toCredit: 3000,
      sessionBack: true,
    });
  });
  it("sem nada pago, nada muda", () => {
    expect(cancelOutcome({ ...base, status: "no_show", at: startsAt, paidCents: 0 })).toMatchObject({
      retained: 0,
      toCredit: 0,
    });
  });
});

describe("pacotes", () => {
  it("pague 3, leve 4: preço é 3 vezes o serviço", () => {
    expect(payXPrice(3, 4500)).toBe(13500);
  });
  it("valor por sessão soma o preço do pacote", () => {
    expect([0, 1, 2, 3].map((i) => sessionValue(13500, 4, i))).toEqual([3375, 3375, 3375, 3375]);
    const three = [0, 1, 2].map((i) => sessionValue(10000, 3, i));
    expect(three).toEqual([3333, 3333, 3334]);
    expect(three.reduce((a, b) => a + b)).toBe(10000);
  });
  it("validade conta dias corridos, virando mês e ano", () => {
    expect(packageExpiresOn("2026-11-19", 90)).toBe("2027-02-17");
    expect(packageExpiresOn("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("formulário de Ajustes > Pagamentos", () => {
  const good = {
    depositPct: "30",
    cancelNoticeHours: "24",
    packageValidDays: "90",
    pixKey: "  salao@pix.com ",
    lateCancelKeepsDeposit: "on",
  };
  it("lê os valores e as chaves ligadas", () => {
    const r = parsePolicy(good);
    expect(r).toMatchObject({
      ok: true,
      pixKey: "salao@pix.com",
      policy: { depositPct: 30, cancelNoticeHours: 24, lateCancelKeepsDeposit: true, noShowKeepsDeposit: false },
    });
  });
  it("Pix vazio vira null", () => {
    expect(parsePolicy({ ...good, pixKey: "  " })).toMatchObject({ ok: true, pixKey: null });
  });
  it("aponta o campo fora da faixa", () => {
    expect(parsePolicy({ ...good, depositPct: "0" })).toEqual({ ok: false, field: "depositPct" });
    expect(parsePolicy({ ...good, cancelNoticeHours: "200" })).toEqual({ ok: false, field: "cancelNoticeHours" });
    expect(parsePolicy({ ...good, packageValidDays: "abc" })).toEqual({ ok: false, field: "packageValidDays" });
    expect(parsePolicy({ ...good, pixKey: "x".repeat(141) })).toEqual({ ok: false, field: "pixKey" });
  });
  it("taxa do cartão: vazio = 0, aceita vírgula ou ponto e vira pontos-base", () => {
    expect(parsePolicy(good)).toMatchObject({ ok: true, cardFeeBps: 0 });
    expect(parsePolicy({ ...good, cardFeePct: "" })).toMatchObject({ ok: true, cardFeeBps: 0 });
    expect(parsePolicy({ ...good, cardFeePct: "3,99" })).toMatchObject({ ok: true, cardFeeBps: 399 });
    expect(parsePolicy({ ...good, cardFeePct: " 2.5 " })).toMatchObject({ ok: true, cardFeeBps: 250 });
    expect(parsePolicy({ ...good, cardFeePct: "20" })).toMatchObject({ ok: true, cardFeeBps: 2000 });
  });
  it("taxa do cartão inválida aponta o campo", () => {
    for (const bad of ["20,01", "-1", "abc", "3,999", "1,2,3", "21"])
      expect(parsePolicy({ ...good, cardFeePct: bad })).toEqual({ ok: false, field: "cardFeePct" });
  });
  it("taxa em texto pt-BR para o campo e o resumo", () => {
    expect(cardFeePctText(0)).toBe("");
    expect(cardFeePctText(399)).toBe("3,99");
    expect(cardFeePctText(250)).toBe("2,5");
    expect(cardFeePctText(500)).toBe("5");
  });
});

describe("extrato do crédito na ficha", () => {
  it("mostra só o que mexe no crédito, o mais novo primeiro, com o sinal do efeito", () => {
    const t = (d: number) => new Date(2030, 0, d);
    const rows = [
      { ...m("payment", 5000), reason: null, occurredAt: t(1) },
      { ...m("credit_in", 5000), reason: "Cancelou", occurredAt: t(2) },
      { ...m("credit_use", 3000, "outro"), reason: null, occurredAt: t(3) },
      { ...m("refund", 2000, null), reason: null, occurredAt: t(4) },
    ];
    expect(walletStatement(rows)).toEqual([
      { at: t(4), label: "Devolvido", cents: -2000 },
      { at: t(3), label: "Usado no agendamento", cents: -3000 },
      { at: t(2), label: "Cancelou", cents: 5000 },
    ]);
  });
});

describe("pacotes", () => {
  const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
  it("prévia do Pague 3 leve 4 com a economia e a validade", () => {
    expect(
      packagePreview(
        { kind: "pay_x", sessionsPaid: 3, sessionsTotal: 4, priceCents: 0 },
        [{ name: "Esmaltação", priceCents: 4500 }],
        90,
        brl,
      ),
    ).toBe(
      "Paga 3 e leva 4: cliente paga R$ 135,00 e ganha 4 sessões de Esmaltação (economiza R$ 45,00). Vale 90 dias.",
    );
  });
  it("sessões que restam: vendidas − usadas + devolvidas (anulação entra com sinal trocado)", () => {
    const p = "pk";
    const mv = (kind: Move["kind"], sessions: number): Move => ({
      kind,
      amountCents: 0,
      appointmentId: null,
      clientPackageId: p,
      sessions,
    });
    expect(
      packageSessionsLeft(
        [mv("session_grant", 4), mv("session_reserve", 1), mv("session_return", 1), mv("session_return", -1)],
        p,
      ),
    ).toBe(3);
  });
  it("formulário: paga menos do que leva; pacote de sessões pede preço", () => {
    const base = { name: "X", serviceIds: ["00000000-0000-4000-8000-000000000000"], sessionsTotal: "4" };
    expect(parsePackageDraft({ ...base, kind: "pay_x", sessionsPaid: "4" })).toEqual({
      ok: false,
      field: "sessionsPaid",
    });
    expect(parsePackageDraft({ ...base, kind: "sessions", priceCents: null })).toEqual({
      ok: false,
      field: "priceCents",
    });
    expect(parsePackageDraft({ ...base, kind: "sessions", priceCents: 40000 })).toMatchObject({ ok: true });
  });
  it("promoção: período, limite e pelo menos um serviço", () => {
    const base = { kind: "sessions", name: "X", sessionsTotal: "4", priceCents: 100 };
    const id = "00000000-0000-4000-8000-000000000000";
    expect(parsePackageDraft({ ...base, serviceIds: [] })).toEqual({ ok: false, field: "serviceIds" });
    expect(parsePackageDraft({ ...base, serviceIds: [id], startsOn: "2030-12-10", endsOn: "2030-12-01" })).toEqual({
      ok: false,
      field: "endsOn",
    });
    expect(parsePackageDraft({ ...base, serviceIds: [id], maxClients: "0" })).toEqual({
      ok: false,
      field: "maxClients",
    });
    expect(
      parsePackageDraft({ ...base, serviceIds: [id, id], startsOn: "2030-12-01", endsOn: "", maxClients: "30" }),
    ).toMatchObject({ ok: true, draft: { serviceIds: [id], startsOn: "2030-12-01", endsOn: null, maxClients: 30 } });
  });
  it("vários serviços: o preço do Pague X usa o mais caro e a frase lista todos", () => {
    expect(
      packagePreview(
        { kind: "pay_x", sessionsPaid: 3, sessionsTotal: 4, priceCents: 0 },
        [
          { name: "Esmaltação", priceCents: 4500 },
          { name: "Pé", priceCents: 4000 },
          { name: "Mão", priceCents: 3500 },
        ],
        90,
        brl,
      ),
    ).toBe(
      "Paga 3 e leva 4: cliente paga R$ 135,00 e ganha 4 sessões de Esmaltação, Pé ou Mão (economiza R$ 45,00). Vale 90 dias.",
    );
  });
  it("situação da promoção: agendada, valendo, encerrada e esgotada", () => {
    const t = { startsOn: "2030-12-01", endsOn: "2030-12-31", maxClients: 30 };
    expect(promoStatus(t, "2030-11-30", 0)).toBe("scheduled");
    expect(promoStatus(t, "2030-12-31", 29)).toBe("running");
    expect(promoStatus(t, "2031-01-01", 0)).toBe("ended");
    expect(promoStatus(t, "2030-12-10", 30)).toBe("sold_out");
    expect(promoStatus({ startsOn: null, endsOn: null, maxClients: null }, "2030-01-01", 999)).toBe("running");
    const fmt = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
    expect(promoLine(t, 12, fmt)).toBe("De 01/12 a 31/12 · 12 de 30 clientes");
    expect(promoLine(t, null, fmt)).toBe("De 01/12 a 31/12 · para os 30 primeiros clientes");
    expect(promoLine({ startsOn: null, endsOn: null, maxClients: 30 }, null, fmt)).toBe(
      "Para os 30 primeiros clientes",
    );
    expect(promoLine({ startsOn: null, endsOn: null, maxClients: null }, 0, fmt)).toBe("");
  });
});

describe("taxa do cartão", () => {
  it("só cartão da maquininha paga taxa, arredondada ao centavo", () => {
    expect(cardFeeCents(10000, "cartao", 399, false)).toBe(399);
    expect(cardFeeCents(10000, "pix", 399, false)).toBe(0);
    expect(cardFeeCents(10000, null, 399, false)).toBe(0);
    expect(cardFeeCents(10000, "cartao", 399, true)).toBe(0);
    expect(cardFeeCents(3333, "cartao", 250, false)).toBe(83);
    expect(cardFeeCents(10000, "cartao", 0, false)).toBe(0);
  });
});

describe("maskPercentInput (campo Taxa do cartão)", () => {
  it("aceita vírgula ou ponto, até 2 casas", () => {
    expect(maskPercentInput("4,5")).toBe("4,5");
    expect(maskPercentInput("3.99")).toBe("3,99");
    expect(maskPercentInput("3,999")).toBe("3,99");
  });
  it("três dígitos sem vírgula viram casas decimais", () => {
    expect(maskPercentInput("399")).toBe("3,99");
  });
  it("descarta letras e símbolos e limita a 20", () => {
    expect(maskPercentInput("4a,5%")).toBe("4,5");
    expect(maskPercentInput("25")).toBe("2");
    expect(maskPercentInput("20,5")).toBe("20,");
    expect(maskPercentInput("")).toBe("");
  });
  it("vírgula sozinha vira 0,", () => {
    expect(maskPercentInput(",")).toBe("0,");
  });
});

describe("crédito do cancelamento já usado", () => {
  const cancel = [m("payment", 5000), m("credit_in", 5000)];

  it("saldo cobre o crédito: dá para desfazer", () => {
    expect(creditAlreadySpent(cancel, A)).toBe(false);
    expect(creditAlreadySpent([...cancel, m("credit_use", 1000, "outro"), m("credit_in", 1000, "terceiro")], A)).toBe(false);
  });

  it("usou em outro horário ou recebeu de volta: já foi", () => {
    expect(creditAlreadySpent([...cancel, m("credit_use", 1, "outro")], A)).toBe(true);
    expect(creditAlreadySpent([...cancel, m("refund", 5000, null)], A)).toBe(true);
  });

  it("horário sem crédito (ou já anulado) nunca trava", () => {
    expect(creditAlreadySpent([m("credit_use", 100, "outro")], A)).toBe(false);
    expect(creditAlreadySpent([...cancel, m("credit_in", -5000), m("credit_use", 100, "outro")], A)).toBe(false);
  });
});
