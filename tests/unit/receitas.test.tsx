import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import { MASCOTS, type MascotKind } from "@/components/brand/mascots";

const NOVOS_MOODS: MascotMood[] = ["sono", "dormindo", "estrela", "amor", "riso", "tonto", "orgulho", "relax", "curioso"];
const MOODS: MascotMood[] = [...NOVOS_MOODS, "neutral", "happy", "wink", "worried", "alert", "thinking", "focused", "sad"];

// useId varia entre renderizações
const svg = (kind: MascotKind, p: Partial<React.ComponentProps<typeof Mascot>> = {}) => {
  const { container, unmount } = render(<Mascot kind={kind} size={80} season={null} {...p} />);
  // tira os ids para comparar o desenho
  const html = container.innerHTML.replace(/(id="|url\(#)[^")]*?(?=[a-z0-9]{0,3}["\)])/g, "$1");
  unmount();
  return html.replace(/[«:_]r[0-9a-z]+[»:_]/g, "");
};

describe("rosto por receita", () => {
  it.each(MASCOTS.map((m) => m.id))("%s: desenha todos os humores, sem buraco e diferentes do neutro", (kind) => {
    const neutro = svg(kind);
    for (const mood of MOODS) {
      const html = svg(kind, { mood });
      expect(html).not.toMatch(/undefined|NaN/);
      if (mood !== "neutral") expect(html, mood).not.toBe(neutro);
    }
  });
});

describe("vale para todas as contas", () => {
  it("o rosto e os humores novos não dependem da chave", () => {
    expect(svg("caramelo", { mood: "estrela" })).not.toBe(svg("caramelo", { mood: "happy" }));
    expect(renderToStaticMarkup(<Mascot kind="caramelo" season={null} />)).not.toContain("M249.7 293.05");
  });
});

describe("objeto", () => {
  const cafe = 'translate(338 338)';
  it("aparece a partir de 40 px", () => {
    expect(svg("bolha", { objeto: "cafe" })).toContain(cafe);
    expect(svg("bolha", { objeto: "cafe", size: 34 })).not.toContain(cafe);
  });
});

it("o servidor não quebra com os novos", () => {
  expect(renderToStaticMarkup(<Mascot kind="pompom" mood="dormindo" season={null} />)).toContain("<svg");
});
