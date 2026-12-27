import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DepositModeCard } from "@/features/payments/ui/DepositModeCard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/features/payments/actions", () => ({}));
vi.mock("@/features/payments/ui/WalletSheet", () => ({ WalletSheet: () => null }));
vi.mock("@/features/payments/ui/MpGuideSheet", () => ({ MpGuideSheet: () => null }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null, GlassStyles: () => null }));

type Props = Parameters<typeof DepositModeCard>[0];
const card = (over: Partial<Props> & { pixKey?: string | null }) =>
  render(
    <DepositModeCard
      mode="pix_key"
      acceptCard
      account={null}
      mpPaid={false}
      flash={null}
      settings={{ pixKey: over.pixKey === undefined ? "ana@ex.com" : over.pixKey } as Props["settings"]}
      {...over}
    />,
  );

describe("Como receber o sinal, em linhas", () => {
  it("sem conta: Mercado Pago oferece Conectar e o Pix está em uso", () => {
    card({});
    expect(screen.getByRole("button", { name: "Conectar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Meu Pix\. Em uso\. Chave a•••@ex\.com/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });
  it("conectado e ainda no Pix: Usar no Mercado Pago", () => {
    card({ account: { status: "active", liveMode: true } });
    expect(screen.getByRole("button", { name: "Usar" })).toBeInTheDocument();
  });
  it("acesso revogado: a linha avisa e pede Reconectar", () => {
    card({ mode: "mercadopago", account: { status: "revoked", liveMode: true } });
    expect(screen.getByRole("button", { name: "Reconectar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /A conexão caiu/ })).toBeInTheDocument();
  });
  it("sem chave Pix: Cadastrar, sem selo Em uso", () => {
    card({ pixKey: null });
    expect(screen.getByRole("button", { name: "Cadastrar" })).toBeInTheDocument();
    expect(screen.queryByText("Em uso")).toBeNull();
  });
});
