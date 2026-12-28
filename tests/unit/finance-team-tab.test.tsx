import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamFinanceView, TeamPro } from "@/features/finance/team/core";
import { TeamTab } from "@/features/finance/team/ui/TeamTab";

const BIA = "11111111-1111-4111-8111-111111111111";
const ME = "33333333-3333-4333-8333-333333333333";

/** Desktop (painel ao lado) ou celular (folha). */
let wide = true;
beforeEach(() => {
  wide = true;
  window.history.replaceState(null, "", "/financeiro?m=2026-12&aba=equipe");
  window.matchMedia = vi.fn((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

const pro = (over: Partial<TeamPro>): TeamPro => ({
  professionalId: BIA,
  name: "Bia",
  color: "lav",
  bond: "partner",
  isOwner: false,
  active: true,
  services: 74,
  receivedCents: 712000,
  shareCents: 284800,
  salonCents: 427200,
  rentCents: 0,
  ticketCents: 9600,
  sharePct: 39,
  prevReceivedCents: 659000,
  weeks: [160000, 190000, 176000, 176000, 10000],
  topServices: [{ name: "Alongamento", cents: 340000, count: 24 }],
  ...over,
});

const view = (over: Partial<TeamFinanceView> = {}): TeamFinanceView => ({
  ym: "2026-12",
  label: "dezembro",
  commissionEnabled: true,
  weekLabels: ["1–7", "8–14", "15–21", "22–28", "29–31"],
  total: {
    receivedCents: 1843000,
    shareCents: 772600,
    salonCents: 1070400,
    ticketCents: 9200,
    prevReceivedCents: 1645000,
    prevTicketCents: 9500,
    services: 200,
    weeks: [400000, 500000, 450000, 393000, 100000],
    topServices: [{ name: "Alongamento", cents: 690000, count: 58 }],
  },
  teamWeekAvg: [100000, 125000, 112000, 98000, 25000],
  pros: [
    pro({}),
    pro({
      professionalId: ME,
      name: "Ana",
      isOwner: true,
      shareCents: null,
      salonCents: 207000,
      receivedCents: 207000,
      sharePct: 11,
    }),
  ],
  ...over,
});

const row = (name: RegExp) => screen.getByRole("button", { name });

describe("aba Equipe", () => {
  it("abre em Todos, com o faturado da equipe e a comparação com o mês anterior", () => {
    render(<TeamTab view={view()} initialPro={null} />);
    expect(screen.getByText("Faturado pela equipe em dezembro")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 18.430,00").length).toBeGreaterThan(0);
    expect(screen.getByText("▲ 12% sobre novembro")).toBeInTheDocument();
    expect(screen.getByText("Parte da equipe")).toBeInTheDocument();
    expect(row(/Você/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Pagar a equipe em Pagamentos/ })).toHaveAttribute("href", "/pagamentos?aba=equipe");
  });

  it("escolher a profissional troca o painel, guarda na URL e Voltar limpa", () => {
    render(<TeamTab view={view()} initialPro={null} />);
    fireEvent.click(row(/Bia/));
    expect(screen.getByText("Faturou em dezembro")).toBeInTheDocument();
    expect(screen.getByText("Parte dela")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver atendimentos dela" })).toHaveAttribute(
      "href",
      `/agendamentos?profissional=${BIA}&de=2026-12-01&ate=2026-12-31`,
    );
    expect(window.location.search).toBe(`?m=2026-12&aba=equipe&p=${BIA}`);
    fireEvent.click(screen.getByRole("button", { name: /Voltar para Todos/ }));
    expect(screen.getByText("Faturado pela equipe em dezembro")).toBeInTheDocument();
    expect(window.location.search).toBe("?m=2026-12&aba=equipe");
  });

  it("um atendimento só fica no singular", () => {
    const one = view();
    render(<TeamTab view={{ ...one, total: { ...one.total, services: 1 } }} initialPro={null} />);
    expect(screen.getAllByText(/ · 1 atendimento$/).length).toBeGreaterThan(0);
  });

  it("profissional inexistente na URL cai em Todos", () => {
    render(<TeamTab view={view()} initialPro="nao-existe" />);
    expect(screen.getByText("Faturado pela equipe em dezembro")).toBeInTheDocument();
  });

  it("no celular abre a folha da profissional", () => {
    wide = false;
    render(<TeamTab view={view()} initialPro={null} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(row(/Bia/));
    expect(screen.getByRole("dialog")).toHaveTextContent("Faturou em dezembro");
  });

  it("comissão desligada: sem divisão, com atalho para as Regras da equipe", () => {
    const off = view({ commissionEnabled: false });
    off.total.shareCents = off.total.salonCents = null;
    render(<TeamTab view={off} initialPro={null} />);
    expect(screen.queryByText("Parte da equipe")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ligue a comissão em Regras da equipe/ })).toHaveAttribute("href", "/equipe?regras=1");
  });

  it("mês sem atendimento concluído mostra o aviso e mantém a lista", () => {
    const empty = view({ pros: [pro({ services: 0, receivedCents: 0, ticketCents: null, sharePct: 0 })] });
    empty.total.services = 0;
    empty.total.receivedCents = 0;
    render(<TeamTab view={empty} initialPro={null} />);
    expect(screen.getByText("Os números aparecem quando os atendimentos forem concluídos")).toBeInTheDocument();
    expect(row(/Bia/)).toBeInTheDocument();
  });

  it("trocar de mês mantém a profissional escolhida na URL", () => {
    const { rerender } = render(<TeamTab view={view()} initialPro={null} />);
    fireEvent.click(row(/Bia/));
    window.history.replaceState(null, "", "/financeiro?m=2027-01&aba=equipe");
    rerender(<TeamTab view={view({ ym: "2027-01", label: "janeiro" })} initialPro={null} />);
    expect(screen.getByText("Faturou em janeiro")).toBeInTheDocument();
    expect(window.location.search).toBe(`?m=2027-01&aba=equipe&p=${BIA}`);
  });
});
