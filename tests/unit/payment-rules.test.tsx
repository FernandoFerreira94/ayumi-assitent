// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentRules } from "@/features/payments/ui/PaymentRules";
import type { WalletSettings } from "@/features/wallet/core";

vi.mock("@/features/payments/ui/WalletSheet", () => ({ WalletSheet: () => null }));
afterEach(() => cleanup());

const settings = { depositPct: 30, pixKey: null, cardFeeBps: 0, cancelNoticeHours: 24, packageValidDays: 90 } as WalletSettings;

describe("Pagamentos › Configurar", () => {
  it("só o que é de recebimento: validade de pacote e atalho de pacotes ficam em Pacotes", () => {
    render(<PaymentRules settings={settings} />);
    for (const name of [/Sinal sugerido/, /Chave Pix/, /Taxa do cartão/, /Cancelamento e falta/])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.queryByText("Validade dos pacotes")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Pacotes e promoções/ })).not.toBeInTheDocument();
  });
});
