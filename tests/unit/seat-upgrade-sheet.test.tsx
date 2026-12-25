import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  const props = { open: true, onOpenChange: vi.fn(), limit: 1, billingOn: false, canManage: true, ...o };
  render(<SeatUpgradeSheet {...props} />);
  return props;
};

beforeEach(() => {
  vi.clearAllMocks();
  device.settled = true;
});
afterEach(() => vi.restoreAllMocks());

describe("folha de equipe sem vaga", () => {
  it("Individual (1 vaga), cobrança desligada: só informa e leva ao suporte, sem trocar de plano", () => {
    sheet();
    expect(screen.getByText("Equipe é do plano Empresa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /pagamento/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", "/ajustes/suporte");
  });

  it("Individual com a cobrança ligada: o Empresa ainda não se vende", () => {
    sheet({ billingOn: true });
    expect(screen.getByText("O Empresa chega em breve.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entendi" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar/ })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("R$");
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

  it("Empresa cheio em cortesia ou sem pagamento aberto: suporte, sem preço nem /assinar", () => {
    sheet({ limit: 3 });
    expect(screen.getByText("Sua equipe está completa")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/ajustes/suporte"]);
    expect(document.body.textContent).not.toContain("R$");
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

    it(`app ${name} sem cobrança: só o suporte, sem troca nem preço`, () => {
      vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
      sheet();
      expect(screen.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", "/ajustes/suporte");
      expect(screen.queryByRole("button", { name: /Mudar/ })).toBeNull();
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

  it("gerente: pede para a dona falar com o suporte, sem botão de troca", () => {
    sheet({ canManage: false });
    expect(screen.getByText("Peça para a dona da conta falar com o suporte.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mudar para Empresa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /pagamento|Mudar/ })).not.toBeInTheDocument();
  });
});
