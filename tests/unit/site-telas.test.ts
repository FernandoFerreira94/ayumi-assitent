import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const paginas = readdirSync("site/public").filter((f) => f.endsWith(".html"));
const ler = (f: string) => new DOMParser().parseFromString(readFileSync(`site/public/${f}`, "utf8"), "text/html");

describe.each(paginas)("%s: imagens e celulares", (f) => {
  const doc = ler(f);
  it("toda imagem existe e tem alt, largura e altura", () => {
    for (const img of doc.querySelectorAll("img")) {
      const src = img.getAttribute("src")!;
      expect(existsSync(`site/public${src.split("?")[0].replace(/^(?!\/)/, "/")}`), src).toBe(true);
      for (const a of ["alt", "width", "height"]) expect(img.getAttribute(a), `${src} sem ${a}`).not.toBeNull();
    }
  });
  it("o comparador de arrastar não existe mais", () => {
    expect(doc.querySelectorAll('input[type="range"], .pg .cs, .pg .appx').length).toBe(0);
  });
});

it("cada cartão da rotina mostra uma captura do tema da página, com descrição", () => {
  for (const [pagina, tema] of [["unhas", "franja"], ["cabelo", "cachos"], ["cilios-e-sobrancelhas", "gatinho"], ["estetica", "rabo"]]) {
    const imgs = [...ler(`${pagina}.html`).querySelectorAll(".sk .card img")];
    expect(imgs.length, pagina).toBe(4);
    for (const i of imgs) {
      expect(i.getAttribute("src")).toContain(`/img/app/${tema}/`);
      expect(i.getAttribute("alt")!.length).toBeGreaterThan(20);
    }
  }
});

it("os passos das funções mostram o app, e a conversa do cliente é desenhada", () => {
  const passos = [...ler("lembretes-whatsapp.html").querySelectorAll(".stp")];
  expect(passos.map((p) => p.querySelector("img")?.getAttribute("src") ?? "zap")).toEqual(["/img/app/bolha/mensagem.webp", "zap", "zap", "/img/app/bolha/confirmacoes.webp"]);
});

it("o celular do antes e depois passa as telas do tema, começando pelo painel", () => {
  for (const [pagina, tema] of [["unhas", "franja"], ["cabelo", "cachos"], ["cilios-e-sobrancelhas", "gatinho"], ["estetica", "rabo"], ["barbearia", "topete"]]) {
    const telas = [...ler(`${pagina}.html`).querySelectorAll(".cmpx .carro .fone-t")];
    expect(telas.map((t) => t.getAttribute("data-nome")), pagina).toEqual(["Painel", "Agenda", "Clientes", "Financeiro", "Estoque", "Seu link"]);
    expect(telas[0].querySelector("img")!.getAttribute("src")).toBe(`/img/app/${tema}/painel.webp`);
  }
});
