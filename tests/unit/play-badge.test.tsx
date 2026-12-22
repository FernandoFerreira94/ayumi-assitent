import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlayBadge } from "@/features/install/PlayBadge";

describe("PlayBadge", () => {
  it("leva à página do Bubbly na loja, com nome acessível", () => {
    render(<PlayBadge />);
    const link = screen.getByRole("link", { name: "Disponível no Google Play" });
    expect(link).toHaveAttribute("href", "https://play.google.com/store/apps/details?id=br.app.bubbly");
    expect(link).not.toHaveAttribute("target"); // no Android o próprio link abre a loja; nova aba ficaria em branco
  });

  it("usa a arte oficial na proporção original, sem passar de 200 px por padrão", () => {
    render(<PlayBadge />);
    const img = screen.getByRole("img", { name: "Disponível no Google Play" });
    expect(img).toHaveAttribute("width", "200");
    expect(img).toHaveAttribute("height", String(Math.round((200 * 250) / 646)));
  });
});
