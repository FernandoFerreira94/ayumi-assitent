import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { SELO } from "../../site/src/vidro/selo";

const liga = readFileSync("site/public/js/vidro-liga.js", "utf8");
function abre(busca: string) {
  document.documentElement.className = "";
  document.head.innerHTML = "";
  document.body.innerHTML = '<div id="planos"></div>';
  history.replaceState(null, "", `/${busca}`);
  new Function(liga)();
  return { on: document.documentElement.classList.contains("vidro"), pedidos: [...document.head.children].map((e) => e.getAttribute("src") ?? e.getAttribute("href")) };
}

describe("vidro no site", () => {
  beforeEach(() => localStorage.clear());

  const placa = (tem: boolean) => {
    HTMLCanvasElement.prototype.getContext = (() => (tem ? {} : null)) as never;
  };
  beforeEach(() => placa(true));

  it("quem visita vê o vidro sem precisar de link", () => {
    expect(abre("")).toEqual({ on: true, pedidos: ["/css/vidro.css?v=2", "/js/vidro.js?v=3"] });
  });

  it("sem placa de vídeo fica no fundo do CSS e não baixa o motor", () => {
    placa(false);
    expect(abre("")).toEqual({ on: true, pedidos: ["/css/vidro.css?v=2"] });
  });

  it("?vidro=0 desliga e fica desligado; ?vidro=1 religa", () => {
    expect(abre("?vidro=1").on).toBe(true);
    expect(abre("").pedidos).toEqual(["/css/vidro.css?v=2", "/js/vidro.js?v=3"]);
    expect(abre("?vidro=0")).toEqual({ on: false, pedidos: [] });
    expect(abre("").on).toBe(false);
  });

  it("toda página de venda tem a chave antes de paginas.js", () => {
    const paginas = readdirSync("site/public").filter((f) => f.endsWith(".html")).map((f) => [f, readFileSync(`site/public/${f}`, "utf8")] as const).filter(([, s]) => s.includes("/js/paginas.js"));
    expect(paginas.length).toBe(11);
    for (const [f, s] of paginas) {
      const i = s.indexOf("/js/vidro-liga.js");
      expect(i, f).toBeGreaterThan(0);
      expect(i, f).toBeLessThan(s.indexOf("/js/paginas.js"));
    }
  });
});

describe("selo do plano Individual", () => {
  it("diz os 7 dias grátis", () => {
    expect(SELO.texto).toBe("7 dias grátis");
    expect(SELO.linha).toContain("7 dias de teste grátis");
  });

});
