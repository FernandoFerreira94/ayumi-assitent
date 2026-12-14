import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagementView as View } from "@/features/management/load";
import type { DraftLine } from "@/features/payroll/compute";
import type { PayrollView } from "@/features/payroll/load";
import type { ClosingLine, ClosingRecord } from "@/features/payroll/queries";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const notify = { success: vi.fn(), error: vi.fn(), problem: vi.fn() };
vi.mock("@/components/feedback/toast", () => ({ notify }));
const actions = {
  closePeriod: vi.fn(),
  addAdjustment: vi.fn(),
  removeAdjustment: vi.fn(),
  markPaid: vi.fn(),
  undoPaid: vi.fn(),
};
vi.mock("@/features/payroll/actions", () => actions);

const { ManagementView } = await import("@/features/management/ui/ManagementView");

const BIA = "11111111-1111-4111-8111-111111111111";
const CARLA = "22222222-2222-4222-8222-222222222222";
const LU = "33333333-3333-4333-8333-333333333333";

const view: View = {
  period: { from: "2026-12-01", to: "2026-12-16", label: "1 a 15 dez" },
  seeMoney: true,
  commissionEnabled: true,
  totals: { toPayCents: 304100, occupancyPct: 78, appointments: 102, noShowPct: 5, newClients: 4 },
  pros: [],
  tip: null,
  heat: [],
};

const draft = (over: Partial<DraftLine>): DraftLine => ({
  professionalId: BIA,
  name: "Bia",
  bond: "partner",
  appointments: 38,
  receivedCents: 356000,
  shareCents: 142400,
  rentCents: 0,
  heldCents: 0,
  salaryCents: null,
  adjustments: [],
  adjustCents: 0,
  totalCents: 142400,
  direction: "pay",
  detail: { services: [], days: [] },
  ...over,
});

const open = (over: Partial<PayrollView["open"]> = {}): PayrollView["open"] => ({
  period: { start: "2026-12-01", end: "2026-12-15" },
  label: "1 a 15 dez",
  closable: true,
  endedDaysAgo: 1,
  totalPayCents: 304100,
  lines: [
    draft({}),
    draft({
      professionalId: CARLA,
      name: "Carla",
      bond: "employee",
      appointments: 26,
      receivedCents: 343400,
      shareCents: 171700,
      salaryCents: 180000,
      adjustCents: -10000,
      adjustments: [{ id: "adj-1", amountCents: -10000, reason: "Vale", source: "manual" }],
      totalCents: 161700,
    }),
    draft({
      professionalId: LU,
      name: "Lu",
      bond: "rent",
      appointments: 19,
      receivedCents: 0,
      shareCents: 0,
      totalCents: 0,
    }),
  ],
  ...over,
});

const cl = (over: Partial<ClosingLine>): ClosingLine => ({
  id: "line-bia",
  professionalId: BIA,
  name: "Bia",
  bond: "partner",
  appointments: 38,
  receivedCents: 356000,
  shareCents: 142400,
  rentCents: 0,
  salaryCents: null,
  adjustCents: 0,
  totalCents: 142400,
  direction: "pay",
  detail: { services: [], days: [] },
  status: "paid",
  paidAt: new Date("2026-12-16T15:00:00-03:00"),
  paidMethod: "pix",
  note: null,
  receiptId: "rec-1",
  adjustments: [],
  ...over,
});

const closing: ClosingRecord = {
  id: "closing-1",
  period: { start: "2026-12-01", end: "2026-12-15" },
  closedAt: new Date("2026-12-16T13:00:00-03:00"),
  status: "open",
  lines: [cl({}), cl({ id: "line-carla", professionalId: CARLA, name: "Carla", totalCents: 161700, status: "due", paidAt: null, paidMethod: null, receiptId: null })],
};

const payroll = (over: Partial<PayrollView> = {}): PayrollView => ({
  today: "2026-12-16",
  open: open(),
  closings: [],
  payouts: {},
  ...over,
});

