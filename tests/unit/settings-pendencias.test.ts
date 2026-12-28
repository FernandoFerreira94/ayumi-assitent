import { describe, expect, it } from "vitest";
import { estadoDaLinha, pendencias } from "@/features/settings/pendencias";
import { abaDe } from "@/features/settings/sections";
import type { SettingsLine } from "@/features/settings/summary";

const warn = (label: string) => ({ tone: "warn" as const, label });

describe("o que falta em Ajustes", () => {
  it.each([
    ["whatsapp", "Desconectado", "Conectar"],
    ["notificacoes", "Desligada", "Ligar"],
    ["notificacoes", "Bloqueada", "Ver"],
    ["notificacoes", "Sem localização", "Ver"],
  ] as const)("%s %s pede %s", (section, label, action) => {
    expect(pendencias([{ section, status: "x", badge: warn(label) }])).toEqual([{ section, text: label, action }]);
  });

  it("verificando, ligado e opcional desligado não contam", () => {
    expect(
      pendencias([
        { section: "notificacoes", status: "Verificando este aparelho…" },
        { section: "whatsapp", status: "x", badge: { tone: "ok", label: "Conectado" } },
        { section: "calendarios", status: "x", badge: { tone: "off", label: "Não conectado" } },
      ]),
    ).toEqual([]);
  });

  it("cobrança recusada e resposta nova levam à tela", () => {
    expect(
      pendencias([
        { section: "plano", status: "Individual · Cobrança recusada", todo: "Cobrança recusada" },
        { section: "suporte", status: "Novidade no seu chamado", todo: "2 novas" },
      ]),
    ).toEqual([
      { section: "plano", text: "Cobrança recusada", action: "Resolver", href: "/ajustes/plano" },
      { section: "suporte", text: "2 novas", action: "Ver", href: "/ajustes/suporte" },
    ]);
  });

  it("cada linha mostra um estado só", () => {
    const l = (section: SettingsLine["section"], status: string, label?: string): SettingsLine => ({
      section,
      status,
      badge: label ? { tone: "ok", label } : undefined,
    });
    expect(estadoDaLinha(l("whatsapp", "Confirmações e avisos saindo", "Conectado"))).toBe("Conectado");
    expect(estadoDaLinha(l("calendarios", "Google conectado", "Conectado"))).toBe("Google conectado");
    expect(estadoDaLinha({ section: "calendarios", status: "x", badge: { tone: "off", label: "Não conectado" } })).toBe("Não conectado");
    expect(estadoDaLinha(l("expediente", "Seg a Sex"))).toBe("Seg a Sex");
  });

  it("aba desconhecida ou que a pessoa não vê cai na primeira", () => {
    expect(abaDe("atendimento", ["conexoes", "atendimento", "conta"])).toBe("atendimento");
    expect(abaDe("x", ["conexoes", "conta"])).toBe("conexoes");
    expect(abaDe("atendimento", ["conexoes", "conta"])).toBe("conexoes");
    expect(abaDe(null, ["atendimento", "conta"])).toBe("atendimento");
  });
});
