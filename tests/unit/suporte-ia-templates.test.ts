import { describe, expect, it } from "vitest";
import { PLANS_BOLHA } from "@/features/bolha/knowledge";
import { TEMPLATE_IDS, isTemplateId, renderTemplate } from "@/features/suporte-ia/templates";

describe("renderTemplate", () => {
    it("preenche o nome e nenhum template usa o nome Bolha", () => {
        expect(renderTemplate("teste_acaba_amanha", { nome: "Carla" })).toContain("Carla");
        for (const id of TEMPLATE_IDS) expect(renderTemplate(id, {})).not.toMatch(/bolha|assistente virtual|mande parar/i);
    });

    it("campo ausente some sem deixar chave", () => {
        for (const id of TEMPLATE_IDS) {
            expect(renderTemplate(id, {})).not.toMatch(/[{}]/);
        }
    });

    it("qual_estudio traz as opções", () => {
        const text = renderTemplate("qual_estudio", { opcoes: "Bella ou Espaço Lu" });
        expect(text).toContain("Bella");
        expect(text).toContain("Espaço Lu");
    });

    it("nenhum template cita o Fernando e todos cabem em 600 caracteres", () => {
        for (const id of TEMPLATE_IDS) {
            const text = renderTemplate(id, { nome: "Carla", opcoes: "Bella ou Espaço Lu", email: "a@b.com" });
            expect(text).not.toMatch(/fernando/i);
            expect(text.length).toBeLessThanOrEqual(600);
        }
    });

    it("corta campos em 60 caracteres e remove quebras de linha", () => {
        const text = renderTemplate("teste_acaba_amanha", { nome: `${"a".repeat(100)}\nlinha` });
        expect(text).not.toContain("a".repeat(61));
        expect(text).not.toContain("linha");
        expect(text.split("\n").length).toBe(renderTemplate("teste_acaba_amanha", {}).split("\n").length);
    });

    it("teste_gratis usa o link de cadastro da Bolha", () => {
        expect(renderTemplate("teste_gratis", {})).toContain(PLANS_BOLHA.signupUrl);
    });

    it("todo template tem texto e termina com próximo passo (não vazio)", () => {
        for (const id of TEMPLATE_IDS) expect(renderTemplate(id, {}).trim().length).toBeGreaterThan(20);
    });
});

describe("isTemplateId", () => {
    it("aceita ids válidos e rejeita o resto", () => {
        expect(isTemplateId("teste_acaba_amanha")).toBe(true);
        expect(isTemplateId("x")).toBe(false);
        expect(isTemplateId(null)).toBe(false);
        expect(isTemplateId(42)).toBe(false);
    });
});
