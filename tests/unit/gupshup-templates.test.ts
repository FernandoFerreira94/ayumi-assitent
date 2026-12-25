import { describe, expect, it } from "vitest";
import { gupshupTemplateForm } from "@/features/messaging/gupshup-templates";
import { TEMPLATES } from "@/features/messaging/templates";

describe("gupshupTemplateForm", () => {
  it("lembrete: formulário completo, três botões e exemplo preenchido", () => {
    const form = gupshupTemplateForm("lembrete");
    expect(form).toEqual({
      elementName: "bubbly_lembrete",
      languageCode: "pt_BR",
      category: "UTILITY",
      templateType: "TEXT",
      vertical: "Lembrete",
      content: TEMPLATES.lembrete.body,
      example:
        "Olá, Ana. Lembrete do seu horário: amanhã às 15:00, Manicure, no estabelecimento Estúdio Bela. Você confirma?",
      enableSample: "true",
      allowTemplateCategoryChange: "false",
      buttons: JSON.stringify(["Confirmar", "Remarcar", "Cancelar"].map((text) => ({ type: "QUICK_REPLY", text }))),
    });
    expect(form.example).not.toContain("{{");
  });

  it("sem botões no catálogo, não manda o campo", () => {
    expect(gupshupTemplateForm("cancelamento")).not.toHaveProperty("buttons");
  });

  it("codigo: autenticação com botão de copiar, recomendação de segurança e validade de 10 minutos", () => {
    expect(gupshupTemplateForm("codigo")).toEqual({
      elementName: "bubbly_codigo",
      languageCode: "pt_BR",
      category: "AUTHENTICATION",
      templateType: "TEXT",
      vertical: "Código do agendamento online",
      content: "{{1}} is your verification code.",
      example: "123456 is your verification code.",
      enableSample: "true",
      allowTemplateCategoryChange: "false",
      buttons: JSON.stringify([{ type: "OTP", otp_type: "COPY_CODE", text: "Copiar código" }]),
      addSecurityRecommendation: "true",
      codeExpirationMinutes: "10",
    });
  });
});
