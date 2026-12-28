import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const tsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsx(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : [],
  );

/**
 * No vidro, o `<Botao>` sem `btn-tint` nem `acao` ganha corpo claro: fundo `bg-primary` some e o texto branco
 * fica ilegível.
 */
describe("Botao com texto sobre a cor principal", () => {
  it("sempre pede o botão de ação (btn-tint ou acao)", () => {
    const errados = tsx("src").flatMap((file) =>
      (readFileSync(file, "utf8").match(/<Botao(?:Link)?\b[\s\S]*?<\/Botao(?:Link)?>/g) ?? [])
        .map((bloco) => bloco.slice(0, bloco.search(/[^=]>\s*\n/) + 2))
        .filter((abre) => /\btext-on-primary\b/.test(abre) && !/\bbtn-tint\b|\sacao\b/.test(abre))
        .map(() => file),
    );
    expect(errados).toEqual([]);
  });
});
