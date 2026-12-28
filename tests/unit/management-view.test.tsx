import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagementView as View, ProRow } from "@/features/management/load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const { ManagementView } = await import("@/features/management/ui/ManagementView");

const BIA = "11111111-1111-4111-8111-111111111111";
const LU = "22222222-2222-4222-8222-222222222222";
const ME = "33333333-3333-4333-8333-333333333333";

const pro = (over: Partial<ProRow>): ProRow => ({
  professionalId: BIA,
  name: "Bia",
  color: "lav",
  bond: "partner",
  isOwner: false,
  appointments: 74,
  occupancyPct: 78,
  noShowPct: 4,
  receivedCents: 712000,
  shareCents: 284800,
  ticketCents: 9600,
  balanceCents: 284800,
  direction: "pay_professional",
  topServices: [
    { name: "Alongamento", count: 31 },
    { name: "Pé e mão", count: 28 },
    { name: "Esmaltação", count: 15 },
  ],
  ...over,
});

const owner: View = {
  period: { from: "2026-12-01", to: "2027-01-01", label: "dezembro" },
  seeMoney: true,
  commissionEnabled: true,
  totals: { toPayCents: 608200, occupancyPct: 78, appointments: 200, noShowPct: 6, newClients: 62 },
  pros: [
    pro({}),
    pro({
      professionalId: LU,
      name: "Lu",
      bond: "rent",
      appointments: 38,
      occupancyPct: 64,
      balanceCents: -90000,
      direction: "receive_from_professional",
    }),
    pro({
      professionalId: ME,
      name: "Fernanda",
      isOwner: true,
      appointments: 37,
      occupancyPct: 52,
      shareCents: null,
      balanceCents: null,
      direction: null,
    }),
  ],
  tip: { label: "ter e qua de manhã" },
  heat: [
    { weekday: 2, shift: "manha", pct: 20 },
    { weekday: 3, shift: "manha", pct: 30 },
    { weekday: 2, shift: "tarde", pct: 90 },
  ],
};

const manager: View = {
  ...owner,
  seeMoney: false,
  totals: { ...owner.totals, toPayCents: null },
  pros: owner.pros.map((p) => ({
    ...p,
    receivedCents: null,
    shareCents: null,
    ticketCents: null,
    balanceCents: null,
    direction: null,
  })),
};

const list = () => screen.getByRole("list", { name: "Por profissional" });

