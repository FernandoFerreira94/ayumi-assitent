import { describe, expect, it } from "vitest";
import { TEMPLATE_VARS, type TemplateKey } from "@/features/messaging/notice";
import {
  TEMPLATES,
  UTILITY_KEYS,
  isSendable,
  keyOfTemplate,
  renderTemplate,
  templateName,
} from "@/features/messaging/templates";

const keys = Object.keys(TEMPLATE_VARS) as TemplateKey[];
const positions = (body: string) => [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));

describe("catálogo de modelos da Meta", () => {
  it.each(keys)("%s: posições, exemplos e variáveis batem", (k) => {
    const { body, example } = TEMPLATES[k];
    expect(positions(body)).toEqual(TEMPLATE_VARS[k].map((_, i) => i + 1));
    expect(example).toHaveLength(TEMPLATE_VARS[k].length);
    // A Meta recusa modelo que começa ou termina com variável
    // No de autenticação o texto é fixo da própria Meta e começa pelo código
    if (TEMPLATES[k].category !== "AUTHENTICATION") expect(body).not.toMatch(/^\{\{|\}\}$/);
    expect(keyOfTemplate(templateName(k))).toBe(k);
  });

  it("só reconhece nome com o prefixo do Bubbly", () => {
    expect(keyOfTemplate("lembrete")).toBeNull();
    expect(keyOfTemplate("bubbly_outro")).toBeNull();
    expect(keyOfTemplate("bubbly_toString")).toBeNull();
  });

  it("nove modelos de utilidade; aniversário é marketing", () => {
    expect(UTILITY_KEYS).toHaveLength(9);
    expect(TEMPLATES.aniversario.category).toBe("MARKETING");
    expect(UTILITY_KEYS).not.toContain("aniversario");
  });

  it("o código do agendamento é de autenticação e fica fora dos avisos de utilidade", () => {
    expect(TEMPLATES.codigo.category).toBe("AUTHENTICATION");
    expect(UTILITY_KEYS).not.toContain("codigo");
    expect(isSendable("codigo", { status: "APPROVED", category: "AUTHENTICATION" })).toBe(true);
    expect(isSendable("codigo", { status: "APPROVED", category: "UTILITY" })).toBe(false);
  });

  it("preenche o texto na ordem das variáveis", () => {
    expect(renderTemplate("pagamento_recebido", { nome: "Ana", valor: "R$ 30,00" })).toBe(
      "Olá, Ana. Recebemos seu pagamento de R$ 30,00. Obrigado!",
    );
  });
});

describe("isSendable", () => {
  it("só aprovado na categoria esperada", () => {
    expect(isSendable("lembrete", { status: "APPROVED", category: "UTILITY" })).toBe(true);
    expect(isSendable("aniversario", { status: "APPROVED", category: "MARKETING" })).toBe(true);
  });
  it.each([
    undefined,
    { status: "PENDING", category: "UTILITY" },
    { status: "PAUSED", category: "UTILITY" },
    { status: "APPROVED", category: "MARKETING" }, // reclassificado pela Meta: passaria a custar mais
    { status: "APPROVED", category: null },
  ])("não envia %o", (row) => {
    expect(isSendable("lembrete", row)).toBe(false);
  });
});
