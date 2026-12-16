// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppHandoff, handoffUrl } from "@/features/messaging/AppHandoff";

let wide = false;
vi.mock("@/lib/use-media", () => ({ useIsWide: () => wide }));
vi.mock("@/features/messaging/send", () => ({ MAX_MESSAGE: 1000 }));

afterEach(() => {
  cleanup();
  wide = false;
});

const show = (text: string, everWrote = true) =>
  render(<AppHandoff firstName="Marina" text={text} onText={() => {}} handoff={{ phoneDigits: "5511912345678", everWrote }} />);
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href")!;

describe("AppHandoff", () => {
  it("explica as 24h, ou que a cliente nunca escreveu", () => {
    show("");
    screen.getByText("Faz mais de 24h que Marina não escreve, e a Meta só deixa continuar por lá.");
    cleanup();
    show("", false);
    screen.getByText("Marina ainda não escreveu para o estabelecimento, e a Meta só deixa começar pelo app.");
  });

  it("celular abre o app e computador o WhatsApp Web; sem texto, sem parâmetro", () => {
    show("");
    expect(href("Abrir no WhatsApp")).toBe("https://wa.me/5511912345678");
    cleanup();
    wide = true;
    show("oi");
    expect(href("Abrir no WhatsApp Web")).toBe("https://web.whatsapp.com/send?phone=5511912345678&text=oi");
  });

  it("caracteres especiais e quebra de linha chegam inteiros", () => {
    const text = "Sexta & sábado #1\nàs 15h?";
    expect(new URL(handoffUrl("55", text, false)).searchParams.get("text")).toBe(text);
  });
});
