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

  it("codigo: modelo de autenticação, com o texto fixo da Meta, validade e botão de copiar", () => {
    expect(templatePayload("codigo")).toEqual({
      name: "bubbly_codigo",
      language: "pt_BR",
      category: "AUTHENTICATION",
      components: [
        { type: "BODY", add_security_recommendation: true },
        { type: "FOOTER", code_expiration_minutes: 10 },
        { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copiar código" }] },
      ],
    });
  });
});
