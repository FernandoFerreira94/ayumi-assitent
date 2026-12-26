import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReceiverPanel, type ReceiverPanelView } from "@/features/admin/ui/ReceiverPanel";

vi.mock("@/features/admin/receiver-actions", () => ({ startReceiverConnectAction: vi.fn() }));
vi.mock("@/features/admin/two-factor-actions", () => ({ startTwoFactorSetup: vi.fn(), confirmTwoFactorSetup: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const view: ReceiverPanelView = {
  status: "env",
  displayName: null,
  hint: null,
  connectedAt: null,
  lastPaymentAt: null,
  cards: 0,
  pix: 0,
  canConnect: true,
  hasAuthenticator: true,
};

describe("Recebimento", () => {
  it("sem autenticador, mostra a ativação no lugar do botão de conectar", () => {
    render(<ReceiverPanel view={{ ...view, hasAuthenticator: false }} flash={null} />);
    expect(screen.getByRole("button", { name: "Ativar autenticador" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Conectar Mercado Pago" })).toBeNull();
  });
  it("com autenticador, mostra o botão de conectar", () => {
    render(<ReceiverPanel view={view} flash={null} />);
    expect(screen.getByRole("button", { name: "Conectar Mercado Pago" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Ativar autenticador" })).toBeNull();
  });
});