describe("fechamento na Gestão (dona)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia ??= (q: string) =>
      ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList;
  });

  it("período terminado: barra 'Fechar 1 a 15 dez' com o aviso; sem a barra enquanto não terminou", () => {
    const { rerender } = render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    const bar = screen.getByRole("region", { name: "Fechar período" });
    expect(within(bar).getByText("Fechar 1 a 15 dez")).toBeInTheDocument();
    expect(within(bar).getByText("O período terminou ontem")).toBeInTheDocument();
    rerender(<ManagementView view={view} owner periodKey="atual" payroll={payroll({ open: open({ closable: false }) })} />);
    expect(screen.queryByRole("region", { name: "Fechar período" })).toBeNull();
  });

  it("os chips seguem o período de fechamento", () => {
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    const nav = screen.getByRole("navigation", { name: "Período" });
    expect(within(nav).getByRole("link", { name: "1 a 15 dez" })).toHaveAttribute("href", "/gestao?p=atual");
    expect(within(nav).getByRole("link", { name: "Anterior" })).toHaveAttribute("href", "/gestao?p=anterior");
  });

  it("a folha confere cada profissional, mostra salário fora do sistema, aluguel no fim do mês e o total", async () => {
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Fechar 1 a 15 dez")).toBeInTheDocument();
    expect(within(sheet).getByText("Salário R$ 1.800 (fora do sistema)")).toBeInTheDocument();
    expect(within(sheet).getByText("Aluguel cobrado no fim do mês")).toBeInTheDocument();
    expect(within(sheet).getByText("− R$ 100 · Vale")).toBeInTheDocument();
    const total = within(sheet).getByText("Total a pagar").parentElement!;
    expect(within(total).getByText("R$ 3.041")).toBeInTheDocument();
    const lines = within(within(sheet).getByRole("list", { name: "Profissionais do fechamento" })).getAllByRole("listitem");
    expect(within(lines[0]!).getByText("R$ 1.424")).toBeInTheDocument();
    expect(within(lines[1]!).getByText("R$ 1.617")).toBeInTheDocument();
    expect(within(lines[2]!).getByText("R$ 0")).toBeInTheDocument();
  });

  it("'Fechar período' chama a ação com o início do período mostrado e avisa 'Período fechado'", async () => {
    actions.closePeriod.mockResolvedValue({ ok: true, data: { closingId: "c" } });
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Fechar período" }));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Período fechado"));
    expect(actions.closePeriod).toHaveBeenCalledWith({ periodStart: "2026-12-01" });
    expect(refresh).toHaveBeenCalled();
  });

  it("ALREADY_CLOSED: erro no toast e a tela recarrega", async () => {
    actions.closePeriod.mockResolvedValue({ ok: false, code: "ALREADY_CLOSED" });
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Fechar período" }));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith("ALREADY_CLOSED"));
    expect(notify.success).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("'+ Ajuste' lança desconto em centavos negativos com o motivo", async () => {
    actions.addAdjustment.mockResolvedValue({ ok: true, data: { id: "x" } });
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getAllByRole("button", { name: "+ Ajuste" })[0]!);
    fireEvent.change(within(sheet).getByLabelText("Valor (R$)"), { target: { value: "100,50" } });
    fireEvent.change(within(sheet).getByLabelText("Motivo"), { target: { value: "Vale" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Salvar ajuste" }));
    await waitFor(() => expect(actions.addAdjustment).toHaveBeenCalledWith(BIA, -10050, "Vale"));
    expect(notify.success).toHaveBeenCalledWith("Ajuste salvo");
  });

  it("ajuste manual pode ser removido; correção não tem 'remover'", async () => {
    actions.removeAdjustment.mockResolvedValue({ ok: true, data: undefined });
    const lines = open().lines;
    lines[0] = draft({
      adjustments: [{ id: null, amountCents: 4000, reason: "Correção de 1 a 15 nov", source: "correction" }],
      adjustCents: 4000,
      totalCents: 146400,
    });
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll({ open: open({ lines }) })} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("+ R$ 40 · Correção de 1 a 15 nov")).toBeInTheDocument();
    expect(within(sheet).getAllByRole("button", { name: /Remover ajuste/ })).toHaveLength(1);
    fireEvent.click(within(sheet).getByRole("button", { name: "Remover ajuste Vale" }));
    await waitFor(() => expect(actions.removeAdjustment).toHaveBeenCalledWith("adj-1"));
  });

  it("fechamento: '1 a pagar', Pago e Marcar pago; quitado vira 'Quitado'", () => {
    const { rerender } = render(
      <ManagementView view={view} owner periodKey="anterior" payroll={payroll({ open: open({ closable: false }), closings: [closing] })} />,
    );
    const card = screen.getByRole("region", { name: "Fechamento 1 a 15 dez" });
    expect(within(card).getByText("1 a pagar")).toBeInTheDocument();
    const rows = within(card).getAllByRole("listitem").filter((r) => r.textContent?.match(/Bia|Carla/));
    expect(within(rows[0]!).getAllByText("Pago").length).toBeGreaterThan(0);
    expect(within(rows[1]!).getByRole("button", { name: "Marcar pago" })).toBeInTheDocument();
    const quitado = { ...closing, lines: closing.lines.map((l) => ({ ...l, status: "paid" as const })) };
    rerender(<ManagementView view={view} owner periodKey="anterior" payroll={payroll({ open: open({ closable: false }), closings: [quitado] })} />);
    expect(screen.getByText("Quitado")).toBeInTheDocument();
  });

  it("'Marcar pago' abre a folha com a forma preferida da profissional e envia o pagamento", async () => {
    actions.markPaid.mockResolvedValue({ ok: true, data: { settled: false } });
    render(
      <ManagementView
        view={view}
        owner
        periodKey="anterior"
        payroll={payroll({
          open: open({ closable: false }),
          closings: [closing],
          payouts: { [CARLA]: { method: "cash", details: null } },
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Marcar pago" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Pagar Carla · R$ 1.617")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Dinheiro" })).toHaveAttribute("aria-pressed", "true");
    expect(within(sheet).getByRole("button", { name: "Pix" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(within(sheet).getByRole("button", { name: "Confirmar pagamento" }));
    await waitFor(() => expect(actions.markPaid).toHaveBeenCalled());
    const [id, form] = actions.markPaid.mock.calls[0] as [string, FormData];
    expect(id).toBe("line-carla");
    expect(form.get("method")).toBe("cash");
    expect(form.get("date")).toBe("2026-12-16");
    expect(notify.success).toHaveBeenCalledWith("Pagamento registrado");
  });

  it("comprovante recusado: mensagem na folha e dá para confirmar sem ele", async () => {
    actions.markPaid.mockResolvedValue({ ok: false, code: "RECEIPT_INVALID" });
    render(<ManagementView view={view} owner periodKey="anterior" payroll={payroll({ open: open({ closable: false }), closings: [closing] })} />);
    fireEvent.click(screen.getByRole("button", { name: "Marcar pago" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Confirmar pagamento" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Envie uma foto ou print de até 2 MB");
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("gerente: nada de fechamento renderiza, mesmo que os dados cheguem", () => {
    render(
      <ManagementView
        view={{ ...view, seeMoney: false }}
        owner={false}
        periodKey="atual"
        payroll={payroll({ closings: [closing] })}
      />,
    );
    expect(screen.queryByRole("region", { name: "Fechar período" })).toBeNull();
    expect(screen.queryByRole("region", { name: /Fechamento/ })).toBeNull();
    expect(screen.queryByText("Fechamentos anteriores")).toBeNull();
    expect(screen.queryByRole("link", { name: "Anterior" })).toBeNull();
  });

  it("comissão desligada (sem fechamento): Gestão do 2A inalterada", () => {
    render(<ManagementView view={view} owner periodKey="atual" payroll={null} />);
    expect(screen.queryByRole("region", { name: "Fechar período" })).toBeNull();
    expect(screen.getByRole("link", { name: "Este mês" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mês passado" })).toBeInTheDocument();
  });

  it("a exportação leva as datas do período de fechamento", () => {
    render(<ManagementView view={view} owner periodKey="atual" payroll={payroll()} />);
    fireEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    return screen.findByRole("link", { name: /PDF/ }).then((a) => expect(a).toHaveAttribute("href", "/gestao/imprimir?p=2026-12-01_2026-12-15"));
  });
});
