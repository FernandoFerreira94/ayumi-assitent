// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/payments/actions", () => ({ pixKeyStatusAction: vi.fn(), payoutAction: vi.fn() }));
const { RequestDepositItem } = await import("@/features/messaging/ui/RequestDepositItem");

afterEach(cleanup);

const show = (over: Partial<Parameters<typeof RequestDepositItem>[0]> = {}) => {
  const onSend = vi.fn();
  render(
    <RequestDepositItem
      suggestedCents={2400}
      maxCents={8000}
      canSend
      pixKey
      blocked={false}
      state="idle"
      onSend={onSend}
      {...over}
    />,
  );
  return onSend;
};

describe("RequestDepositItem", () => {
  it("começa com o valor sugerido e manda os centavos", () => {
    const onSend = show();
    screen.getByRole("heading", { name: "Pedir sinal" });
    expect(screen.getByLabelText("Valor do sinal")).toHaveValue("24,00");
    screen.getByText("Chave Pix cadastrada");
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    expect(onSend).toHaveBeenCalledWith(2400);
  });

  it("valor editado com máscara BR", () => {
    const onSend = show();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "3500" } });
    expect(screen.getByLabelText("Valor do sinal")).toHaveValue("35,00");
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    expect(onSend).toHaveBeenCalledWith(3500);
  });

  it("acima do total ou vazio: avisa e não manda", () => {
    const onSend = show();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "9000" } });
    screen.getByText(/até R\$\s80,00/);
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sem chave Pix e sem Mercado Pago: desabilitado com o aviso e o atalho", () => {
    show({ canSend: false, pixKey: false });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    screen.getByText(/Sem chave Pix cadastrada/);
    expect(screen.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/pagamentos?aba=configurar");
  });

  it("com Mercado Pago e sem chave: envia (vai o link) e a linha avisa da chave", () => {
    show({ canSend: true, pixKey: false });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeEnabled();
    screen.getByText(/Sem chave Pix cadastrada/);
  });
});
