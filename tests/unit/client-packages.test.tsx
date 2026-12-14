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

/** Ficha da cliente: todos veem as sessões e vendem pacote; o dinheiro do salão e o cancelar são só da dona. */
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

  it("gerente e profissional: sessões e Vender pacote, sem valor no pacote pago", () => {
    const sessionsOnly = [{ id: "p", name: "Pacote 6", left: 3, total: 6, until: "01/02", expired: false }];
    const { container } = render(
      <ClientPackages
        clientId="c"
        clientName="Ana"
        phone=""
        packages={sessionsOnly}
        nested={false}
        onChanged={() => {}}
        salonMoney={false}
      />,
    );
    expect(screen.getByText("3 de 6")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vender pacote" })).toBeInTheDocument();
    expect(screen.queryByText("Ativo")).toBeNull();
    expect(container.textContent).not.toMatch(/R\$/);
  });

  const pending = [
    {
      id: "p2",
      name: "Pacote 4",
      left: 0,
      total: 4,
      until: null,
      expiresOn: null,
      expired: false,
      payState: "awaiting" as const,
      priceCents: 20000,
      paidCents: 0,
      awaitingCents: 20000,
      linkAt: null,
      linkExpired: false,
    },
  ];
  const show = (salonMoney: boolean) =>
    render(
      <ClientPackages
        clientId="c"
        clientName="Ana"
        phone=""
        packages={pending}
        nested={false}
        onChanged={() => {}}
        salonMoney={salonMoney}
      />,
    );

  it("link pendente: quem não é dona reenvia, mas não cancela a venda", () => {
    show(false);
    expect(screen.getByRole("button", { name: "Reenviar link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar venda" })).toBeNull();
  });

  it("link pendente: a dona reenvia e cancela", () => {
    show(true);
    expect(screen.getByRole("button", { name: "Cancelar venda" })).toBeInTheDocument();
  });
});
