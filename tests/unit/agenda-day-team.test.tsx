import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/features/appointments/actions", () => ({ rescheduleAppointment: vi.fn() }));
vi.mock("@/features/appointments/AppointmentCard", () => ({ AppointmentCard: () => null }));
vi.mock("@/features/blocks/BlockCard", () => ({ BlockCard: () => null }));
vi.mock("@/features/appointments/ReservedAsk", () => ({ ReservedAsk: () => null }));
vi.mock("@/features/appointments/NewAppointmentSheet", () => ({
  NewAppointmentSheet: (p: { professionalId?: string; openKey?: number }) => (
    <output data-testid="agendar" data-pro={p.professionalId} data-key={p.openKey} />
  ),
}));

const { AgendaDay } = await import("@/features/appointments/AgendaDay");
const { rescheduleAppointment } = await import("@/features/appointments/actions");
type Props = Parameters<typeof AgendaDay>[0];

function screenWidth(wide: boolean) {
  window.matchMedia = (q: string) =>
    ({
      matches: wide && q.includes("min-width"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
}

const appt = (id: string, professionalId: string, proColor: "lav" | "rosa" | "verde", start: number) => ({
  kind: "appointment" as const,
  id,
  start,
  end: start + 60,
  clientId: `c-${id}`,
  clientName: `Cliente ${id}`,
  clientPhone: "",
  serviceId: "s",
  serviceName: "Unha",
  price: "R$ 50,00",
  priceCents: 5000,
  status: "confirmed" as const,
  color: "mel",
  proColor,
  discount: null,
  notes: null,
  payment: { paid: null, paidCents: 0, requestedCents: null } as never,
  professionalId,
});

const shift = { start: 9 * 60, end: 18 * 60 };
const columns = [
  { id: "p1", label: "Ana", color: "lav" as const, count: 1, shift },
  { id: "p2", label: "Bia", color: "rosa" as const, count: 3, shift },
  { id: "p3", label: "Carla", color: "verde" as const, count: 0, shift: null },
];

function day(extra: Partial<Props> = {}) {
  return (
    <AgendaDay
      date="2030-01-07"
      win={{ start: 6 * 60, end: 23 * 60 }}
      hours={shift}
      appointments={[appt("a", "p2", "rosa", 600)]}
      blocks={[{ kind: "block", id: "b", start: 720, end: 780, reason: "Feriado", professionalId: null }]}
      nowMin={null}
      clients={[]}
      services={[]}
      week={[]}
      professionalId="p1"
      team={{ columns }}
      {...extra}
    />
  );
}

describe("linha do dia em colunas por profissional", () => {
  beforeEach(() => screenWidth(true));

  it("tem um cabeçalho por profissional com o total do dia", () => {
    render(day());
    const heads = screen.getAllByRole("columnheader");
    expect(heads).toHaveLength(3);
    expect(heads[1]).toHaveTextContent("Bia");
    expect(heads[1]).toHaveTextContent("3 hoje");
  });

  it("card usa a cor da profissional e fica na coluna dela", () => {
    render(day());
    const card = screen.getByRole("button", { name: /Cliente a/ });
    expect(card).toHaveAttribute("data-color", "rosa");
    // segunda de três colunas (o jsdom resolve o calc)
    expect(card.style.left).toContain("33.3333%");
  });

  it("bloqueio do estabelecimento todo atravessa todas as colunas", () => {
    render(day());
    const block = screen.getByRole("button", { name: /Feriado/ });
    expect(block.style.left).toBe("48px");
    expect(block.style.width).toBe("calc(100% - 51px)");
  });

  it("hachura a coluna de quem folga e as horas fora do expediente", () => {
    const { container } = render(day());
    expect(container.querySelectorAll('.ag-col-off[data-pro="p3"]')).toHaveLength(1);
    expect(container.querySelectorAll('.ag-col-off[data-pro="p1"]')).toHaveLength(2);
  });

  it("tocar no vazio de uma coluna abre o agendar com a profissional dela", () => {
    const { container } = render(day());
    const grid = container.querySelector<HTMLElement>(".ag-grid")!;
    grid.getBoundingClientRect = () => ({ left: 0, top: 0, width: 648, height: 1368 }) as DOMRect;
    // 48 px de horas + 3 colunas de 200 px: x=300 cai na segunda; y=640 px = 14:00
    fireEvent.click(grid, { clientX: 300, clientY: 640 });
    expect(screen.getByTestId("agendar")).toHaveAttribute("data-pro", "p2");
  });

  it("no celular, em Todas, não há colunas: vira a lista do dia", () => {
    screenWidth(false);
    render(day());
    expect(screen.queryByRole("columnheader")).toBeNull();
    expect(screen.getByRole("button", { name: "10:00, Cliente a, Unha, com Bia, confirmado" })).toBeInTheDocument();
  });

  it("filtrada em uma profissional (sem colunas), o card segue a cor dela", () => {
    screenWidth(false);
    render(day({ team: undefined }));
    expect(screen.getByRole("button", { name: /Cliente a/ })).toHaveAttribute("data-color", "rosa");
  });

  it("cada coluna tem no mínimo 220 px e a largura da linha do dia segue a equipe", () => {
    const { container, unmount } = render(day());
    expect(container.querySelector<HTMLElement>(".ag-grid")!.style.minWidth).toBe("708px");
    expect(container.querySelector(".ag-day")).toHaveAttribute("data-agenda-cols", "3+");
    unmount();
    const two = render(day({ team: { columns: columns.slice(0, 2) } }));
    expect(two.container.querySelector(".ag-day")).toHaveAttribute("data-agenda-cols", "2");
  });

  it("no modo colunas a hora fica numa faixa própria, fixa na rolagem lateral", () => {
    const { container } = render(day());
    expect(container.querySelector(".ag-hours")).toHaveTextContent("09:00");
  });

  it("sem equipe (Individual) o card segue a cor do serviço", () => {
    render(day({ team: undefined, appointments: [{ ...appt("a", "p2", "rosa", 600), proColor: undefined }] }));
    expect(screen.queryByRole("columnheader")).toBeNull();
    expect(screen.getByRole("button", { name: /Cliente a/ })).toHaveAttribute("data-color", "mel");
  });
});

describe("arrastar para outra coluna", () => {
  // jsdom não tem PointerEvent: sem isso o fireEvent perde botão e posição
  beforeEach(() => {
    screenWidth(true);
    vi.useFakeTimers();
    window.PointerEvent = class extends MouseEvent {
      pointerId = 1;
    } as never;
    vi.mocked(rescheduleAppointment).mockReset();
    vi.mocked(rescheduleAppointment).mockResolvedValue({ ok: false, code: "UNKNOWN" } as never);
  });
  afterEach(() => vi.useRealTimers());

  /** Segura o card da Bia (2ª coluna) e solta em x (colunas de 200 px depois dos 48 px das horas). */
  function dragTo(x: number) {
    const { container } = render(day());
    container.querySelector<HTMLElement>(".ag-grid")!.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 648, height: 1368 }) as DOMRect;
    fireEvent.pointerDown(screen.getByRole("button", { name: /Cliente a/ }), { button: 0, clientX: 300, clientY: 400 });
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.pointerMove(window, { clientX: x, clientY: 400 });
    fireEvent.pointerUp(window, { clientX: x, clientY: 400 });
  }

  it("pergunta antes e só então grava a nova profissional", () => {
    dragTo(100);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Passar para Ana?");
    expect(rescheduleAppointment).not.toHaveBeenCalled();
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Passar" })));
    expect(rescheduleAppointment).toHaveBeenCalledWith("a", "2030-01-07", "10:00", 60, false, undefined, false, "p1");
  });

  it("Voltar não grava nada e o card fica na coluna de antes", () => {
    dragTo(100);
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Voltar" })));
    expect(rescheduleAppointment).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Cliente a/, hidden: true }).style.left).toContain("33.3333%");
  });

  it("soltar na própria coluna no mesmo horário não faz nada", () => {
    dragTo(320);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(rescheduleAppointment).not.toHaveBeenCalled();
  });
});
