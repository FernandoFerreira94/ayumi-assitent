import { describe, expect, it } from "vitest";
import { ehRaiz, rumoDaVolta, rumoDe } from "@/features/duet/rumo";

const barra = (de: string, para: string) => rumoDe({ de, para, por: "barra" });

describe("para que lado a página vai", () => {
  it("aba para aba desliza para o lado dela", () => {
    expect(barra("/agenda", "/clientes")).toBe("frente");
    expect(barra("/clientes", "/agenda")).toBe("volta");
    expect(barra("/agenda", "/conversa")).toBe("volta");
  });
  it("o círculo cresce e devolve", () => {
    expect(barra("/agenda", "/financeiro")).toBe("cresce");
    expect(barra("/servicos", "/financeiro")).toBe("cresce");
    expect(barra("/financeiro", "/agenda")).toBe("encolhe");
    expect(barra("/meu-caixa", "/clientes")).toBe("encolhe");
  });
  it("aba a partir de uma tela de dentro sai dela", () => {
    expect(barra("/servicos", "/agenda")).toBe("sai");
  });
  it("menu troca, conteúdo cresce do que foi tocado", () => {
    expect(rumoDe({ de: "/agenda", para: "/servicos", por: "menu" })).toBe("troca");
    expect(rumoDe({ de: "/clientes", para: "/ajustes/whatsapp", por: "conteudo" })).toBe("cresce");
    expect(rumoDe({ de: "/conversa", para: "/calendario", por: "conteudo" })).toBe("frente");
  });
  it("a volta é o contrário da ida", () => {
    expect(rumoDaVolta("cresce")).toBe("encolhe");
    expect(rumoDaVolta("entra")).toBe("sai");
    expect(rumoDaVolta(undefined)).toBe("sai");
  });
  it("raiz é só a tela da barra", () => {
    expect(ehRaiz("/agenda")).toBe(true);
    expect(ehRaiz("/financeiro")).toBe(true);
    expect(ehRaiz("/ajustes/plano")).toBe(false);
  });
});
