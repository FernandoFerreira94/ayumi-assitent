import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftLine } from "@/features/payroll/compute";
import type { TeamLine, TeamPaymentsView, TeamRow } from "@/features/payroll/team-view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const notify = { success: vi.fn(), error: vi.fn(), problem: vi.fn() };
vi.mock("@/components/feedback/toast", () => ({ notify }));
const actions = {
  addAdjustment: vi.fn(),
  removeAdjustment: vi.fn(),
  closePeriod: vi.fn(),
  payPixCode: vi.fn(),
  markPaid: vi.fn(),
  undoPaid: vi.fn(),
};
vi.mock("@/features/payroll/actions", () => actions);
const writeText = vi.fn();

const { TeamPaymentsTab } = await import("@/features/payroll/ui/team/TeamPaymentsTab");

const BIA = "11111111-1111-4111-8111-111111111111";
const ELIS = "33333333-3333-4333-8333-333333333333";

const draft: DraftLine = {
  professionalId: BIA,
  name: "Bia",
  bond: "employee",
  appointments: 32,
  receivedCents: 420000,
  shareCents: 168000,
  rentCents: 0,
  heldCents: 0,
  salaryCents: null,
  adjustments: [{ id: "adj-1", amountCents: -5000, reason: "vale do dia 08", source: "manual" }],
  adjustCents: -5000,
  totalCents: 163000,
  direction: "pay",
  detail: { services: [{ name: "Corte", count: 32 }], days: [] },
};

const openRow = (over: Partial<TeamRow> = {}): TeamRow => ({
  professionalId: BIA,
  name: "Bia",
  bond: "employee",
  periodLabel: "1 a 15 dez",
  period: { start: "2026-12-01", end: "2026-12-15" },
  status: "due_today",
  totalCents: 163000,
  direction: "pay",
  lineId: null,
  draft,
  closable: true,
  rate: "comissão 40%",
  closed: null,
  ...over,
});

const teamLine = (over: Partial<TeamLine> = {}): TeamLine => ({
  id: "line-bia",
  closingId: "closing-1",
  period: { start: "2026-12-01", end: "2026-12-15" },
  professionalId: BIA,
  name: "Bia",
  bond: "employee",
  appointments: 32,
  receivedCents: 420000,
  shareCents: 168000,
  rentCents: 0,
  salaryCents: null,
  adjustCents: -5000,
  totalCents: 163000,
  direction: "pay",
  detail: { services: [], days: [] },
  status: "due",
  paidAt: null,
  paidMethod: null,
  note: null,
  receiptId: null,
  adjustments: [],
  ...over,
});

const closedRow = (): TeamRow => openRow({ status: "closed_due", lineId: "line-bia", draft: null, rate: null, closable: false, closed: teamLine() });

const rentRow = openRow({
  professionalId: ELIS,
  name: "Elis",
  bond: "rent",
  status: "receive",
  direction: "receive",
  totalCents: 15000,
  periodLabel: "14 a 20 dez",
  period: { start: "2026-12-14", end: "2026-12-20" },
  closable: false,
  rate: null,
  draft: { ...draft, professionalId: ELIS, name: "Elis", bond: "rent", rentCents: 15000, shareCents: 0, totalCents: 15000, direction: "receive", adjustments: [], adjustCents: 0 },
});

const view = (over: Partial<TeamPaymentsView> = {}): TeamPaymentsView => ({
  today: "2026-12-15",
  totalPayCents: 163000,
  dueThisWeek: 1,
  openCount: 0,
  rows: [openRow(), rentRow],
  paidThisMonth: [],
  history: [],
  payouts: { [BIA]: { method: "pix", details: "+5511988884321" } },
  ...over,
});

const sheet = () => screen.findByRole("dialog");
const rowOf = (name: string) => within(screen.getByRole("list", { name: "Próximos pagamentos" })).getByRole("button", { name: new RegExp(name) });

