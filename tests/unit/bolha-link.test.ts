import { describe, expect, it } from "vitest";
import {
  ACCOUNT_TOOLS,
  ACCOUNT_TOOL_NAMES,
  failedText,
  planText,
  whatsappText,
} from "@/features/bolha/account-rules";
import {
  LINK_MAX_FAILS,
  hashLinkCode,
  isLocked,
  isUnlink,
  maskPhone,
  newLinkCode,
  parseLinkCode,
} from "@/features/bolha/link-rules";
import type { PlanView } from "@/features/billing/view";

const NOW = new Date("2026-12-15T15:00:00Z");

const view = (p: Partial<PlanView>): PlanView => ({
  state: "none",
  planId: null,
  interval: null,
  amountCents: null,
  nextPaymentAt: null,
  currentPeriodEnd: null,
  autoAgenda: false,
  courtesyUntil: null,
  retentionOfferUsed: false,
  readOnlyUntil: null,
  trialEndsAt: null,
  readOnlyReason: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "",
  ...p,
});

describe("código de vínculo", () => {
  it("gera 6 dígitos", () => {
    for (let i = 0; i < 50; i++) expect(newLinkCode()).toMatch(/^\d{6}$/);
  });

  it("lê os 6 dígitos sozinhos, com espaço ou depois de vincular/código", () => {
    expect(parseLinkCode("123456")).toBe("123456");
    expect(parseLinkCode(" 123 456 ")).toBe("123456");
    expect(parseLinkCode("Vincular 012345")).toBe("012345");
    expect(parseLinkCode("código: 999000")).toBe("999000");
  });

  it("menu, telefone e frase não viram código", () => {
    expect(parseLinkCode("2")).toBeNull();
    expect(parseLinkCode("12345")).toBeNull();
    expect(parseLinkCode("11988887777")).toBeNull();
    expect(parseLinkCode("meu código é 123456")).toBeNull();
  });

  it("hash com segredo: mesmo código, mesmo hash; sem segredo, lança", () => {
    const env = { BETTER_AUTH_SECRET: "s3cr3t" };
    expect(hashLinkCode("123456", env)).toBe(hashLinkCode("123456", env));
    expect(hashLinkCode("123456", env)).not.toBe(hashLinkCode("123457", env));
    expect(hashLinkCode("123456", env)).not.toBe(hashLinkCode("123456", { BETTER_AUTH_SECRET: "outro" }));
    expect(hashLinkCode("123456", env)).not.toContain("123456");
    expect(() => hashLinkCode("123456", {})).toThrow("bolha_link_no_secret");
  });

  it("DESVINCULAR e sair da conta", () => {
    expect(isUnlink("Desvincular")).toBe(true);
    expect(isUnlink("sair da conta")).toBe(true);
    expect(isUnlink("quero desvincular meu cartão")).toBe(false);
  });

  it("trava depois de 5 erros na mesma hora e solta depois", () => {
    const since = new Date(NOW.getTime() - 10 * 60_000);
    expect(isLocked(LINK_MAX_FAILS - 1, since, NOW)).toBe(false);
    expect(isLocked(LINK_MAX_FAILS, since, NOW)).toBe(true);
    expect(isLocked(LINK_MAX_FAILS, new Date(NOW.getTime() - 61 * 60_000), NOW)).toBe(false);
    expect(isLocked(LINK_MAX_FAILS, null, NOW)).toBe(false);
  });

  it("mostra só o final do telefone", () => {
    expect(maskPhone("+5511988887777")).toBe("•••• 7777");
    expect(maskPhone("12")).toBe("••••");
  });
});

describe("consultas da conta", () => {
  it("três consultas, sem parâmetro (o estabelecimento vem do vínculo)", () => {
    expect([...ACCOUNT_TOOL_NAMES].sort()).toEqual(["estado_whatsapp", "mensagens_com_falha", "plano_e_teste"]);
    for (const t of ACCOUNT_TOOLS) expect(Object.keys(t.input_schema.properties)).toHaveLength(0);
  });

  it("plano: teste com data, ativo com próxima cobrança, sem valor em reais", () => {
    expect(planText(view({ state: "trial", trialEndsAt: "2027-01-15T02:59:59.999Z" }))).toContain("até 14/01");
    const active = planText(
      view({ state: "active", planId: "individual", interval: "month", amountCents: 3990, nextPaymentAt: "2027-01-10T12:00:00Z" }),
    );
    expect(active).toContain("Assinatura ativa");
    expect(active).toContain("10/01");
    expect(active).not.toMatch(/R\$/);
  });

  it("plano: só consulta explica o motivo e como voltar", () => {
    const t = planText(view({ state: "read_only", readOnlyReason: "trial", readOnlyUntil: "2027-03-01T12:00:00Z" }));
    expect(t).toContain("teste grátis acabou");
    expect(t).toContain("Ajustes > Plano");
  });

  it("todo estado tem texto", () => {
    const states: PlanView["state"][] = ["off", "courtesy", "trial", "none", "pending", "active", "past_due", "canceled", "read_only"];
    for (const s of states) expect(planText(view({ state: s })).length).toBeGreaterThan(10);
  });

  it("WhatsApp: conectado, desconectado com o caminho, ou sem dado", () => {
    expect(whatsappText("open")).toContain("conectado");
    expect(whatsappText("other")).toContain("Ajustes > WhatsApp");
    expect(whatsappText("unavailable")).toContain("Não deu");
  });

  it("mensagens com falha: contagem sem nome nem telefone de cliente", () => {
    expect(failedText({ sent: 0, failed: 0, lastFailedAt: null }, NOW)).toContain("não mandou");
    expect(failedText({ sent: 40, failed: 0, lastFailedAt: null }, NOW)).toContain("nenhuma falhou");
    const t = failedText({ sent: 40, failed: 3, lastFailedAt: new Date(NOW.getTime() - 3_600_000) }, NOW);
    expect(t).toContain("3 falharam");
    expect(t).toContain("últimas 24 h");
  });
});
