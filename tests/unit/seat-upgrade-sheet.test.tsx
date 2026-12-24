import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";


import { SeatUpgradeSheet } from "@/features/team/SeatUpgradeSheet";

// As folhas são vaul; jsdom não tem captura de ponteiro nem matchMedia
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const sheet = (o: Partial<Parameters<typeof SeatUpgradeSheet>[0]> = {}) => {
  const props = { open: true, onOpenChange: vi.fn(), limit: 1, billingOn: false, canManage: true, ...o };
  render(<SeatUpgradeSheet {...props} />);
  return props;
};

beforeEach(() => vi.clearAllMocks());

describe("folha de equipe sem vaga", () => {
  it("Individual (1 vaga), cobrança desligada: só informa e leva ao suporte, sem trocar de plano", () => {
    sheet();
    expect(screen.getByText("Equipe é do plano Empresa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /pagamento/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", "/ajustes/suporte");
  });

  it("Individual com a cobrança ligada: leva à folha de assinar da faixa escolhida", async () => {
    sheet({ billingOn: true });
    await userEvent.click(screen.getByRole("radio", { name: "4 a 6" }));
    expect(screen.getByRole("link", { name: "Continuar para o pagamento" })).toHaveAttribute(
      "href",
      "/ajustes/plano?plano=empresa_4_6&ia=0&periodo=m",
    );
  });

  it("Empresa 2 a 3 cheio: equipe completa e a próxima faixa", () => {
    sheet({ limit: 3, billingOn: true });
    expect(screen.getByText("Sua equipe está completa")).toBeInTheDocument();
    expect(screen.getByText(/3 de 3 vagas em uso/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mudar para 4 a 6" })).toHaveAttribute(
      "href",
      "/ajustes/plano?plano=empresa_4_6&ia=0&periodo=m",
    );
  });

  it("10 vagas (faixa maior): fale com a gente, sem preço", () => {
    sheet({ limit: 10, billingOn: true });
    expect(screen.getByText("Fale com a gente")).toBeInTheDocument();
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", "/ajustes/suporte");
  });

  it("gerente: pede para a dona falar com o suporte, sem botão de troca", () => {
    sheet({ canManage: false });
    expect(screen.getByText("Peça para a dona da conta falar com o suporte.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mudar para Empresa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /pagamento|Mudar/ })).not.toBeInTheDocument();
  });
});
