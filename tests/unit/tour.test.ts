import { describe, expect, it } from "vitest";
import { TOUR_STEPS, unionBox } from "@/features/tour/steps";

describe("unionBox", () => {
  it("cobre todos os retângulos com folga", () => {
    const b = unionBox(
      [
        { top: 100, left: 20, width: 48, height: 48 },
        { top: 40, left: 120, width: 48, height: 48 },
      ],
      8,
    );
    expect(b).toEqual({ top: 32, left: 12, width: 164, height: 124 });
  });

  it("ignora o que não está na tela e devolve null sem nada visível", () => {
    expect(unionBox([{ top: 0, left: 0, width: 0, height: 0 }])).toBeNull();
    expect(unionBox([])).toBeNull();
  });
});

describe("TOUR_STEPS", () => {
  it("tem só 2 balões: o + com as abas e onde fica Ajustes (o peso ficou na entrada de primeiro acesso)", () => {
    expect(TOUR_STEPS.map((s) => s.title)).toEqual(["Tudo começa aqui", "O resto fica em Ajustes"]);
    expect(TOUR_STEPS[1].text).toMatch(/conectar o WhatsApp/);
  });

  it("fica na tela onde a pessoa está e todo passo tem destaque no celular e no desktop", () => {
    for (const s of TOUR_STEPS) {
      expect(s.path).toBeUndefined();
      expect(s.target).toBeTruthy();
    }
    expect(TOUR_STEPS[0].target).toContain(".tabbar");
    expect(TOUR_STEPS[0].target).toContain('[data-tour="sidenav"]');
    expect(TOUR_STEPS[1].target).toContain("Abrir menu");
  });
});
