import { describe, expect, it } from "vitest";
import { congratsText, firstName, formatBirthday } from "@/features/clients/birthday-text";
import { maskBirthday } from "@/features/clients/ContactFields";

describe("textos de aniversário", () => {
  it("parabéns pronto para a dona editar", () => {
    expect(congratsText("Ana", "Estúdio X")).toBe(
      "Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio X deseja um dia lindo.",
    );
    expect(congratsText("Ana Souza", "Estúdio X")).toContain("Feliz aniversário, Ana!");
  });
  it("formata dd/mm com zero à esquerda", () => {
    expect(formatBirthday({ day: 5, month: 3 })).toBe("05/03");
    expect(firstName("  Bia  Lima ")).toBe("Bia");
  });
  it("máscara do campo vira dd/mm enquanto digita", () => {
    expect(maskBirthday("0")).toBe("0");
    expect(maskBirthday("05")).toBe("05");
    expect(maskBirthday("053")).toBe("05/3");
    expect(maskBirthday("05/03")).toBe("05/03");
    expect(maskBirthday("050399")).toBe("05/03");
  });
});
