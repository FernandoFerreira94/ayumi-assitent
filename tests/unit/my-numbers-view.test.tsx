import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyNumbers } from "@/features/management/load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const team = vi.hoisted(() => ({ saveMyPix: vi.fn(async () => ({ ok: true as const, data: undefined })) }));
vi.mock("@/features/team/actions", () => team);
const payroll = vi.hoisted(() => ({
  rentPixCode: vi.fn(async () => ({ ok: true as const, data: { code: "000201-salao", cents: 15000 } })),
}));
vi.mock("@/features/payroll/actions", () => payroll);

const { MyNumbersView } = await import("@/features/management/ui/MyNumbersView");

const partner: MyNumbers = {
  period: { from: "2026-12-01", to: "2027-01-01", label: "dezembro" },
  today: "2026-12-16",
  showMoney: true,
  bond: "partner",
  shareCents: 284800,
  rentCents: null,
  prevShareCents: 253800,
  broughtCents: null,
  prevBroughtCents: null,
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
  receipts: null,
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
    expect(screen.getByText("Aqui você vê só os seus números. O caixa do salão fica com a dona.")).toBeInTheDocument();
    expect(screen.getByText("Sua parte em dezembro")).toBeInTheDocument();
    const big = screen.getByText(/^R\$\s2\.848$/);
    expect(big).toHaveClass("text-ok");
    // Subir a parte dela é bom para ela: verde (com a seta, não só a cor)
    expect(screen.getByText(/^▲ R\$\s310 sobre novembro$/)).toHaveClass("text-ok");
    expect(screen.getByText("74")).toBeInTheDocument();
    expect(screen.getByText("78%")).toBeInTheDocument();
    expect(screen.getByText("3%")).toBeInTheDocument();
  });

  it("o período atual fica em destaque e a parceira edita os horários", () => {
    view();
    const atual = screen.getByRole("link", { name: "Este mês" });
    expect(atual).toHaveAttribute("aria-current", "page");
    expect(atual.className).toContain("aria-[current=page]:bg-primary");
    expect(atual.className).toContain("aria-[current=page]:text-on-primary");
    expect(screen.getByRole("link", { name: "Editar ›" })).toHaveAttribute("href", "/ajustes/expediente");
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

  const clt = {
    bond: "employee",
    showMoney: false,
    shareCents: null,
    rentCents: null,
    prevShareCents: null,
    broughtCents: 124000,
    prevBroughtCents: 106000,
  } as const;

  it("CLT sem comissão: o que ela trouxe ao estúdio em lavanda, com a variação e os 3 números", () => {
    view(clt);
    expect(screen.getByText("Você trouxe ao estúdio em dezembro")).toBeInTheDocument();
    // Não é dinheiro dela: lavanda, nunca o verde da parte
    expect(screen.getByText(/^R\$\s1\.240$/)).toHaveClass("text-primary-text");
    expect(screen.getByText(/^▲ R\$\s180 sobre novembro$/)).toHaveClass("text-ok");
    expect(screen.queryByText("Sua ocupação em dezembro")).not.toBeInTheDocument();
    expect(screen.getByText("ocupação")).toBeInTheDocument();
    expect(screen.getByText("atendimentos")).toBeInTheDocument();
  });

  it("CLT num mês sem atendimento: R$ 0 com a linha que explica quando o número aparece", () => {
    view({ ...clt, broughtCents: 0, prevBroughtCents: 0 });
    expect(screen.getByText(/^R\$\s0$/)).toBeInTheDocument();
    expect(screen.getByText("Cada atendimento concluído entra aqui no mesmo dia.")).toBeInTheDocument();
  });

  it("os 3 números pequenos levam ícone colorido (decorativo)", () => {
    const { container } = view();
    const tiles = container.querySelectorAll('[data-stat-icon][aria-hidden="true"]');
    expect(tiles).toHaveLength(3);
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

const elis: Partial<MyNumbers> = {
  bond: "rent",
  rentCents: 60000,
  shareCents: 248000,
  receipts: {
    month: "dez",
    receivedCents: 248000,
    pixKey: null,
    rentCents: 15000,
    rentPeriod: "week",
    due: [],
  },
};

describe("MyNumbersView: Meus recebimentos (aluguel)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("quem não aluga não vê o card", () => {
    view();
    expect(screen.queryByRole("region", { name: "Meus recebimentos" })).toBeNull();
  });

  it("recebido do mês, o Pix dela e o aluguel; no lugar de Como recebo", () => {
    view(elis);
    const card = screen.getByRole("region", { name: "Meus recebimentos" });
    expect(card).toHaveTextContent("Recebido de clientes · dez");
    expect(card).toHaveTextContent(/R\$\s2\.480/);
    expect(card).toHaveTextContent("Só você vê");
    expect(within(card).getByRole("button", { name: /Seu Pix para o sinal/ })).toHaveTextContent("Ainda não cadastrado");
    expect(card).toHaveTextContent("Aluguel ao salão");
    expect(card).toHaveTextContent(/R\$\s150 por semana/);
    expect(within(card).queryByRole("button", { name: /Copiar Pix do salão/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Como recebo" })).toBeNull();
  });

  it("com a chave cadastrada mostra mascarada; a folha grava a nova", async () => {
    view({ ...elis, receipts: { ...elis.receipts!, pixKey: "elis@pix.com" } });
    const botao = screen.getByRole("button", { name: /Seu Pix para o sinal/ });
    expect(botao).toHaveTextContent("e•••@pix.com");
    fireEvent.click(botao);
    const folha = await screen.findByRole("dialog", { name: "Seu Pix para o sinal" });
    fireEvent.change(within(folha).getByLabelText("Chave Pix"), { target: { value: "nova@pix.com" } });
    fireEvent.click(within(folha).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(team.saveMyPix).toHaveBeenCalledWith("nova@pix.com"));
  });

  it("aluguel fechado: A pagar e copia o Pix do salão com o valor", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    view({ ...elis, receipts: { ...elis.receipts!, due: [{ lineId: "l1", cents: 15000, periodLabel: "1 a 7 dez" }] } });
    const card = screen.getByRole("region", { name: "Meus recebimentos" });
    expect(card).toHaveTextContent("A pagar");
    expect(card).toHaveTextContent("1 a 7 dez");
    const copiar = await within(card).findByRole("button", { name: /Copiar Pix do salão \(R\$\s150\)/ });
    await waitFor(() => expect(copiar).toBeEnabled());
    fireEvent.click(copiar);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("000201-salao"));
    expect(payroll.rentPixCode).toHaveBeenCalledWith("l1");
  });
});
