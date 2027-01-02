import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let path = "/agenda";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => path,
  useRouter: () => ({ push, back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/features/duet/Leque", () => ({ default: () => null }));
import { Barra } from "@/features/duet/Barra";
import { lerPedido } from "@/features/duet/pedido";

const campo = () => screen.getByRole("textbox", { name: "Mensagem para a Bubbly" });
const abas = () => within(screen.getByRole("navigation", { name: "Navegação" }));

beforeEach(() => {
  path = "/agenda";
  push.mockReset();
  window.scrollTo = vi.fn() as never;
});

describe("barra do Duet", () => {
  it("responsável vê as quatro abas e o Financeiro no círculo", () => {
    render(<Barra role="owner" />);
    expect(abas().getAllByRole("link").map((a) => a.getAttribute("aria-label"))).toEqual([
      "Conversa",
      "Painel",
      "Calendário",
      "Clientes",
      "Financeiro",
    ]);
    expect(abas().getByRole("link", { name: "Painel" })).toHaveAttribute("aria-current", "page");
  });

  it("recepção vê o caixa no círculo; profissional não tem círculo", () => {
    const r = render(<Barra role="reception" />);
    expect(abas().getByRole("link", { name: "Meu caixa" })).toHaveAttribute("data-circulo");
    expect(abas().queryByRole("link", { name: "Financeiro" })).toBeNull();
    r.rerender(<Barra role="professional" />);
    expect(abas().queryByRole("link", { name: /Meu caixa|Financeiro/ })).toBeNull();
    expect(screen.getByTestId("duet-barra")).toHaveAttribute("data-sem-circulo");
  });

  it("tocar na aba atual sobe a tela em vez de navegar", () => {
    render(<Barra role="owner" />);
    const seguiu = fireEvent.click(abas().getByRole("link", { name: "Painel" }));
    expect(seguiu).toBe(false);
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("escrevendo, as abas saem do caminho e as sugestões da tela aparecem", () => {
    render(<Barra role="owner" />);
    fireEvent.focus(campo());
    expect(screen.getByTestId("duet-barra")).toHaveAttribute("data-dock", "escrevendo");
    expect(screen.getByTestId("duet-nav")).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Quem é o próximo?" })).toBeVisible();
  });

  it("Enter envia e leva à conversa; Shift+Enter quebra a linha; vazio não envia", () => {
    render(<Barra role="owner" />);
    fireEvent.keyDown(campo(), { key: "Enter" });
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(campo(), { target: { value: "  quem vem hoje? " } });
    fireEvent.keyDown(campo(), { key: "Enter", shiftKey: true });
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(campo(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/conversa");
    expect(lerPedido()?.texto).toBe("quem vem hoje?");
    expect(campo()).toHaveValue("");
    expect(campo()).toHaveAttribute("maxlength", "400");
  });

  it("na própria conversa envia sem trocar de tela", () => {
    path = "/conversa";
    render(<Barra role="owner" />);
    const antes = lerPedido()?.n ?? 0;
    fireEvent.change(campo(), { target: { value: "oi" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(push).not.toHaveBeenCalled();
    expect(lerPedido()?.n).toBe(antes + 1);
  });

  it("recolhida, o botão devolve as abas", () => {
    path = "/servicos";
    render(<Barra role="owner" />);
    expect(screen.getByTestId("duet-barra")).toHaveAttribute("data-dock", "mini");
    expect(screen.getByTestId("duet-nav")).toHaveAttribute("inert");
    act(() => fireEvent.click(screen.getByRole("button", { name: "Mostrar as abas" })));
    expect(screen.getByTestId("duet-barra")).not.toHaveAttribute("data-dock");
  });
});
