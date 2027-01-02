import { describe, expect, it } from "vitest";
import { navFor } from "@/components/nav/nav-items";
import { ABAS, CIRCULOS } from "@/features/duet/rumo";
import { telaDe } from "@/features/duet/telas";
import { ROLES } from "@/features/team/permissions";

const rotas = [...ABAS, ...CIRCULOS, "/perfil", ...navFor("owner", 2, true).flatMap((g) => g.items.map((i) => i.href))];

describe("o que cada tela pergunta", () => {
  it.each(rotas)("%s tem pergunta curta e poucas sugestões", (rota) => {
    const t = telaDe(rota, "owner");
    expect(t.campo.length).toBeGreaterThan(0);
    expect(t.campo.length).toBeLessThanOrEqual(24);
    expect(t.dicas.length).toBeLessThanOrEqual(4);
    expect([t.campo, t.fala ?? "", ...t.dicas].join()).not.toContain("—");
  });
  it("só o responsável recebe sugestão de dinheiro do salão", () => {
    for (const papel of ROLES.filter((r) => r !== "owner"))
      for (const rota of rotas) {
        const t = telaDe(rota, papel);
        expect([t.campo, ...t.dicas].filter((d) => /entrou|lucro|sobrou|gastei|despesa/i.test(d))).toEqual([]);
      }
  });
  it("rota sem texto próprio", () => {
    expect(telaDe("/qualquer", "owner").campo).toBe("Fale com a Bubbly");
  });
});
