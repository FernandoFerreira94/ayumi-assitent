import { describe, expect, it } from "vitest";
import { LINKS, withLinks } from "@/features/suporte-ia/links";

describe("withLinks", () => {
  it("conversa real de 22/12: fala do link de cadastro sem mandar → o endereço vai junto", () => {
    expect(withLinks("Ótimo! Você pode criar sua conta pelo link de cadastro da Bubbly.")).toContain(LINKS.signup);
    expect(withLinks("Quer que eu te envie o link para criar a conta?")).toContain(LINKS.signup);
  });
  it("link do site e do app", () => {
    expect(withLinks("Vou te mandar o link do nosso site.")).toMatch(/https:\/\/bubbly\.app\.br$/);
    expect(withLinks("Segue o link para instalar o app.")).toMatch(/https:\/\/app\.bubbly\.app\.br$/);
  });
  it("endereço permitido fica como está, sem repetir", () => {
    const t = `O link para criar a conta é ${LINKS.signup}.`;
    expect(withLinks(t)).toBe(t);
    expect(withLinks("Nosso site: https://bubbly.app.br/")).toBe("Nosso site: https://bubbly.app.br");
  });
  it("endereço inventado vira o do site", () => {
    expect(withLinks("Acesse https://bubbly.app.br/criar-agora!")).toBe("Acesse https://bubbly.app.br!");
    expect(withLinks("Veja https://bubbly.app.br.golpe.com")).toBe("Veja https://bubbly.app.br");
  });
  it("endereço de ficha continua permitido, e o que não existe vira o do site", () => {
    expect(withLinks("Entre por https://app.bubbly.app.br/login")).toBe("Entre por https://app.bubbly.app.br/login");
    expect(withLinks("Veja https://app.bubbly.app.br/nao-existe.")).toBe("Veja https://bubbly.app.br.");
  });
  it("link de outro assunto não ganha endereço", () => {
    const t = "Divulgue o link público do seu estúdio no Instagram.";
    expect(withLinks(t)).toBe(t);
  });
});
