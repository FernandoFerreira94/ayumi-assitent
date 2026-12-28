import { describe, expect, it } from "vitest";
import { courtesyLabel, courtesyPreview, courtesySchema, courtesyEmail } from "@/features/admin/courtesy-rules";

const now = new Date("2026-12-20T12:00:00Z");
const TENANT = "11111111-1111-4111-8111-111111111111";

describe("courtesyLabel", () => {
  it("14 dias, meses inteiros e dias soltos", () => {
    expect(courtesyLabel(14)).toBe("14 dias");
    expect(courtesyLabel(0)).toBe("Desconto na mensalidade");
    expect(courtesyLabel(30)).toBe("1 mês");
    expect(courtesyLabel(60)).toBe("2 meses");
    expect(courtesyLabel(90)).toBe("3 meses");
  });
});

describe("courtesyPreview", () => {
  const sub = { status: "active" as const, nextDueAt: new Date("2027-01-07T12:00:00Z"), currentPeriodEnd: null, amountCents: 3990 };
  it("soma à próxima cobrança e mostra o valor que volta", () => {
    const p = courtesyPreview(sub, 90, now);
    expect(p.endsAt).toEqual(new Date("2027-04-07T12:00:00Z"));
    expect(p.text.replace(/ /g, " ")).toBe("Sem cobrança até 07/04. Próxima cobrança: 07/04, R$ 39,90.");
  });
  it("cobrança já vencida parte de agora", () => {
    const p = courtesyPreview({ ...sub, nextDueAt: new Date("2026-12-01T12:00:00Z") }, 14, now);
    expect(p.endsAt).toEqual(new Date("2027-01-03T12:00:00Z"));
  });
  it("sem assinatura vigente: só o fim da cortesia, sem falar de cobrança", () => {
    const p = courtesyPreview({ ...sub, status: "canceled" }, 30, now);
    expect(p.text).toBe("Sem cobrança até 19/01.");
  });
});

describe("courtesySchema", () => {
  const ok = { tenantId: TENANT, days: 90, reason: "  Parceira de lançamento ", notify: true };
  it("aceita e apara o motivo", () => {
    const r = courtesySchema.safeParse(ok);
    expect(r.success && r.data.reason).toBe("Parceira de lançamento");
  });
  it("motivo obrigatório", () => {
    const r = courtesySchema.safeParse({ ...ok, reason: "   " });
    expect(r.success).toBe(false);
  });
  it("dias fora de 14/30/60/90 e notify que não é booleano são recusados", () => {
    expect(courtesySchema.safeParse({ ...ok, days: 45 }).success).toBe(false);
    expect(courtesySchema.safeParse({ ...ok, notify: "sim" }).success).toBe(false);
    expect(courtesySchema.safeParse({ ...ok, tenantId: "x" }).success).toBe(false);
  });
});

describe("courtesyEmail", () => {
  it("diz até quando não há cobrança, sem nome nem valor de ninguém", () => {
    const m = courtesyEmail({ endsAt: new Date("2027-04-07T12:00:00Z") });
    expect(m.text).toContain("07/04/2027");
    expect(m.subject).toMatch(/cortesia/i);
  });
});
