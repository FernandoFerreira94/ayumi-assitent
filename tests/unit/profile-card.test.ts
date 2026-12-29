import { describe, expect, it } from "vitest";
import { segmentsLine } from "@/features/salon/profile-card";

describe("segmentos no cartão de visita", () => {
  it("junta os nomes curtos, sem o que vem entre parênteses ou depois da barra", () => {
    expect(segmentsLine([])).toBe("");
    expect(segmentsLine(["nail_designer"])).toBe("Nail designer");
    expect(segmentsLine(["nail_designer", "designer_sobrancelhas"])).toBe("Nail designer e designer de sobrancelhas");
    expect(segmentsLine(["cabeleireiro", "colorista", "maquiador", "barbeiro", "depilacao"])).toBe(
      "Cabeleireiro(a), colorista, maquiador(a) e mais 2",
    );
  });
});
