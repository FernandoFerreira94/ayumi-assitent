import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import { MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { setGlassPreview } from "@/features/glass/useGlass";

const NOVOS_MOODS: MascotMood[] = ["sono", "dormindo", "estrela", "amor", "riso", "tonto", "orgulho", "relax", "curioso"];
const MOODS: MascotMood[] = [...NOVOS_MOODS, "neutral", "happy", "wink", "worried", "alert", "thinking", "focused", "sad"];

// render no DOM (e não no servidor): no servidor a chave da prévia é sempre false
const svg = (kind: MascotKind, p: Partial<React.ComponentProps<typeof Mascot>> = {}) => {
  const { container, unmount } = render(<Mascot kind={kind} size={80} season={null} {...p} />);
  // useId varia entre renderizações: tira os ids para comparar o desenho
  const html = container.innerHTML.replace(/(id="|url\(#)[^")]*?(?=[a-z0-9]{0,3}["\)])/g, "$1");
  unmount();
  return html.replace(/[«:_]r[0-9a-z]+[»:_]/g, "");
};

afterEach(() => setGlassPreview(false));

describe("rosto por receita (conta da prévia)", () => {
  it.each(MASCOTS.map((m) => m.id))("%s: desenha todos os humores, sem buraco e diferentes do neutro", (kind) => {
    setGlassPreview(true);
    const neutro = svg(kind);
    for (const mood of MOODS) {
      const html = svg(kind, { mood });
      expect(html).not.toMatch(/undefined|NaN/);
      if (mood !== "neutral") expect(html, mood).not.toBe(neutro);
    }
  });
});

describe("conta fora da prévia", () => {
  it("humor novo vira a expressão atual equivalente", () => {
    expect(svg("caramelo", { mood: "estrela" })).toBe(svg("caramelo", { mood: "happy" }));
    expect(svg("bolha", { mood: "tonto" })).toBe(svg("bolha", { mood: "worried" }));
  });
  it("o rosto novo só aparece na prévia", () => {
    const antes = svg("caramelo");
    setGlassPreview(true);
    expect(svg("caramelo")).not.toBe(antes);
  });
  it("mascote novo já salvo é desenhado com a receita em qualquer conta", () => {
    expect(svg("flor")).not.toContain("M249.7 293.05");
  });
});

describe("objeto", () => {
  const cafe = 'translate(338 338)';
  it("aparece a partir de 40 px e só na prévia", () => {
    expect(svg("bolha", { objeto: "cafe" })).not.toContain(cafe);
    setGlassPreview(true);
    expect(svg("bolha", { objeto: "cafe" })).toContain(cafe);
    expect(svg("bolha", { objeto: "cafe", size: 34 })).not.toContain(cafe);
  });
});

it("o servidor não quebra com os novos", () => {
  expect(renderToStaticMarkup(<Mascot kind="pompom" mood="dormindo" season={null} />)).toContain("<svg");
});
