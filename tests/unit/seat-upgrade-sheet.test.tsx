import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const setFree = vi.hoisted(() => vi.fn());
vi.mock("@/features/billing/free-plan-action", () => ({ setFreePlanAction: setFree }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

// O aparelho já reconhecido, menos quando o teste diz que não
const device = vi.hoisted(() => ({ settled: true }));
vi.mock("@/features/install/useNativeShell", async (orig) => ({
  ...(await orig<typeof import("@/features/install/useNativeShell")>()),
  useSettled: () => device.settled,
}));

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

beforeEach(() => {
  vi.clearAllMocks();
  device.settled = true;
});
afterEach(() => vi.restoreAllMocks());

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

  it("Individual com a cobrança ligada: o Empresa ainda não se vende", () => {
    sheet({ billingOn: true });
    expect(screen.getByText("O Empresa chega em breve.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entendi" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar/ })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("R$");
    expect(setFree).not.toHaveBeenCalled();
  });

  it("Empresa 2 a 3 cheio: equipe completa e a próxima faixa, pela página de pagamento", () => {
    sheet({ limit: 3, billingOn: true });
    expect(screen.getByText("Sua equipe está completa")).toBeInTheDocument();
    expect(screen.getByText(/3 de 3 vagas em uso/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mudar para 4 a 6" })).toHaveAttribute(
      "href",
      "/assinar?plano=empresa_4_6&ia=0&periodo=m",
    );
  });

  for (const ua of ["Mozilla/5.0 (iPhone) BubblyApp/0.1", "Mozilla/5.0 (Linux; Android 15) BubblyApp/0.1"]) {
    const name = ua.includes("Android") ? "Android" : "iPhone";
    for (const limit of [1, 3, 10]) {
      it(`app ${name}, ${limit} vaga(s) com cobrança: sem preço nem caminho para pagar`, () => {
        vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
        sheet({ limit, billingOn: true });
        expect(document.body.textContent).not.toContain("R$");
        expect(screen.queryByRole("link")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Entendi" })).toBeInTheDocument();
      });
    }

    it(`app ${name} sem cobrança: a troca grátis segue, sem preço`, () => {
      vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
      sheet();
      expect(screen.getByRole("button", { name: "Mudar para Empresa" })).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/R\$|cartão|Grátis até/);
    });
  }

  it("aparelho ainda não reconhecido: sem preço nem link", () => {
    device.settled = false;
    sheet({ limit: 3, billingOn: true });
    expect(document.body.textContent).not.toContain("R$");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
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
