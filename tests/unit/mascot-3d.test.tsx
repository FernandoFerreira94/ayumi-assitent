import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Mascot } from "@/components/brand/Mascot";
import { AppIconArt } from "@/components/brand/AppIconArt";
import { MASCOTS } from "@/components/brand/mascots";

const render = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("mascote em 3D", () => {
  it("renderiza sombra interna e olhos de vidro em 120 px", () => {
    const html = render(<Mascot size={120} kind="bolha" season={null} />);
    const id = /id="([^"]+)i"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain("feComposite");
    expect(html).toContain(`url(#${id}e)`);
  });

  it("sem filtro abaixo de 40 px", () => {
    expect(render(<Mascot size={30} season={null} />)).not.toContain("filter=");
  });

  it("flat desliga o filtro", () => {
    expect(render(<Mascot size={120} season={null} flat />)).not.toContain("filter=");
  });

  it("sombra tinge com o tema do mascote", () => {
    expect(render(<Mascot size={120} kind="mia" season={null} />)).toContain('flood-color:var(--m-rim-0');
  });

  it("dois mascotes na mesma tela não repetem ids de filtro", () => {
    const html = render(
      <>
        <Mascot size={120} season={null} />
        <Mascot size={120} season={null} />
      </>,
    );
    const ids = [...html.matchAll(/<filter id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("os outros corpos também ganham volume", () => {
    expect(render(<Mascot size={120} kind="dino" season={null} />)).toContain("feComposite");
  });
});

describe("Topete", () => {
  it("topete tem fio dourado", () => {
    expect(render(<Mascot size={120} kind="topete" season={null} />)).toContain("#E8B931");
    expect(render(<Mascot size={120} kind="barba" season={null} />)).not.toContain("#E8B931");
  });
});

describe("bochecha", () => {
  // As duas bochechas são os únicos círculos cx=172/308 preenchidos com o degradê `${id}c`
  const cheeks = (kind: (typeof MASCOTS)[number]["id"]) => {
    const html = render(<Mascot size={120} kind={kind} season={null} />);
    return /<circle cx="(172|308)" cy="296" r="24" fill="url\(#[^"]+c\)"/.test(html);
  };

  it("masculinos sem bochecha", () => {
    const masc = MASCOTS.filter((m) => m.group === "masculino");
    expect(masc).toHaveLength(10);
    for (const m of masc) expect(cheeks(m.id), m.id).toBe(false);
  });

  it("Bolha, feminino e animais continuam com bochecha", () => {
    const proprias = ["capivara", "papagaio"]; // desenham o rosto inteiro no corpo
    for (const m of MASCOTS.filter((m) => m.group !== "masculino" && !proprias.includes(m.id)))
      expect(cheeks(m.id), m.id).toBe(true);
    expect(render(<Mascot size={120} kind="capivara" season={null} />)).toContain("var(--m-cheek");
  });
});

describe("AppIconArt", () => {
  it("Bolha: fundo branco e enquadramento Espiando", () => {
    const html = render(<AppIconArt kind="bolha" size={512} />);
    expect(html).toContain('fill="#fff"');
    expect(html).toContain("rotate(-16");
    expect(html).not.toContain("#E8B931");
  });

  it("Topete: fio dourado e enquadramento próprio", () => {
    const html = render(<AppIconArt kind="topete" size={512} />);
    expect(html).toContain("#E8B931");
    expect(html).toContain("rotate(-14");
  });

  it("safe encolhe o enquadramento para caber no círculo do maskable", () => {
    expect(render(<AppIconArt kind="bolha" size={512} safe />)).toContain("scale(0.8)");
    expect(render(<AppIconArt kind="bolha" size={512} />)).not.toContain("scale(0.8)");
  });

  it("sem bochecha no Topete e sem data comemorativa", () => {
    expect(render(<AppIconArt kind="topete" size={512} />)).not.toMatch(/<circle cx="172" cy="296"/);
  });
});
