import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import plans from "@/features/billing/plans.json";
import { gerar, lf, PAGINAS } from "../../scripts/site-paginas.mjs";

const saida: Map<string, string> = gerar();

it("os arquivos do repositório estão iguais ao gerado", () => {
  for (const [f, conteudo] of saida) expect(lf(readFileSync(f, "utf8")), f).toBe(conteudo);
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

it("são nove páginas", () => {
  expect((PAGINAS as { slug: string }[]).map((p) => p.slug).sort()).toEqual([
    "agendamento-online", "cabelo", "cilios-e-sobrancelhas", "equipes", "estetica",
    "financeiro-e-estoque", "lembretes-whatsapp", "sinal-e-pacotes", "unhas",
  ]);
});

it("nenhum link interno quebrado", () => {
  for (const [f, html] of saida)
    if (f.endsWith(".html"))
      for (const m of html.matchAll(/href="\/([a-z0-9-]*)(?:#[^"]*)?"/g))
        expect(existsSync(`site/public/${m[1] || "index"}.html`), `${f} -> /${m[1]}`).toBe(true);
});

it("o sitemap tem as novas e as quatro atuais", () => {
  const s = saida.get("site/public/sitemap.xml")!;
  for (const p of ["", "barbearia", "privacidade", "termos", ...(PAGINAS as { slug: string }[]).map((x) => x.slug)])
    expect(s).toContain(`<loc>https://bubbly.app.br/${p}</loc>`);
});

it("Equipes não vende o que não está à venda", () => {
  const doc = new DOMParser().parseFromString(saida.get("site/public/equipes.html")!, "text/html");
  const hero = doc.querySelector("main > section")!;
  expect(plans.plans.filter((p) => p.id.startsWith("empresa")).every((p) => !p.available)).toBe(true);
  expect(hero.textContent).toContain("Em breve");
  expect(hero.querySelector('a[href^="https://wa.me/5512992184940"]')).not.toBeNull();
  expect(hero.querySelector('a[href*="login"]')).toBeNull();
});

it("as páginas de função têm o celular fixo com um passo por tela", () => {
  const doc = new DOMParser().parseFromString(saida.get("site/public/lembretes-whatsapp.html")!, "text/html");
  expect(doc.querySelectorAll(".stp").length).toBe(4);
  expect(doc.querySelectorAll(".pin .sc1").length).toBe(4);
  expect(doc.querySelectorAll(".pin .sc1.on").length).toBe(1);
});

it("nenhum texto promete o que o app não faz (ver promessas-conferidas.md)", () => {
  const todo = [...saida].filter(([f]) => f.endsWith(".html") && !/\/(index|barbearia)\.html$/.test(f)).map(([, h]) => h).join("\n");
  for (const re of [/Nenhuma mensagem automática sai de madrugada/, /Das 21h às 6h, nada é enviado/, /Resumo da semana/, /Fibra só entra na agenda com sinal/, /avisa quem está/i, /<span>4<\/span><span>8<\/span><span>1<\/span><span class="on">7<\/span>/])
    expect(todo).not.toMatch(re);
});

it("o dia de cada profissão entra pela noite, com os horários em ordem", () => {
  for (const slug of ["unhas", "cabelo", "cilios-e-sobrancelhas", "estetica", "barbearia"]) {
    const doc = new DOMParser().parseFromString(saida.get(`site/public/${slug}.html`)!, "text/html");
    const horas = [...doc.querySelectorAll(".hs .mo time")].map((t) => t.textContent!);
    expect(horas, slug).toEqual([...horas].sort());
    expect(doc.querySelectorAll(".hs .mo.noite").length, slug).toBeGreaterThanOrEqual(2);
  }
});

it("as peças do céu não herdam estilo das páginas (a folha ao vento já virou folha de caderno)", () => {
  const ceu = readFileSync("site/public/js/ceu.js", "utf8");
  const css = readFileSync("site/public/css/paginas.css", "utf8");
  const classes = new Set([...ceu.matchAll(/class="([a-z-]+)"/g)].map((m) => m[1]));
  expect(classes.size).toBeGreaterThan(5);
  for (const c of classes) expect(css, c).not.toMatch(new RegExp(`\\.${c}(?![\\w-])`));
});
