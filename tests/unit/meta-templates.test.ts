import { describe, expect, it } from "vitest";
import { templatePayload } from "@/features/messaging/meta-templates";
import { TEMPLATES, UTILITY_KEYS } from "@/features/messaging/templates";

describe("templatePayload", () => {
  it("lembrete: corpo com exemplos e três botões de resposta rápida", () => {
    const p = templatePayload("lembrete");
    expect(p).toEqual({
      name: "bubbly_lembrete",
      language: "pt_BR",
      category: "UTILITY",
      parameter_format: "POSITIONAL",
      components: [
        { type: "BODY", text: TEMPLATES.lembrete.body, example: { body_text: [["Ana", "amanhã", "15:00", "Manicure", "Estúdio Bela"]] } },
        {
          type: "BUTTONS",
          buttons: [
            { type: "QUICK_REPLY", text: "Confirmar" },
            { type: "QUICK_REPLY", text: "Remarcar" },
            { type: "QUICK_REPLY", text: "Cancelar" },
          ],
        },
      ],
    });
    expect(p).not.toHaveProperty("allow_category_change");
  });

  it("modelo sem botões só tem o corpo; aniversário é MARKETING", () => {
    expect(templatePayload("cancelamento").components).toHaveLength(1);
    expect(templatePayload("aniversario").category).toBe("MARKETING");
  });

  it("os 9 de utilidade saem como UTILITY", () => {
    for (const k of UTILITY_KEYS) expect(templatePayload(k).category).toBe("UTILITY");
  });
});
