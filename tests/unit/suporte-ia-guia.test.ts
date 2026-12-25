import { describe, expect, it } from "vitest";
import { abrirFichas, GUIA, indiceGuia } from "@/features/suporte-ia/guia";

describe("abrirFichas", () => {
  it("abre pelo id, com link completo", () => {
    const r = abrirFichas(["criar-conta"], "unknown");
    expect(r.ok && r.data[0].link).toBe("https://app.bubbly.app.br/login");
  });
  it("a ficha aberta não leva campos internos", () => {
    const r = abrirFichas(["criar-conta"], "owner");
    expect(r.ok && Object.keys(r.data[0]).sort()).not.toEqual(expect.arrayContaining(["telas"]));
    expect(r.ok && "fonte" in r.data[0]).toBe(false);
    expect(r.ok && "busca" in r.data[0]).toBe(false);
  });
  it("id que não existe", () => expect(abrirFichas(["xyz"], "owner")).toEqual({ ok: false, data: "ficha_inexistente" }));
  it("lista vazia", () => expect(abrirFichas([], "owner")).toEqual({ ok: false, data: "ficha_inexistente" }));
  it("abre no máximo 2 e ignora id repetido", () => {
    const r = abrirFichas(["criar-conta", "criar-conta", "instalar-app", "login-senha"], "owner");
    expect(r.ok && r.data.map((f) => f.id)).toEqual(["criar-conta", "instalar-app"]);
  });
  it("um id que não existe junto de um que existe devolve só o que existe", () => {
    const r = abrirFichas(["xyz", "login-senha"], "owner");
    expect(r.ok && r.data.map((f) => f.id)).toEqual(["login-senha"]);
  });
  it("ficha do dono não abre para a equipe", () => {
    expect(abrirFichas(["conectar-whatsapp"], "staff")).toEqual({ ok: false, data: "so_dono" });
    expect(abrirFichas(["conectar-whatsapp"], "owner").ok).toBe(true);
  });
  it("quem ainda não tem conta abre ficha geral", () => expect(abrirFichas(["criar-conta"], "unknown").ok).toBe(true));
  it("índice tem uma linha por ficha", () => expect(indiceGuia().split("\n")).toHaveLength(GUIA.length));
});

// Com o cadastro do pagamento fechado não há onde trocar no site: o guia não pode mandar a pessoa para um beco
describe("troca de plano no guia", () => {
  it("diz que vale com a página aberta e, até lá, por chamado", () => {
    const r = abrirFichas(["planos", "meu-plano"], "owner");
    const text = JSON.stringify(r.data);
    expect(text).toContain("quando ela estiver aberta");
    expect(text.match(/Abrir chamado/g)?.length).toBe(2);
  });
});
