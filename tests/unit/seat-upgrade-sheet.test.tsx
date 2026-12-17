import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const setFree = vi.hoisted(() => vi.fn());
vi.mock("@/features/billing/free-plan-action", () => ({ setFreePlanAction: setFree }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

import { SeatUpgradeSheet } from "@/features/team/SeatUpgradeSheet";

// As folhas são vaul; jsdom não tem captura de ponteiro nem matchMedia
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const sheet = (o: Partial<Parameters<typeof SeatUpgradeSheet>[0]> = {}) => {
  const props = { open: true, onOpenChange: vi.fn(), limit: 1, billingOn: false, canManage: true, onUpgraded: vi.fn(), ...o };
  render(<SeatUpgradeSheet {...props} />);
  return props;
};

beforeEach(() => vi.clearAllMocks());

describe("folha de equipe sem vaga", () => {
  it("Individual (1 vaga), cobrança desligada: muda para o Empresa de graça e repete o cadastro", async () => {
    setFree.mockResolvedValueOnce({ ok: true, data: undefined });
    const p = sheet();
    expect(screen.getByText("Para ter equipe, mude para o Empresa")).toBeInTheDocument();
    expect(screen.getByText(/Grátis até 31\/12/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mudar para Empresa" }));
    await waitFor(() => expect(p.onUpgraded).toHaveBeenCalled());
    expect(setFree).toHaveBeenCalledWith({ kind: "empresa" });
  });

  it("Individual com a cobrança ligada: leva à folha de assinar da faixa escolhida", async () => {
    sheet({ billingOn: true });
    await userEvent.click(screen.getByRole("radio", { name: "4 a 6" }));
    expect(screen.getByRole("link", { name: "Continuar para o pagamento" })).toHaveAttribute(
      "href",
      "/ajustes/plano?plano=empresa_4_6&ia=0&periodo=m",
    );
    expect(setFree).not.toHaveBeenCalled();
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

  it("gerente: pede para a dona mudar o plano, sem botão de troca", () => {
    sheet({ canManage: false });
    expect(screen.getByText("Peça para a dona da conta mudar o plano.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mudar para Empresa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /pagamento|Mudar/ })).not.toBeInTheDocument();
  });
});
