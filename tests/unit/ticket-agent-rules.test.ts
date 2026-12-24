// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Findings } from "@/features/chamados/agente/findings";
import { settle, TEAM_ONLY, type ModelDiagnosis, type TicketFacts } from "@/features/chamados/agente/rules";
import type { TicketReason } from "@/features/chamados/rules";

const app: TicketFacts = {
  id: "c1",
  number: 1042,
  tenantId: "t1",
  phone: null,
  openedBy: "u1",
  source: "app",
  reason: null,
  title: "Confirmação não saiu",
};
const ok: Findings = {
  whatsapp: { ok: true, state: "conectado" },
  reminders: { ok: true, first: true, hours: 24, secondHours: null, bookingNotice: true },
  messages48h: { ok: true, sent: 5, delivered: 5, failed: 0 },
  failures: { ok: true, recordingSince: "2026-11-03T15:00:00.000Z", items: [] },
  resendable: { ok: true, count: 2 },
  google: { ok: true, of: "quem_abriu", connected: false, lastSyncAt: null, error: null },
  account: { ok: true, skipped: "nao_e_a_dona" },
  otherSalons: { ok: true, failing24h: 0 },
};
const raw: ModelDiagnosis = {
  assunto: "outro",
  resultado: "resolvido",
  causa: "A confirmação falhou com o WhatsApp desconectado.",
  resposta: "Estamos enviando de novo.",
  conserto: "reenviar_confirmacoes",
};

