import { describe, expect, it } from "vitest";
import { chargeStartAt, firstChargeAt, linkStartStillRight, notTooSoon, canSwitchYearly, paidPeriodEnd, yearlyLinkTooLate } from "@/features/billing/first-charge";
import { LAUNCH_TRIAL_END } from "@/features/billing/trial";
import type { BillingPayStatus } from "@/db/schema";

const at = (iso: string) => firstChargeAt(LAUNCH_TRIAL_END, new Date(iso))?.toISOString() ?? null;

describe("firstChargeAt: primeira cobrança de quem assina no teste", () => {
  it("no meio do teste cobra no instante seguinte ao fim dele", () => {
    expect(at("2026-12-26T12:00:00Z")).toBe("2027-01-08T03:00:00.000Z");
  });

  it("faltando 30 s usa a folga de 10 min: a data nunca vai no passado", () => {
    expect(at("2027-01-08T02:59:30Z")).toBe("2027-01-08T03:09:30.000Z");
  });

  it("teste encerrado: null, cobra na hora", () => {
    expect(at("2027-01-08T02:59:59.999Z")).toBeNull();
    expect(at("2027-01-08T03:00:00Z")).toBeNull();
    expect(at("2027-03-01T12:00:00Z")).toBeNull();
  });
});

describe("linkStartStillRight: o link pendente ainda serve?", () => {
  const FIRST = new Date("2027-01-08T03:00:00.000Z");
  const MADE = new Date("2026-12-26T12:00:00Z");
  const after = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
  const wantedAt = (iso: string) => firstChargeAt(LAUNCH_TRIAL_END, new Date(iso));

  it("no teste, o link com a data do fim dele serve", () => {
    expect(linkStartStillRight(FIRST, wantedAt("2026-12-30T12:00:00Z"), MADE)).toBe(true);
  });

  it("depois do fim do teste, o link com data de teste não serve", () => {
    expect(linkStartStillRight(FIRST, wantedAt("2027-01-08T04:00:00Z"), MADE)).toBe(false);
  });

  it("no fim da folga, a data do link já está perto demais", () => {
    expect(linkStartStillRight(FIRST, wantedAt("2027-01-08T02:57:00Z"), MADE)).toBe(false);
  });

  it("duplo clique dentro da folga reaproveita o link recém-criado", () => {
    const made = wantedAt("2027-01-08T02:57:00Z")!;
    expect(linkStartStillRight(made, wantedAt("2027-01-08T02:57:05Z"), MADE)).toBe(true);
  });

  it("no teste, link sem data (ou com a data da criação) cobraria na hora: não serve", () => {
    expect(linkStartStillRight(null, FIRST, MADE)).toBe(false);
    expect(linkStartStillRight(MADE, FIRST, MADE)).toBe(false);
  });

  it("sem teste, serve o link sem data ou com a data que o MP põe na criação", () => {
    expect(linkStartStillRight(null, null, MADE)).toBe(true);
    expect(linkStartStillRight(after(MADE, 1), null, MADE)).toBe(true);
  });
});

describe("notTooSoon: a data de início nunca chega no passado ao Mercado Pago", () => {
  const END = new Date("2027-01-07T12:00:00.000Z");

  it("longe do fim do período: cobra no fim dele", () => {
    expect(notTooSoon(END, new Date("2026-12-24T12:00:00Z"))).toEqual(END);
  });

  it("nos últimos segundos: usa a folga de 10 min, sem cobrar antes do fim do período", () => {
    expect(notTooSoon(END, new Date("2027-01-07T11:59:59Z"))).toEqual(new Date("2027-01-07T12:09:59.000Z"));
  });

  it("período já vencido: agora mais a folga", () => {
    expect(notTooSoon(END, new Date("2027-01-07T13:00:00Z"))).toEqual(new Date("2027-01-07T13:10:00.000Z"));
  });
});

describe("chargeStartAt: quando a assinatura nova começa a cobrar", () => {
  const NOW = new Date("2026-12-26T12:00:00Z");
  const start = (trial: Date | null, paid: string | null, now = NOW) =>
    chargeStartAt(trial, paid ? new Date(paid) : null, now)?.toISOString() ?? null;

  it("fica a mais distante entre o fim do teste e o fim do período pago", () => {
    expect(start(LAUNCH_TRIAL_END, "2027-02-10T12:00:00Z")).toBe("2027-02-10T12:00:00.000Z");
    expect(start(LAUNCH_TRIAL_END, "2027-01-01T12:00:00Z")).toBe("2027-01-08T03:00:00.000Z");
  });

  it("sem teste, começa no fim do período pago", () => {
    expect(start(null, "2027-02-10T12:00:00Z")).toBe("2027-02-10T12:00:00.000Z");
  });

  it("período pago acabando agora: mesma folga de 10 min", () => {
    expect(start(null, "2026-12-26T12:01:00Z")).toBe("2026-12-26T12:10:00.000Z");
  });

  it("nada pela frente: cobra na hora", () => {
    expect(start(new Date("2026-12-01T00:00:00Z"), "2026-12-20T00:00:00Z")).toBeNull();
    expect(start(null, null)).toBeNull();
  });
});