describe("aba Equipe de Pagamentos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia ??= (q: string) =>
      ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList;
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
  });

  it("total a pagar, 'Vence hoje' e a linha de quem aluga como 'A receber'", () => {
    render(<TeamPaymentsTab view={view()} />);
    expect(screen.getByRole("region", { name: "Resumo da equipe" })).toHaveTextContent("R$ 1.630");
    expect(screen.getByText("1 vence esta semana · 0 em aberto")).toBeInTheDocument();
    expect(rowOf("Bia")).toHaveTextContent("Vence hoje");
    expect(rowOf("Bia")).toHaveTextContent("Funcionária · 1 a 15 dez");
    expect(rowOf("Elis")).toHaveTextContent("A receber");
    expect(rowOf("Elis")).toHaveTextContent("R$ 150");
  });

  it("sem nada a acertar, diz isso em uma linha", () => {
    render(<TeamPaymentsTab view={view({ rows: [], totalPayCents: 0 })} />);
    expect(screen.getByText("Nada a pagar agora.")).toBeInTheDocument();
  });

  it("período que ainda não terminou não pode ser pago", async () => {
    render(<TeamPaymentsTab view={view({ rows: [openRow({ closable: false })] })} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    expect(within(s).getByText("Dá para pagar a partir de 16 dez.")).toBeInTheDocument();
    expect(within(s).queryByRole("button", { name: /^Pagar/ })).toBeNull();
  });

  it("'Pagar' fecha o período uma vez só e depois mostra o Pix da linha", async () => {
    let finish!: (v: unknown) => void;
    actions.closePeriod.mockReturnValue(new Promise((r) => (finish = r)));
    actions.payPixCode.mockResolvedValue({ ok: true, data: { code: "000201PIX", keyMasked: "celular final 4321", cents: 163000 } });
    const { rerender } = render(<TeamPaymentsTab view={view()} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    expect(within(s).getByText("comissão 40%", { exact: false })).toBeInTheDocument();
    const pagar = within(s).getByRole("button", { name: "Pagar R$ 1.630" });
    fireEvent.click(pagar);
    fireEvent.click(pagar);
    expect(pagar).toBeDisabled();
    expect(actions.closePeriod).toHaveBeenCalledTimes(1);
    expect(actions.closePeriod).toHaveBeenCalledWith({ professionalId: BIA, periodStart: "2026-12-01" });
    finish({ ok: true, data: { closingId: "closing-1", lineId: "line-bia" } });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    rerender(<TeamPaymentsTab view={view({ rows: [closedRow()] })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Copiar Pix copia e cola" }));
    expect(actions.payPixCode).toHaveBeenCalledWith("line-bia");
    expect(writeText).toHaveBeenCalledWith("000201PIX");
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Pix copiado"));
    expect(screen.getByText("celular final 4321")).toBeInTheDocument();
  });

  it("já fechado por outra aba: avisa e atualiza", async () => {
    actions.closePeriod.mockResolvedValue({ ok: false, code: "ALREADY_CLOSED" });
    render(<TeamPaymentsTab view={view()} />);
    fireEvent.click(rowOf("Bia"));
    fireEvent.click(within(await sheet()).getByRole("button", { name: "Pagar R$ 1.630" }));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith("ALREADY_CLOSED"));
    expect(refresh).toHaveBeenCalled();
  });

  it("linha fechada abre com o Pix e 'Já paguei' leva ao registro do pagamento", async () => {
    actions.payPixCode.mockResolvedValue({ ok: false, code: "VALIDATION", field: "payout" });
    render(<TeamPaymentsTab view={view({ rows: [closedRow()] })} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    expect(await within(s).findByText(/Sem chave Pix/)).toBeInTheDocument();
    fireEvent.click(within(s).getByRole("button", { name: "Já paguei: marcar como pago" }));
    expect(await screen.findByRole("button", { name: "Confirmar pagamento" })).toBeInTheDocument();
  });

  it("linha fechada com total zero não pede Pix", async () => {
    render(<TeamPaymentsTab view={view({ rows: [{ ...closedRow(), totalCents: 0, closed: teamLine({ totalCents: 0 }) }] })} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    expect(within(s).getByRole("button", { name: "Já paguei: marcar como pago" })).toBeInTheDocument();
    expect(actions.payPixCode).not.toHaveBeenCalled();
    expect(within(s).queryByText("Gerando o Pix…")).toBeNull();
  });

  it("aluguel em aberto fala em receber, não em pagar", async () => {
    render(<TeamPaymentsTab view={view()} />);
    fireEvent.click(rowOf("Elis"));
    expect(within(await sheet()).getByText("Dá para receber a partir de 21 dez.")).toBeInTheDocument();
  });

  it("+ Ajuste grava para a profissional da folha", async () => {
    actions.addAdjustment.mockResolvedValue({ ok: true, data: { id: "a2" } });
    render(<TeamPaymentsTab view={view()} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    fireEvent.click(within(s).getByRole("button", { name: "+ Ajuste" }));
    const form = within(s).getByRole("form", { name: "Ajuste de Bia" });
    fireEvent.click(within(form).getByRole("button", { name: "Bônus" }));
    fireEvent.change(within(form).getByLabelText("Valor (R$)"), { target: { value: "40" } });
    fireEvent.change(within(form).getByLabelText("Motivo"), { target: { value: "bônus" } });
    fireEvent.click(within(form).getByRole("button", { name: "Salvar ajuste" }));
    await waitFor(() => expect(actions.addAdjustment).toHaveBeenCalledWith(BIA, 4000, "bônus"));
    expect(await within(s).findByRole("button", { name: "+ Ajuste" })).toBeInTheDocument();
  });

  it("remove o ajuste avulso pendente", async () => {
    actions.removeAdjustment.mockResolvedValue({ ok: true });
    render(<TeamPaymentsTab view={view()} />);
    fireEvent.click(rowOf("Bia"));
    const s = await sheet();
    fireEvent.click(within(s).getByRole("button", { name: "Remover ajuste vale do dia 08" }));
    await waitFor(() => expect(actions.removeAdjustment).toHaveBeenCalledWith("adj-1"));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Ajuste removido"));
    expect(refresh).toHaveBeenCalled();
  });

  it("pagos do mês abrem o resumo com o recibo; o histórico alcança os antigos", async () => {
    const paid = teamLine({ status: "paid", paidAt: new Date("2026-12-01T12:00:00-03:00"), paidMethod: "pix", period: { start: "2026-11-16", end: "2026-11-30" } });
    render(<TeamPaymentsTab view={view({ rows: [], paidThisMonth: [paid], history: [paid] })} />);
    const pagos = screen.getByRole("list", { name: "Pagos em dezembro" });
    expect(pagos).toHaveTextContent("16 a 30 nov · Pix · 01/12");
    expect(screen.getByRole("button", { name: "Histórico" })).toBeInTheDocument();
    fireEvent.click(within(pagos).getByRole("button", { name: /Bia/ }));
    expect(within(await sheet()).getByRole("link", { name: "Recibo" })).toHaveAttribute("href", `/fechamentos/closing-1/recibo/${BIA}`);
  });
});

describe("abas Salão e Equipe", () => {
  it("cada aba é um endereço e a atual fica marcada", async () => {
    const { SalonTeamSwitch } = await import("@/features/payments/ui/PaymentsTabs");
    render(<SalonTeamSwitch current="equipe" />);
    const nav = screen.getByRole("navigation", { name: "Salão ou Equipe" });
    expect(within(nav).getByRole("link", { name: "Salão" })).toHaveAttribute("href", "/pagamentos");
    expect(within(nav).getByRole("link", { name: "Equipe" })).toHaveAttribute("href", "/pagamentos?aba=equipe");
    expect(within(nav).getByRole("link", { name: "Equipe" })).toHaveAttribute("aria-current", "page");
  });
});
