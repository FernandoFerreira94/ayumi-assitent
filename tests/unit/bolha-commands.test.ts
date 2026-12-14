import { describe, expect, it } from "vitest";
import { asksForVideo, detectCommand } from "@/features/bolha/commands";
import { menuAnswer, menuText } from "@/features/bolha/menu";

describe("detectCommand", () => {
  it.each(["PARAR", "parar.", "Parar!", "sair", "  parar  "])("%s para de receber", (t) => {
    expect(detectCommand(t)).toEqual({ kind: "stop" });
  });

  it("voltar desfaz o parar", () => {
    expect(detectCommand("Voltar")).toEqual({ kind: "resume" });
  });

  it.each(["atendente", "quero falar com uma pessoa", "falar com humano", "Falar com atendente!"])(
    "%s pede uma pessoa",
    (t) => {
      expect(detectCommand(t)).toEqual({ kind: "human" });
    },
  );

  it("pedido de vídeo com o plano", () => {
    expect(detectCommand("me manda o vídeo da agenda automática")).toEqual({ kind: "video", video: "agenda" });
    expect(detectCommand("video do plano empresa")).toEqual({ kind: "video", video: "empresa" });
    expect(detectCommand("demonstração do simples")).toEqual({ kind: "video", video: "simples" });
  });

  it("pedido de vídeo sem dizer qual", () => {
    expect(detectCommand("tem vídeo?")).toEqual({ kind: "video", video: null });
  });

  it("número do menu", () => {
    expect(detectCommand("3")).toEqual({ kind: "menu", option: 3 });
    expect(detectCommand(" 3 ")).toEqual({ kind: "menu", option: 3 });
  });

  it("menu pede a lista inteira", () => {
    expect(detectCommand("Menu")).toEqual({ kind: "menu", option: 0 });
  });

  it("parar dentro de uma frase não é comando", () => {
    expect(detectCommand("quero parar de perder cliente")).toBeNull();
  });

  it("conversa comum não é comando", () => {
    expect(detectCommand("oi")).toBeNull();
    expect(detectCommand("quanto custa?")).toBeNull();
  });
});

describe("asksForVideo", () => {
  it.each(["vídeo", "tem video?", "me mostra", "quero uma demonstração"])("%s pede vídeo", (t) => {
    expect(asksForVideo(t)).toBe(true);
  });
  it("pergunta comum não pede vídeo", () => {
    expect(asksForVideo("quanto custa o plano simples?")).toBe(false);
  });
});

describe("menu", () => {
  it("lista as 6 opções e como parar", () => {
    const m = menuText();
    for (const n of ["1", "2", "3", "4", "5", "6"]) expect(m).toContain(`${n}.`);
    expect(m).toContain("PARAR");
  });
  it("opção inexistente devolve null", () => {
    expect(menuAnswer(7)).toBeNull();
    expect(menuAnswer(0)).toBeNull();
  });
  it("opções com resposta fixa têm texto", () => {
    for (const n of [1, 2, 3, 5]) expect(menuAnswer(n)).toBeTruthy();
  });
  it("planos com os valores da tabela e a Agenda automática sem preço", () => {
    const a = menuAnswer(2) ?? "";
    expect(a).toContain("R$ 39,90/mês");
    expect(a).toMatch(/Agenda automática \(adicional\): em desenvolvimento/);
  });
  it("opção 5 orienta quem já usa o app", () => {
    expect(menuAnswer(5)).toContain("Ajustes > WhatsApp");
  });
});
