import { within, act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const toast = { error: vi.fn(), success: vi.fn(), undoable: vi.fn(), problem: vi.fn(), warning: vi.fn() };
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
vi.mock("@/features/appointments/sync-warning", () => ({ warnSync: vi.fn() }));
vi.mock("@/features/appointments/reschedule-notice", () => ({ showRescheduleNotice: vi.fn() }));
vi.mock("@/features/payments/link-cleared", () => ({ notifyLinkCleared: vi.fn() }));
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

const pros = [
  { id: "p1", label: "Ana", color: "lav" as const, week: Array(7).fill({ opens: "09:00", closes: "18:00" }) },
  { id: "p2", label: "Bia", color: "rosa" as const, week: Array(7).fill({ opens: "09:00", closes: "18:00" }) },
];
const PHONE = "(11) 98765-0000";
const AT_10 = new Date("2030-01-07T10:00:00-03:00").toISOString();
const AT_11 = new Date("2030-01-07T11:00:00-03:00").toISOString();
const OK = { ok: true, data: { sync: null, moved: true, notice: null, linkCleared: false } } as never;

describe("arrastar confere antes de salvar", () => {
  // jsdom não tem PointerEvent: sem isso o fireEvent perde botão e posição
  beforeEach(() => {
    screenWidth(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
    vi.setSystemTime(new Date("2029-12-01T12:00:00-03:00"));
    window.PointerEvent = class extends MouseEvent {
      pointerId = 1;
    } as never;
    vi.clearAllMocks();
    vi.mocked(rescheduleAppointment).mockReset();
    vi.mocked(rescheduleAppointment).mockResolvedValue(OK);
  });
  afterEach(() => vi.useRealTimers());

  const two = (extra: Partial<Props> = {}) =>
    day({
      appointments: [{ ...appt("a", "p2", "rosa", 600), clientPhone: PHONE }],
      professionals: pros,
      ...extra,
    });

  function setup(extra: Partial<Props> = {}) {
    const view = render(two(extra));
    view.container.querySelector<HTMLElement>(".ag-grid")!.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 648, height: 1368 }) as DOMRect;
    return view;
  }
  const card = (name = /Cliente a/) => screen.getByRole("button", { name, hidden: true });
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  /** Segura o card (2ª coluna: x=300; x=100 é a 1ª) e solta `dy` px abaixo (80 px = 1 hora). */
  async function drag(x = 300, dy = 80, el: Element = card()) {
    fireEvent.pointerDown(el, { button: 0, clientX: 300, clientY: 400 });
    await wait(500);
    fireEvent.pointerMove(window, { clientX: x, clientY: 400 + dy });
    fireEvent.pointerUp(window, { clientX: x, clientY: 400 + dy });
    await wait(0);
  }
  const resumo = () => screen.getByRole("alertdialog", { name: "Remarcar para este horário?" });
  /** O vaul deixa a folha no DOM enquanto fecha; o que vale é o estado. */
  const aberta = () => document.querySelector('[role="alertdialog"][data-state="open"]');
  async function press(name: string) {
    await wait(600);
    fireEvent.click(screen.getByRole("button", { name }));
    await wait(1000);
  }

  it.each([
    ["com telefone", PHONE],
    ["sem telefone", ""],
  ])("soltar em outro horário abre a conferência (%s) e nada é salvo", async (_, clientPhone) => {
    setup({ appointments: [{ ...appt("a", "p2", "rosa", 600), clientPhone }] });
    await drag();
    expect(resumo()).toHaveTextContent("seg 07/01, 11:00");
    expect(resumo().querySelector("del")).toHaveTextContent("seg 07/01, 10:00");
    if (clientPhone) expect(screen.getByRole("checkbox", { name: "Avisar Cliente no WhatsApp" })).not.toBeChecked();
    else {
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(resumo()).toHaveTextContent("Cliente não tem WhatsApp");
    }
    expect(rescheduleAppointment).not.toHaveBeenCalled();
  });

  it("Remarcar salva com o começo de antes do arraste", async () => {
    setup();
    await drag();
    await press("Remarcar");
    expect(rescheduleAppointment).toHaveBeenCalledWith("a", "2030-01-07", "11:00", 60, false, undefined, false, undefined, AT_10);
    expect(aberta()).toBeNull();
  });

  it("soltar na coluna de outra mostra Profissional com antes e depois, numa pergunta só", async () => {
    setup();
    await drag(100, 0);
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(resumo()).toHaveTextContent("ProfissionalBiaAna");
    // Só a profissional mudou: o servidor não manda aviso, então não há caixa
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(rescheduleAppointment).not.toHaveBeenCalled();
    await press("Remarcar");
    expect(rescheduleAppointment).toHaveBeenCalledWith("a", "2030-01-07", "10:00", 60, false, undefined, false, "p1", AT_10);
  });

  it("mesma profissional: uma linha sem riscado; com menos de 2 ativas, sem a linha", async () => {
    const view = setup();
    await drag();
    expect(resumo()).toHaveTextContent("ProfissionalBia");
    expect(resumo().querySelectorAll("del")).toHaveLength(1);
    view.unmount();
    setup({ professionals: undefined });
    await drag();
    expect(resumo()).not.toHaveTextContent("Profissional");
  });

  it("pausa e expediente de quem recebe viram linhas do resumo", async () => {
    const week = Array(7).fill({ opens: "12:00", closes: "18:00", breakStart: "10:00", breakEnd: "10:30" });
    setup({ professionals: [{ ...pros[0], week }, pros[1]] });
    await drag(100, 0);
    expect(resumo()).toHaveTextContent("Pega sua pausa, das 10:00 às 10:30.");
    expect(resumo()).toHaveTextContent("Fica fora do expediente.");
  });

  it("Voltar devolve o bloco e não grava", async () => {
    setup();
    await drag(100, 80);
    expect(card()).toHaveAccessibleName(/11:00 a 12:00/);
    await press("Voltar");
    expect(rescheduleAppointment).not.toHaveBeenCalled();
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    expect(card().style.left).toContain("33.3333%");
  });

  it("só mudar a duração salva direto", async () => {
    setup();
    await drag(300, 0);
    await drag(300, 40, card().querySelector('[data-h="b"]')!);
    expect(aberta()).toBeNull();
    expect(rescheduleAppointment).toHaveBeenCalledWith("a", "2030-01-07", "10:00", 90, false, undefined, false, undefined, AT_10);
  });

  it("Desfazer sem aviso não abre a conferência", async () => {
    setup();
    await drag();
    await press("Remarcar");
    await act(async () => toast.undoable.mock.calls[0][1]());
    expect(aberta()).toBeNull();
    expect(rescheduleAppointment).toHaveBeenLastCalledWith("a", "2030-01-07", "10:00", 60, false, undefined, true, undefined, AT_11);
  });

  it("Desfazer depois de avisar abre a conferência com o que o resumo guardou", async () => {
    const view = setup();
    await drag();
    await wait(600);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    await wait(1000);
    // A agenda nova chega antes do toque no Desfazer: o alvo não sai dela
    view.rerender(two({ appointments: [{ ...appt("a", "p2", "rosa", 840), clientPhone: PHONE }] }));
    await act(async () => toast.undoable.mock.calls[0][1]());
    expect(resumo()).toHaveTextContent("seg 07/01, 10:00");
    expect(resumo().querySelector("del")).toHaveTextContent("seg 07/01, 11:00");
    expect(rescheduleAppointment).toHaveBeenCalledTimes(1);
    await press("Remarcar");
    expect(rescheduleAppointment).toHaveBeenLastCalledWith("a", "2030-01-07", "10:00", 60, false, undefined, true, undefined, AT_11);
  });

  it("arrastar outro bloco com a tela aberta devolve o primeiro e zera a caixa e a trava", async () => {
    setup({
      appointments: [
        { ...appt("a", "p2", "rosa", 600), clientPhone: PHONE },
        { ...appt("z", "p2", "rosa", 840), clientPhone: PHONE },
      ],
    });
    await drag();
    await wait(600);
    fireEvent.click(screen.getByRole("checkbox"));
    await drag(300, 80, card(/Cliente z/));
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    expect(resumo()).toHaveTextContent("seg 07/01, 15:00");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    expect(rescheduleAppointment).not.toHaveBeenCalled();
  });

  it("enquanto salva, o botão fica ocupado e não salva duas vezes", async () => {
    vi.mocked(rescheduleAppointment).mockReturnValue(new Promise(() => {}));
    setup();
    await drag();
    await press("Remarcar");
    const busy = screen.getByRole("button", { name: "Remarcando…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(rescheduleAppointment).toHaveBeenCalledTimes(1);
  });

  it("CHANGED: o bloco volta, avisa e recarrega a agenda", async () => {
    vi.mocked(rescheduleAppointment).mockResolvedValue({ ok: false, code: "CHANGED" } as never);
    setup();
    await drag();
    await press("Remarcar");
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    expect(toast.error).toHaveBeenCalledWith("CHANGED");
    expect(refresh).toHaveBeenCalled();
    expect(aberta()).toBeNull();
  });

  it("sem internet: a tela fica aberta com o aviso e dá para tentar de novo", async () => {
    setup();
    vi.mocked(rescheduleAppointment).mockRejectedValueOnce(new Error("offline"));
    await drag();
    await press("Remarcar");
    // Com o resumo aberto o bloco continua mostrando o horário escolhido
    expect(card()).toHaveAccessibleName(/11:00 a 12:00/);
    expect(aberta()).not.toBeNull();
    expect(within(resumo()).getByRole("alert")).toHaveTextContent(/internet|conexão/i);
    expect(toast.error).not.toHaveBeenCalled();
    await press("Remarcar");
    expect(rescheduleAppointment).toHaveBeenCalledTimes(2);
    expect(aberta()).toBeNull();
  });

  it("quem pediu SAIR: sem caixa e o resumo diz que nada é enviado", async () => {
    setup({ appointments: [{ ...appt("a", "p2", "rosa", 600), clientPhone: PHONE, clientOptedOut: true }] });
    await drag();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(resumo()).toHaveTextContent("Cliente pediu para não receber mensagens. Nada é enviado.");
  });

  /** Seta para baixo (15 min) e a espera do teclado antes de abrir o resumo. */
  async function arrow(name = /Cliente a/) {
    fireEvent.keyDown(card(name), { key: "ArrowDown" });
    await wait(600);
  }

  it("teclado + Voltar: o bloco volta ao horário antigo e o próximo movimento parte dele", async () => {
    setup();
    await arrow();
    await press("Voltar");
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    await arrow();
    expect(resumo().querySelector("del")).toHaveTextContent("seg 07/01, 10:00");
    await press("Remarcar");
    expect(rescheduleAppointment).toHaveBeenCalledWith("a", "2030-01-07", "10:15", 60, false, undefined, false, undefined, AT_10);
  });

  it("teclado em dois blocos: o primeiro volta ao lugar", async () => {
    setup({
      appointments: [
        { ...appt("a", "p2", "rosa", 600), clientPhone: PHONE },
        { ...appt("z", "p2", "rosa", 840), clientPhone: PHONE },
      ],
    });
    fireEvent.keyDown(card(), { key: "ArrowDown" });
    await arrow(/Cliente z/);
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    await press("Voltar");
    expect(card()).toHaveAccessibleName(/10:00 a 11:00/);
    expect(card(/Cliente z/)).toHaveAccessibleName(/14:00 a 15:00/);
  });

  it("teclado depois de uma mudança já salva: Voltar mantém o que foi salvo", async () => {
    setup();
    await drag(100, -80);
    await press("Remarcar");
    await arrow();
    await press("Voltar");
    expect(card()).toHaveAccessibleName(/09:00 a 10:00/);
    expect(card().style.left).not.toContain("33.3333%");
  });

  it("troca só de profissional diz que nenhuma mensagem é enviada", async () => {
    setup();
    await drag(100, 0);
    expect(resumo()).toHaveTextContent("Nenhuma mensagem é enviada.");
  });

  it("a alça de cima muda começo e duração: o resumo mostra as duas", async () => {
    setup();
    await drag(300, 0);
    await drag(300, -40, card().querySelector('[data-h="t"]')!);
    expect(resumo()).toHaveTextContent("Duração1h1h30");
    expect([...resumo().querySelectorAll("del")].map((d) => d.textContent)).toContain("1h");
  });

  it("soltar na própria coluna no mesmo horário não faz nada", async () => {
    setup();
    await drag(320, 0);
    expect(aberta()).toBeNull();
    expect(rescheduleAppointment).not.toHaveBeenCalled();
  });
});
