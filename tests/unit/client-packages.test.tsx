import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ClientPackages } from "@/features/wallet/ClientWallet";

const packages = [
  {
    id: "p1",
    name: "Pacote 6",
    left: 3,
    total: 6,
    until: null,
    expiresOn: null,
    expired: false,
    payState: "paid" as const,
    priceCents: 0,
    paidCents: 0,
    awaitingCents: null,
    linkAt: null,
    linkExpired: false,
    balanceCents: null,
    balanceLinkAt: null,
    balanceLinkExpired: false,
  },
];

/** Ficha da cliente: todos veem as sessões do pacote; "Vender pacote" só a dona. */
describe("ClientPackages", () => {
  beforeEach(() => {
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });

  it("dona: sessões e Vender pacote", () => {
    render(<ClientPackages clientId="c" clientName="Ana" phone="" packages={packages} nested={false} onChanged={() => {}} />);
    expect(screen.getByText("Pacote 6")).toBeInTheDocument();
    expect(screen.getByText("3 de 6")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vender pacote" })).toBeInTheDocument();
  });

  it("gerente e profissional: só as sessões, sem vender e sem valor", () => {
    const { container } = render(
      <ClientPackages
        clientId="c"
        clientName="Ana"
        phone=""
        packages={packages}
        nested={false}
        onChanged={() => {}}
        canSell={false}
      />,
    );
    expect(screen.getByText("Pacote 6")).toBeInTheDocument();
    expect(screen.getByText("3 de 6")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vender pacote" })).toBeNull();
    expect(container.textContent).not.toMatch(/R\$/);
  });

  it("sem pacote e sem vender: a seção nem aparece", () => {
    render(
      <ClientPackages
        clientId="c"
        clientName="Ana"
        phone=""
        packages={[]}
        nested={false}
        onChanged={() => {}}
        canSell={false}
      />,
    );
    expect(screen.queryByRole("region", { name: "Pacotes da cliente" })).toBeNull();
  });

  it("gerente e profissional recebem do servidor só as sessões (sem preço nem pagamento): a linha aparece", () => {
    const sessionsOnly = [{ id: "p", name: "Pacote 6", left: 3, total: 6, until: "01/02", expired: false }];
    render(
      <ClientPackages
        clientId="c"
        clientName="Ana"
        phone=""
        packages={sessionsOnly}
        nested={false}
        onChanged={() => {}}
        canSell={false}
      />,
    );
    expect(screen.getByText("3 de 6")).toBeInTheDocument();
    expect(screen.queryByText("Ativo")).toBeNull();
  });
});
