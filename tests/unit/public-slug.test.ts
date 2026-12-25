import { describe, expect, it } from "vitest";
import { normalizeSlug, RESERVED_SLUGS, slugProblem, suggestSlug } from "@/features/public-booking/slug";

describe("endereço curto do agendamento online", () => {
  it("normaliza acento, maiúscula e espaço", () => {
    expect(normalizeSlug("Studio Ána Paula")).toBe("studio-ana-paula");
    expect(normalizeSlug("  --Studio!!  Ana-- ")).toBe("studio-ana");
  });
  it("rejeita formato inválido", () => {
    expect(slugProblem("ab")).toBe("formato");
    expect(slugProblem("-abc")).toBe("formato");
    expect(slugProblem("ab--c")).toBe("formato");
    expect(slugProblem("a".repeat(31))).toBe("formato");
    expect(slugProblem("a".repeat(30))).toBeNull();
  });
  it("rejeita nome reservado", () => {
    expect(slugProblem("admin")).toBe("reservado");
    expect(slugProblem("login")).toBe("reservado");
    // reservados de 1 ou 2 letras já caem no formato; os de 3+ têm de cair em "reservado"
    for (const r of RESERVED_SLUGS.filter((s) => s.length >= 3)) expect(slugProblem(r)).toBe("reservado");
  });
  it("aceita endereço bom", () => {
    expect(slugProblem("studio-ana")).toBeNull();
  });
  it("sugere o endereço pelo nome, cortado em 30 sem hífen no fim", () => {
    expect(suggestSlug("Studio da Maria")).toBe("studio-da-maria");
    expect(suggestSlug("App")).toBeNull();
    expect(suggestSlug("Jo")).toBeNull();
    expect(suggestSlug("Studio de Beleza da Maria Aparecida")).toBe("studio-de-beleza-da-maria-apar");
    expect(suggestSlug("abcdefghijklmnopqrstuvwxyzabc defg")).toBe("abcdefghijklmnopqrstuvwxyzabc");
  });
});