describe("ManagementView", () => {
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

  it("dona: a pagar à equipe grande, acerto por linha e Exportar", () => {
    render(<ManagementView view={owner} owner periodKey="atual" />);
    expect(screen.getByText("A pagar à equipe em dezembro")).toBeInTheDocument();
    expect(screen.getByText(/R\$\s6\.082$/)).toBeInTheDocument();
    const lu = within(list()).getByRole("button", { name: /Lu/ });
    expect(within(lu).getByText("a receber")).toBeInTheDocument();
    expect(within(lu).getByText(/R\$\s900/)).toBeInTheDocument();
    const me = within(list()).getByRole("button", { name: /Você/ });
    expect(within(me).queryByText(/R\$/)).toBeNull();
    expect(screen.getByRole("button", { name: /Exportar/ })).toBeInTheDocument();
  });

  it("Exportar: folha com PDF e Planilha do período carregado, filtro por profissional na folha", async () => {
    render(
      <ManagementView
        view={{ ...owner, period: { from: "2026-11-03", to: "2026-11-21", label: "03/11 a 20/11" } }}
        owner
        periodKey="custom"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    const pdf = await screen.findByRole("link", { name: /PDF/ });
    const sheet = screen.getByRole("link", { name: /Planilha/ });
    expect(pdf).toHaveAttribute("href", "/gestao/imprimir?p=2026-11-03_2026-11-20");
    expect(pdf).toHaveAttribute("target", "_blank");
    expect(sheet).toHaveAttribute("href", "/api/gestao/planilha?p=2026-11-03_2026-11-20");
    const group = screen.getByRole("group", { name: "Profissional" });
    expect(within(group).getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(group).getByRole("button", { name: "Lu" }));
    expect(sheet).toHaveAttribute("href", `/api/gestao/planilha?p=2026-11-03_2026-11-20&profissional=${LU}`);
    expect(pdf).toHaveAttribute("href", `/gestao/imprimir?p=2026-11-03_2026-11-20&profissional=${LU}`);
  });

  it("dona com a comissão desligada: Exportar sem comissões, nenhum R$", async () => {
    const { container } = render(<ManagementView view={{ ...manager, commissionEnabled: false }} owner periodKey="atual" />);
    expect(container.textContent).not.toMatch(/R\$/);
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    expect(await screen.findByText("Atendimentos, ocupação e faltas de cada profissional.")).toBeInTheDocument();
    expect(screen.queryByText(/comiss(ão|ões) de cada/)).toBeNull();
  });

  it("gerente: ocupação grande, nenhum R$ e sem Exportar", () => {
    const { container } = render(<ManagementView view={manager} owner={false} periodKey="atual" />);
    expect(screen.getByText("Ocupação do salão em dezembro")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/R\$/);
    expect(screen.queryByRole("button", { name: /Exportar/ })).toBeNull();
    expect(screen.queryByText("Recebido")).toBeNull();
    expect(screen.queryByText("Acerto")).toBeNull();
    // A gerente não abre as regras: sem o convite para ligar a comissão
    expect(screen.queryByText(/Ligue a comissão/)).toBeNull();
  });

  it("dona com a comissão desligada: sem A pagar, com o convite para as regras", () => {
    render(<ManagementView view={{ ...manager, commissionEnabled: false }} owner periodKey="atual" />);
    expect(screen.queryByText(/A pagar/)).toBeNull();
    const link = screen.getByRole("link", { name: "Ligue a comissão em Regras da equipe para fechar o pagamento da equipe" });
    expect(link).toHaveAttribute("href", "/equipe?regras=1");
  });

  it("sem dica não há cartão de dica; ocupação null vira —", () => {
    render(
      <ManagementView
        view={{ ...manager, tip: null, totals: { ...manager.totals, occupancyPct: null } }}
        owner={false}
        periodKey="atual"
      />,
    );
    expect(screen.queryByText(/Sobra horário/)).toBeNull();
    const resumo = screen.getByRole("region", { name: "Resumo" });
    expect(within(resumo).getByText("—")).toBeInTheDocument();
  });

  it("com dica: o cartão leva para Vagas", () => {
    render(<ManagementView view={owner} owner periodKey="atual" />);
    expect(screen.getByText("ter e qua de manhã")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Vagas/ })).toHaveAttribute("href", "/vagas");
  });

  it("tocar na linha abre a folha com os números dela e os atalhos", async () => {
    render(<ManagementView view={owner} owner periodKey="atual" />);
    fireEvent.click(within(list()).getByRole("button", { name: /Bia/ }));
    const sheet = await screen.findByRole("dialog");
    for (const label of ["recebido", "parte dela", "ticket", "atendimentos", "ocupação", "faltas"]) {
      expect(within(sheet).getByText(label)).toBeInTheDocument();
    }
    expect(within(sheet).getByText(/R\$\s7\.120/)).toBeInTheDocument();
    expect(within(sheet).getByText("Alongamento 31 · Pé e mão 28 · Esmaltação 15")).toBeInTheDocument();
    // Lista só dela no período da Gestão (fim inclusive: dezembro vai até 31/12)
    expect(within(sheet).getByRole("link", { name: "Ver atendimentos" })).toHaveAttribute(
      "href",
      `/agendamentos?profissional=${BIA}&de=2026-12-01&ate=2026-12-31`,
    );
    expect(within(sheet).getByRole("link", { name: "Vínculo e comissão" })).toHaveAttribute("href", `/equipe?p=${BIA}`);
  });

  it("folha da gerente: sem dinheiro", async () => {
    render(<ManagementView view={manager} owner={false} periodKey="atual" />);
    fireEvent.click(within(list()).getByRole("button", { name: /Bia/ }));
    const sheet = await screen.findByRole("dialog");
    expect(sheet.textContent).not.toMatch(/R\$/);
    expect(within(sheet).queryByText("recebido")).toBeNull();
    expect(within(sheet).getByText("atendimentos")).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Ver na Equipe" })).toHaveAttribute("href", `/equipe?p=${BIA}`);
  });
});
