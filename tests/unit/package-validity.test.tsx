// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PackageValidity } from "@/features/wallet/PackageValidity";
import type { WalletSettings } from "@/features/wallet/core";

vi.mock("@/features/payments/ui/WalletSheet", () => ({
  WalletSheet: ({ open }: { open: { parts: string[] } | null }) => (open ? <p>folha:{open.parts.join()}</p> : null),
}));
afterEach(() => cleanup());

describe("validade dos pacotes em Pacotes", () => {
  it("mostra o valor e abre só o campo da validade", () => {
    render(<PackageValidity settings={{ packageValidDays: 90 } as WalletSettings} />);
    const row = screen.getByRole("button", { name: /Validade dos pacotes.*90 dias/ });
    fireEvent.click(row);
    expect(screen.getByText("folha:package")).toBeInTheDocument();
  });
});