describe("settle", () => {
  it("passa o que a conferência sustenta", () => {
    expect(settle(raw, app, ok, false)).toEqual({
      result: "resolvido",
      cause: raw.causa,
      draft: raw.resposta,
      fix: "reenviar_confirmacoes",
    });
  });

  it("os motivos só da equipe são a lista fechada", () => {
    expect([...TEAM_ONLY].sort()).toEqual(["cancelamento", "dinheiro", "exclusao", "pediu_pessoa", "reclamacao", "reembolso"]);
  });

  it.each([...TEAM_ONLY] as TicketReason[])("motivo %s é só da equipe, mesmo que o modelo diga outro", (reason) => {
    expect(settle(raw, { ...app, reason }, ok, true)).toEqual({ result: "so_equipe", cause: raw.causa, draft: null, fix: null });
  });

  it("chamado do app sem motivo, assunto de dinheiro: a resposta do modelo é jogada fora", () => {
    expect(settle({ ...raw, assunto: "reembolso", resposta: "Devolvi o valor" }, app, ok, true)).toMatchObject({
      result: "so_equipe",
      draft: null,
      fix: null,
    });
  });

  it("resultado so_equipe nunca leva resposta nem conserto", () => {
    expect(settle({ ...raw, resultado: "so_equipe" }, app, ok, true)).toMatchObject({ result: "so_equipe", draft: null, fix: null });
  });

  const nada = { result: "nada_errado", draft: null, fix: null };

  it.each<[string, Findings | null]>([
    ["sem nada para reenviar", { ...ok, resendable: { ok: true, count: 0 } }],
    ["reenvio não conferido", { ...ok, resendable: { ok: false } }],
    ["WhatsApp desconectado", { ...ok, whatsapp: { ok: true, state: "desconectado" } }],
    ["WhatsApp não conferido", { ...ok, whatsapp: { ok: false } }],
    ["chamado sem salão", null],
  ])("reenvio negado (%s) também descarta a resposta", (_, f) => {
    expect(settle(raw, app, f, true)).toMatchObject(nada);
  });

  it("profissional nunca dispara o link de senha da dona", () => {
    expect(settle({ ...raw, conserto: "link_senha" }, app, ok, false)).toMatchObject(nada);
    expect(settle({ ...raw, conserto: "link_senha" }, app, ok, true).fix).toBe("link_senha");
  });

  it("o link de senha não depende do reenvio; sem salão, não passa", () => {
    const link: ModelDiagnosis = { ...raw, conserto: "link_senha" };
    expect(settle(link, app, { ...ok, resendable: { ok: false } }, true).fix).toBe("link_senha");
    expect(settle(link, app, null, true)).toMatchObject(nada);
  });

  it("conserto sem mensagem não é aprovável", () => {
    const out = settle({ ...raw, resultado: "nada_errado", resposta: " " }, app, ok, false);
    expect(out).toMatchObject({ result: "nada_errado", draft: null, fix: null });
  });

  it.each([
    "O plano custa R$ 39,90.",
    "São r$39 por mês.",
    "Foram 40 reais.",
    "Quarenta reais voltam.",
    "Faltam 50 centavos.",
    "Cobramos BRL 39.",
    "Deu 1 real de diferença.",
  ])("resposta com valor (%s) vira só da equipe", (resposta) => {
    expect(settle({ ...raw, resposta }, app, ok, true)).toEqual({ result: "so_equipe", cause: raw.causa, draft: null, fix: null });
  });

  it("horário e quantidade não são valor", () => {
    const resposta = "São 2 confirmações, a partir das 14h. O problema é real.";
    expect(settle({ ...raw, resposta }, app, ok, false).draft).toBe(resposta);
  });

  it("travessão vira vírgula na causa e na resposta; intervalo vira hífen", () => {
    const out = settle(
      { ...raw, causa: "Falhou — sem conexão — ontem.", resposta: "— Abra Ajustes, — depois WhatsApp, das 9–18h." },
      app,
      ok,
      false,
    );
    expect(out.cause).toBe("Falhou, sem conexão, ontem.");
    expect(out.draft).toBe("- Abra Ajustes, depois WhatsApp, das 9-18h.");
  });

  it.each([
    ["das 9h–18h", "das 9h-18h"],
    ["das 9h — 18h", "das 9h-18h"],
    ["14h30 – 15h", "14h30-15h"],
    ["de 2 — 3 dias", "de 2-3 dias"],
    ["de 10% – 20%", "de 10%-20%"],
    ["de seg–sex", "de seg-sex"],
    ["plano A—B", "plano A-B"],
    ["de seg a sex — sem pausa", "de seg a sex, sem pausa"],
    ["são 2 — depois feche", "são 2, depois feche"],
  ])("faixa continua faixa (%s)", (resposta, esperado) => {
    expect(settle({ ...raw, resposta }, app, ok, false).draft).toBe(esperado);
  });

  it("nada_errado com conferência que falhou avisa na causa", () => {
    const f: Findings = { ...ok, google: { ok: false } };
    const out = settle({ ...raw, resultado: "nada_errado", conserto: null }, app, f, false);
    expect(out.cause).toBe(`Não consegui conferir tudo. ${raw.causa}`);
    expect(out.draft).toBe(raw.resposta);
  });

  it("conserto negado com conferência que falhou também avisa", () => {
    expect(settle(raw, app, { ...ok, whatsapp: { ok: false } }, false).cause).toMatch(/^Não consegui conferir tudo\. /);
  });

  it("com tudo conferido, nada_errado não ganha aviso", () => {
    expect(settle({ ...raw, resultado: "nada_errado", conserto: null }, app, ok, false).cause).toBe(raw.causa);
  });

  it("corta a causa em 300, contando o aviso, e a resposta em 900", () => {
    const long = { ...raw, resultado: "nada_errado" as const, conserto: null, causa: "a".repeat(400), resposta: "b".repeat(1000) };
    const out = settle(long, app, { ...ok, google: { ok: false } }, false);
    expect(out.cause).toHaveLength(300);
    expect(out.cause.startsWith("Não consegui conferir tudo. aaa")).toBe(true);
    expect(out.draft).toHaveLength(900);
  });

  it("o corte não parte um endereço no meio", () => {
    const resposta = `${"a ".repeat(440)}https://app.bubbly.app.br/ajustes/whatsapp`;
    expect(settle({ ...raw, conserto: null, resposta }, app, ok, false).draft).toBe("a ".repeat(440).trim());
  });

  it.each(["so_equipe", "nada_errado"] as const)("resposta vazia passa em %s", (resultado) => {
    expect(settle({ ...raw, resultado, resposta: "  ", conserto: null }, app, ok, false).draft).toBeNull();
  });

  it.each(["resolvido", "falta_dado", "defeito"] as const)("resposta vazia é erro em %s", (resultado) => {
    expect(() => settle({ ...raw, resultado, resposta: " ", conserto: null }, app, ok, false)).toThrow("diagnosis_without_reply");
  });
});
