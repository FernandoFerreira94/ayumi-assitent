import { describe, expect, it } from "vitest";
import { proColor } from "@/features/team/colors";

describe("cor da profissional", () => {
  it("usa a cor salva; sem cor válida, segue a posição e repete depois da sexta", () => {
    expect(proColor("rosa", 0)).toBe("rosa");
    expect(proColor(null, 0)).toBe("lav");
    expect(proColor("xpto", 2)).toBe("verde");
    expect(proColor(null, 6)).toBe("lav");
  });
});
