import { describe, expect, it } from "vitest";
import { templatePayload } from "@/features/messaging/meta-templates";
import { TEMPLATES } from "@/features/messaging/templates";

describe("templatePayload", () => {
  it("lembrete leva corpo, exemplos e os três botões, sem allow_category_change", () => {
    expect(templatePayload("lembrete")).toEqual({
      name: "bubbly_lembrete",
      language: "pt_BR",
      category: "UTILITY",
      parameter_format: "POSITIONAL",
      components: [
        { type: "BODY", text: TEMPLATES.lembrete.body, example: { body_text: [[...TEMPLATES.lembrete.example]] } },
        { type: "BUTTONS", buttons: ["Confirmar", "Remarcar", "Cancelar"].map((text) => ({ type: "QUICK_REPLY", text })) },
      ],
    });
    expect(TEMPLATES.lembrete.example).toHaveLength(5);
  });
});
