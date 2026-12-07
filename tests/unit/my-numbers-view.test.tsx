import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyNumbers } from "@/features/management/load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const { MyNumbersView } = await import("@/features/management/ui/MyNumbersView");

const partner: MyNumbers = {
  period: { from: "2026-12-01", to: "2027-01-01", label: "dezembro" },
  today: "2026-12-16",
  showMoney: true,
  bond: "partner",
  shareCents: 284800,
  rentCents: null,
  prevShareCents: 253800,
  appointments: 74,
  occupancyPct: 78,
  noShowPct: 3,
  prevNoShowPct: null,
  hoursSummary: "Ter a Sáb",
  nextOff: "2026-12-24",
  dueReturns: 12,
  closings: null,
  payout: null,
  openedClosing: null,
};

const view = (over: Partial<MyNumbers> = {}, prevLabel = "novembro") =>
  render(<MyNumbersView data={{ ...partner, ...over }} prevLabel={prevLabel} periodKey="atual" />);

describe("MyNumbersView", () => {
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

  it("parceira: aviso, a parte dela em verde e a variação sobre o mês anterior", () => {
    view();
    expect(screen.getByText("Você vê só o seu. O caixa do salão fica com a dona.")).toBeInTheDocument();
    expect(screen.getByText("Sua parte em dezembro")).toBeInTheDocument();
    const big = screen.getByText(/^R\$\s2\.848$/);
    expect(big).toHaveClass("text-ok");
    // Subir a parte dela é bom para ela: verde (com a seta, não só a cor)
    expect(screen.getByText(/^▲ R\$\s310 sobre novembro$/)).toHaveClass("text-ok");
    expect(screen.getByText("74")).toBeInTheDocument();
    expect(screen.getByText("78%")).toBeInTheDocument();
    expect(screen.getByText("3%")).toBeInTheDocument();
  });

  it("parte menor que a do mês anterior: seta para baixo, em vermelho", () => {
    view({ prevShareCents: 300000 });
    expect(screen.getByText(/^▼ R\$\s152 abaixo de novembro$/)).toHaveClass("text-fail");
  });

  it("sem a parte anterior (ou igual a zero): sem linha de variação", () => {
    const { unmount } = view({ prevShareCents: null });
    expect(screen.getByText("Sua parte em dezembro")).toBeInTheDocument();
    expect(screen.queryByText(/sobre novembro|abaixo de novembro/)).not.toBeInTheDocument();
    unmount();
    view({ prevShareCents: 0 });
    expect(screen.getByText("Sua parte em dezembro")).toBeInTheDocument();
    expect(screen.queryByText(/sobre novembro|abaixo de novembro/)).not.toBeInTheDocument();
  });

  it("aluguel: o aluguel do mês em âmbar, sem variação da parte", () => {
    view({ bond: "rent", rentCents: 90000, shareCents: 380000, prevShareCents: 200000 });
    expect(screen.getByText("Seu aluguel em dezembro")).toBeInTheDocument();
    expect(screen.getByText(/^R\$\s900$/)).toHaveClass("text-wait");
    expect(screen.queryByText("Sua parte em dezembro")).not.toBeInTheDocument();
    expect(screen.queryByText(/▲|▼/)).not.toBeInTheDocument();
  });

  it("sem dinheiro (comissão desligada): nenhum R$, só atendimentos, ocupação e faltas", () => {
    const { container } = view({ showMoney: false, shareCents: null, rentCents: null, prevShareCents: null });
    expect(container.textContent).not.toMatch(/R\$/);
    expect(screen.getByText("Sua ocupação em dezembro")).toBeInTheDocument();
    expect(screen.getByText("78%")).toBeInTheDocument();
    expect(screen.getByText("atendimentos")).toBeInTheDocument();
    expect(screen.getByText("faltas")).toBeInTheDocument();
  });

  it("Meus horários: o resumo, a próxima folga e Editar no Expediente", () => {
    view();
    const card = screen.getByRole("region", { name: "Meus horários" });
    expect(within(card).getByText("Ter a Sáb")).toBeInTheDocument();
    expect(within(card).getByText("Próxima folga marcada: 24/12")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Editar/ })).toHaveAttribute("href", "/ajustes/expediente");
  });

  it("sem folga marcada: não fala de folga", () => {
    view({ nextOff: null });
    expect(screen.queryByText(/Próxima folga/)).not.toBeInTheDocument();
  });

  it("retornos: sem dica com zero; com 12, a dica e o link para a lista de Clientes", () => {
    const { unmount } = view({ dueReturns: 0 });
    expect(screen.queryByText(/na hora de voltar/)).not.toBeInTheDocument();
    unmount();
    view({ dueReturns: 12 });
    expect(screen.getByText("12 clientes seus estão na hora de voltar")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Chamar/ })).toHaveAttribute("href", "/clientes#para-chamar");
  });

  it("um retorno só: no singular", () => {
    view({ dueReturns: 1 });
    expect(screen.getByText("1 cliente seu está na hora de voltar")).toBeInTheDocument();
  });

  it("com o fechamento: rótulo do período, frase 'em 1 a 15 dez' e chips do fechamento", () => {
    render(
      <MyNumbersView
        data={{ ...partner, period: { from: "2026-12-01", to: "2026-12-16", label: "1 a 15 dez" } }}
        prevLabel="16 a 30 nov"
        periodKey="atual"
        chipLabels={{ current: "1 a 15 dez", previous: "Anterior" }}
      />,
    );
    expect(screen.getByText("Sua parte em 1 a 15 dez")).toBeInTheDocument();
    expect(screen.getByText(/^▲ R\$\s310 sobre 16 a 30 nov$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 a 15 dez" })).toHaveAttribute("href", "/meus-numeros?p=atual");
    expect(screen.getByRole("link", { name: "Anterior" })).toHaveAttribute("href", "/meus-numeros?p=anterior");
  });

  it("chips de período levam para Meus números, não para a Gestão", () => {
    view();
    expect(screen.getByRole("link", { name: "Mês passado" })).toHaveAttribute("href", "/meus-numeros?p=anterior");
  });
});
