import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: vi.fn(),
  sellPackageAction: vi.fn(),
  packageLinkShortcutsAction: vi.fn(),
  resendPackageLinkAction: vi.fn(),
  sendPackageLinkNowAction: vi.fn(),
  setPackageLinkAtAction: vi.fn(),
  cancelPackageSaleAction: vi.fn(),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));

import { SoldPackages, type SoldItem } from "@/features/wallet/SoldPackages";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const item = (over: Partial<SoldItem>): SoldItem => ({
  id: "p1",
  clientId: "c1",
  clientName: "Ana Souza",
  name: "Pacote 5",
  sessionsTotal: 5,
  expiresOn: "2030-01-01",
  left: 0,
  next: null,
  state: "finished",
  payState: "paid",
  priceCents: 22500,
  paidCents: 22500,
  awaitingCents: null,
  linkAt: null,
  ...over,
});

describe("SoldPackages: selo Ativo", () => {
  it("não aparece em pacote Acabou nem Venceu", () => {
    render(
      <SoldPackages
        current={[]}
        past={[item({ id: "a", state: "finished" }), item({ id: "b", clientName: "Bia", state: "expired", left: 2 })]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Encerrados/ }));
    expect(screen.getByText("Acabou")).toBeInTheDocument();
    expect(screen.getByText("Venceu")).toBeInTheDocument();
    expect(screen.queryByText("Ativo")).not.toBeInTheDocument();
  });

  it("aparece em pacote em uso", () => {
    render(<SoldPackages current={[item({ state: "active", left: 3 })]} past={[]} />);
    expect(screen.getByText("Ativo")).toBeInTheDocument();
  });
});
