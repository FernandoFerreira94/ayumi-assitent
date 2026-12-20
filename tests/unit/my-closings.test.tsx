import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyNumbers } from "@/features/management/load";
import type { ClosingLine, ClosingRecord } from "@/features/payroll/queries";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const { MyNumbersView } = await import("@/features/management/ui/MyNumbersView");

const BIA = "11111111-1111-4111-8111-111111111111";

const line = (over: Partial<ClosingLine> = {}): ClosingLine => ({
  id: "line-1",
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
  detail: {
    services: [
      { name: "Alongamento", count: 16 },
      { name: "Pé e mão", count: 14 },
      { name: "Esmaltação", count: 8 },
    ],
    days: [
      { date: "2026-12-02", count: 5 },
      { date: "2026-12-03", count: 4 },
    ],
  },
  status: "paid",
  paidAt: new Date("2026-12-16T15:00:00-03:00"),
  paidMethod: "pix",
  note: null,
  receiptId: "rec-1",
  adjustments: [],
  ...over,
});

const closing = (id: string, start: string, end: string, l: ClosingLine): ClosingRecord => ({
  id,
  period: { start, end },
  closedAt: new Date("2026-12-16T13:00:00-03:00"),
  status: l.status === "paid" ? "settled" : "open",
  lines: [l],
});

const base: MyNumbers = {
  period: { from: "2026-12-01", to: "2026-12-16", label: "dezembro" },
  today: "2026-12-16",
  showMoney: true,
  bond: "partner",
  shareCents: 142400,
  rentCents: null,
  prevShareCents: 130400,
  broughtCents: null,
  prevBroughtCents: null,
  appointments: 38,
  occupancyPct: 80,
  noShowPct: 3,
  prevNoShowPct: 5,
  hoursSummary: "Ter a Sáb",
  nextOff: null,
  dueReturns: 0,
  closings: [
    closing("c-dez", "2026-12-01", "2026-12-15", line()),
    closing(
      "c-nov",
      "2026-11-16",
      "2026-11-30",
      line({ id: "line-2", appointments: 41, totalCents: 130400, status: "due", paidAt: null, paidMethod: null, receiptId: null }),
    ),
  ],
  payout: { method: "pix", details: "bia@email.com" },
  openedClosing: null,
  receipts: null,
};

const view = (over: Partial<MyNumbers> = {}, openClosingId: string | null = null) =>
  render(<MyNumbersView data={{ ...base, ...over }} prevLabel="novembro" periodKey="atual" openClosingId={openClosingId} />);

describe("Meus números: fechamentos", () => {
  beforeEach(() => {
    window.matchMedia ??= (q: string) =>
      ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList;
  });

  it("lista cada fechamento com 'Recebido' (verde) ou 'A receber' (âmbar)", () => {
    view();
    const section = screen.getByRole("region", { name: "Fechamentos" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("1 a 15 dez")).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/Pix em 16\/12/)).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/^R\$\s1\.424$/)).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Recebido")).toHaveClass("text-ok");
    expect(within(rows[1]!).getByText("A receber")).toHaveClass("text-wait");
  });

  it("tocar abre o relatório do período com os valores e os botões", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /1 a 15 dez/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Você recebeu")).toBeInTheDocument();
    expect(within(sheet).getByText(/Pix em 16\/12 · comprovante anexado/)).toBeInTheDocument();
    expect(within(sheet).getByText("Recebido dos clientes").nextElementSibling).toHaveTextContent(/R\$\s3\.560/);
    expect(within(sheet).getByText("Sua parte").nextElementSibling).toHaveTextContent(/R\$\s1\.424/);
    expect(within(sheet).getByText("Ajustes").nextElementSibling).toHaveTextContent(/R\$\s0/);
    expect(within(sheet).getByText(/Alongamento 16 · Pé e mão 14 · Esmaltação 8/)).toBeInTheDocument();
    expect(within(sheet).getByText(/02\/12/)).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Ver comprovante" })).toHaveAttribute("href", "/api/payroll/receipts/rec-1");
    expect(within(sheet).getByRole("link", { name: "Recibo (PDF)" })).toHaveAttribute(
      "href",
      `/fechamentos/c-dez/recibo/${BIA}`,
    );
  });

  it("sem pagamento registrado: sem recibo nem comprovante", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /16 a 30 nov/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("A receber", { selector: "p" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: "Recibo (PDF)" })).toBeNull();
    expect(within(sheet).queryByRole("link", { name: "Ver comprovante" })).toBeNull();
  });

  it("?fechamento=<id> abre a folha do fechamento certo", async () => {
    view({}, "c-nov");
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("16 a 30 nov")).toBeInTheDocument();
  });

  it("?fechamento=<id> de um fechamento fora da lista dos 12: abre a folha dele (openedClosing)", async () => {
    const old = closing("c-velho", "2025-01-01", "2025-01-15", line({ id: "line-9", status: "due", paidAt: null, paidMethod: null, receiptId: null }));
    view({ openedClosing: old }, "c-velho");
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("1 a 15 jan 2025")).toBeInTheDocument();
    // a lista continua só com os da lista
    expect(within(screen.getByRole("region", { name: "Fechamentos", hidden: true })).getAllByRole("listitem", { hidden: true })).toHaveLength(2);
  });

  it("id que não é nem da lista nem o aberto: nada abre", () => {
    view({}, "c-qualquer");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("comissão desligada: sem a seção Fechamentos nem 'Como recebo'", () => {
    view({ showMoney: false, closings: null, payout: null, shareCents: null, prevShareCents: null });
    expect(screen.queryByRole("region", { name: "Fechamentos" })).toBeNull();
    expect(screen.queryByText("Como recebo")).toBeNull();
  });

  it("Como recebo: a forma dela e o recado para mudar", () => {
    view();
    const card = screen.getByRole("region", { name: "Como recebo" });
    expect(within(card).getByText("Pix · bia@email.com")).toBeInTheDocument();
    expect(within(card).getByText("Para mudar, fale com a dona do estabelecimento.")).toBeInTheDocument();
  });

  it("variação de faltas sobre o período anterior: menos faltas é bom (verde, seta para baixo)", () => {
    view();
    expect(screen.getByText(/^▼ 2 pontos sobre novembro$/)).toHaveClass("text-ok");
    view({ noShowPct: 8 });
    expect(screen.getByText(/^▲ 3 pontos sobre novembro$/)).toHaveClass("text-fail");
  });

  it("sem faltas no período anterior ou iguais: sem variação", () => {
    view({ prevNoShowPct: null });
    expect(screen.queryByText(/pontos sobre/)).toBeNull();
  });
});