describe("paidPeriodEnd: até quando uma cancelada ainda vale", () => {
  const NOW = new Date("2026-12-26T12:00:00Z");
  const sub = (id: string, end: string | null, status = "canceled") => ({ id, status, currentPeriodEnd: end ? new Date(end) : null });
  const pay = (subscriptionId: string, status: BillingPayStatus) => ({ subscriptionId, status });
  const END = "2027-02-10T00:00:00.000Z";
  const run = (subs: ReturnType<typeof sub>[], pays: ReturnType<typeof pay>[] = []) => {
    const r = paidPeriodEnd(subs, pays, NOW);
    return r && { until: r.until.toISOString(), approved: r.approved };
  };

  it("a maior data futura entre as canceladas", () => {
    expect(run([sub("a", "2027-01-10T00:00:00Z"), sub("b", END)])).toEqual({ until: END, approved: false });
  });

  it("vencida, sem data ou de outro estado não conta", () => {
    expect(run([sub("a", "2026-12-01T00:00:00Z"), sub("b", null), sub("c", END, "expired")])).toBeNull();
  });

  it.each(["rejected", "refunded", "charged_back"] as const)("último pagamento %s: não vale", (status) => {
    expect(run([sub("a", END)], [pay("a", status), pay("a", "approved")])).toBeNull();
  });

  it("vale o último pagamento (a lista vem do mais novo): recusa antiga não pesa", () => {
    expect(run([sub("a", END)], [pay("a", "approved"), pay("a", "rejected")])).toEqual({ until: END, approved: true });
  });

  it.each(["pending", "cancelled"] as const)("último pagamento %s: vale, sem dizer que foi pago", (status) => {
    expect(run([sub("a", END)], [pay("a", status)])).toEqual({ until: END, approved: false });
  });

  it("estornada não derruba outra que foi paga", () => {
    const early = "2027-01-10T00:00:00.000Z";
    expect(run([sub("a", END), sub("b", early)], [pay("a", "refunded"), pay("b", "approved")])).toEqual({
      until: early,
      approved: true,
    });
  });

  it("mesma data em duas: basta uma ter pagamento aprovado", () => {
    expect(run([sub("a", END), sub("b", END)], [pay("b", "approved")])).toEqual({ until: END, approved: true });
  });
});

describe("canSwitchYearly: a anual não pode nascer em cima da renovação da mensal", () => {
  const END = new Date("2027-01-07T12:00:00Z");
  const at = (iso: string) => canSwitchYearly(END, new Date(iso));

  it("com mais de 30 min pela frente: pode", () => {
    expect(at("2027-01-07T11:29:59Z")).toBe(true);
  });

  it("a 30 min ou menos, ou já vencido: não", () => {
    expect(at("2027-01-07T11:30:00Z")).toBe(false);
    expect(at("2027-01-07T11:59:59Z")).toBe(false);
    expect(at("2027-01-07T13:00:00Z")).toBe(false);
  });
});

describe("yearlyLinkTooLate: link anual que já pode cobrar junto da mensal", () => {
  const now = new Date("2027-01-07T12:00:00Z");
  const at = (min: number) => new Date(now.getTime() + min * 60_000);

  it("período da mensal ou data do link a 30 min ou menos, ou já passados", () => {
    expect(yearlyLinkTooLate(at(30), null, now)).toBe(true);
    expect(yearlyLinkTooLate(at(-1), at(60), now)).toBe(true);
    // A mensal já renovou (período empurrado), mas o link ainda leva a data antiga
    expect(yearlyLinkTooLate(at(31 * 24 * 60), at(-5), now)).toBe(true);
  });

  it("com folga, ou sem data para conferir: o link segue", () => {
    expect(yearlyLinkTooLate(at(31), at(31), now)).toBe(false);
    expect(yearlyLinkTooLate(null, undefined, now)).toBe(false);
  });
});
