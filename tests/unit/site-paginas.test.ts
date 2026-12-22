import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gerar, PAGINAS } from "../../scripts/site-paginas.mjs";

const saida: Map<string, string> = gerar();

it("os arquivos do repositório estão iguais ao gerado", () => {
  for (const [f, conteudo] of saida) expect(readFileSync(f, "utf8"), f).toBe(conteudo);
});

describe.each((PAGINAS as { slug: string }[]).map((p) => p.slug))("/%s", (slug) => {
  const doc = new DOMParser().parseFromString(saida.get(`site/public/${slug}.html`)!, "text/html");
  const attr = (q: string, a: string) => doc.querySelector(q)!.getAttribute(a)!;
  it("tem um h1, título, descrição e endereço próprios", () => {
    expect(doc.querySelectorAll("h1").length).toBe(1);
    expect(doc.title.length).toBeLessThanOrEqual(60);
    expect(attr("meta[name=description]", "content").length).toBeLessThanOrEqual(155);
    expect(attr("link[rel=canonical]", "href")).toBe(`https://bubbly.app.br/${slug}`);
  });
  it("todo lugar 3D tem o mascote desenhado dentro", () => {
    const lugares = [...doc.querySelectorAll("[data-p3],[data-s3],[data-r3]")];
    expect(lugares.length).toBeGreaterThan(0);
    for (const l of lugares) expect(l.querySelector("svg")).not.toBeNull();
  });
  it("ids não se repetem", () => {
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("não sobra nada da prancha", () => {
    expect(doc.body.innerHTML).not.toMatch(/data-demo|Etiquetas|Proposta|href="#\//);
  });
  it("um selo da Play, no rodapé, e o rodapé leva ao início", () => {
    expect(doc.querySelectorAll("a.play").length).toBe(1);
    expect(doc.querySelectorAll("footer a.play").length).toBe(1);
    expect(doc.querySelectorAll('footer a[href^="#"]').length).toBe(0);
  });
});

it("títulos e descrições não se repetem", () => {
  const html = (PAGINAS as { slug: string }[]).map((p) => saida.get(`site/public/${p.slug}.html`)!);
  for (const re of [/<title>(.*?)<\/title>/, /name="description" content="(.*?)"/])
    expect(new Set(html.map((h) => h.match(re)![1])).size).toBe(html.length);
});
