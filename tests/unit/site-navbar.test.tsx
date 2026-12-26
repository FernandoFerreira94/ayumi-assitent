import { readFileSync, readdirSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lerTopo, Navbar, type Topo } from "../../site/src/vidro/navbar";

const pagina = (f: string) => new DOMParser().parseFromString(readFileSync(`site/public/${f}`, "utf8"), "text/html");

describe("lerTopo", () => {
  it("acha marca, botões, grupos e seções nas 11 páginas de venda", () => {
    const vendas = readdirSync("site/public").filter(
      (f) => f.endsWith(".html") && readFileSync(`site/public/${f}`, "utf8").includes("/js/paginas.js"),
    );
    expect(vendas).toHaveLength(11);
    for (const f of vendas) {
      const t = lerTopo(pagina(f))!;
      expect(t.marca.texto, f).toBe("bubbly");
      expect(t.testar.href, f).toMatch(/^https:\/\/app\.bubbly\.app\.br\//);
      expect(t.grupos, f).toEqual(["Para quem", "O que faz"]);
      expect(t.secoes.length, f).toBeGreaterThan(2);
    }
  });

  it("Privacidade e Termos não têm esse topo", () => {
    expect(lerTopo(pagina("privacidade.html"))).toBeNull();
  });
});

describe("Navbar", () => {
  const topo: Topo = {
    marca: { texto: "bubbly", nome: "Bubbly", href: "#hero" },
    entrar: { texto: "Entrar", href: "/login" },
    testar: { texto: "Testar grátis", href: "/login" },
    grupos: ["Para quem"],
    secoes: [{ texto: "Planos", href: "#planos" }],
  };
  const abre = vi.fn();
  beforeEach(() => {
    abre.mockClear();
    document.body.innerHTML = '<button class="mn-burger"></button><div class="mn-full"><h2>Para quem</h2></div>';
    document.querySelector(".mn-burger")!.addEventListener("click", abre);
    render(<Navbar topo={topo} opaco />, { container: document.body.appendChild(document.createElement("div")) });
  });
  const lista = () => document.getElementById("nv-lista")!;

  it("abre, e fecha com Esc devolvendo o foco, ao tocar fora e ao escolher uma seção", () => {
    expect(lista()).toHaveAttribute("inert");
    fireEvent.click(screen.getByRole("button", { name: "Abrir o menu" }));
    expect(lista()).not.toHaveAttribute("inert");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(lista()).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Abrir o menu" })).toHaveFocus();
    for (const fecha of [
      () => fireEvent.pointerDown(document.body),
      () => fireEvent.click(within(lista()).getByText("Planos")),
    ]) {
      fireEvent.click(screen.getByRole("button", { name: "Abrir o menu" }));
      fecha();
      expect(lista()).toHaveAttribute("inert");
    }
    expect(abre).not.toHaveBeenCalled();
  });

  it("Para quem leva à tela cheia com as mascotes", () => {
    fireEvent.click(screen.getByRole("button", { name: "Abrir o menu" }));
    fireEvent.click(within(lista()).getByText("Para quem"));
    expect(abre).toHaveBeenCalledOnce();
    expect(lista()).toHaveAttribute("inert");
  });
});
