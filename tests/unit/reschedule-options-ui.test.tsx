import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const resched = vi.fn();
const offerSlots = vi.fn();
const error = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: (c: string) => error(c), success: vi.fn() } }));
vi.mock("@/features/appointments/actions", () => ({
  loadRescheduleOptions: (...a: unknown[]) => load(...a),
  rescheduleAppointment: (...a: unknown[]) => resched(...a),
  offerRescheduleSlots: (...a: unknown[]) => offerSlots(...a),
}));
vi.mock("@/features/appointments/sync-warning", () => ({ warnSync: vi.fn() }));
vi.mock("@/features/appointments/reschedule-notice", () => ({ showRescheduleNotice: vi.fn() }));

import { RescheduleOptions } from "@/features/appointments/RescheduleOptions";

// ReservedAsk (folha adaptável) lê matchMedia; jsdom não tem
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const loaded = {
  ok: true,
  data: {
    pref: null,
    durationMin: 60,
    options: [
      { date: "2030-01-10", time: "10:00", exact: false },
      { date: "2030-01-10", time: "11:00", exact: false },
    ],
  },
};
// `hidden`: depois que o resumo fecha, o vaul do jsdom deixa o fundo com aria-hidden
const slot = (t: string) => screen.getByRole("button", { name: new RegExp(`Remarcar para .* às ${t}`), hidden: true });
/** No jsdom a animação de saída do vaul nunca termina: a folha fechada fica na árvore, com data-state="closed". */
const conferenciaAberta = () => document.querySelector('[role="alertdialog"][data-state="open"]');

const atual = { date: "2030-01-09", time: "09:00" };
const SEEN = new Date("2030-01-09T09:00:00-03:00").toISOString();
/** O botão final só vale 500 ms depois de aparecer. */
function confirmar() {
  act(() => void vi.advanceTimersByTime(500));
  fireEvent.click(screen.getByRole("button", { name: /^Remarcar$/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["performance"] });
  load.mockResolvedValue(loaded);
});
afterEach(() => vi.useRealTimers());

describe("RescheduleOptions", () => {
  it("marca o horário tocado como Selecionado, inclusive depois de Voltar", async () => {
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("11:00"));
    expect(slot("11:00")).toHaveAttribute("aria-pressed", "true");
    expect(slot("10:00")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByText("Selecionado")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(slot("11:00")).toHaveAttribute("aria-pressed", "true");
  });

  it("em erro avisa, recarrega a lista e limpa a seleção", async () => {
    resched.mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    confirmar();
    await waitFor(() => expect(error).toHaveBeenCalledWith("SLOT_TAKEN"));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await screen.findByText("11:00");
    expect(screen.queryByText("Selecionado")).toBeNull();
    for (const b of screen.getAllByRole("button", { name: /Remarcar para/, hidden: true }))
      expect(b).not.toHaveAttribute("aria-pressed", "true");
  });

  it("dois toques seguidos em Remarcar chamam a ação uma vez", async () => {
    let done!: (v: unknown) => void;
    resched.mockReturnValue(new Promise((r) => (done = r)));
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    act(() => void vi.advanceTimersByTime(500));
    const yes = screen.getByRole("button", { name: /^Remarcar$/ });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(resched).toHaveBeenCalledTimes(1);
    done({ ok: true, data: { sync: { status: "off" }, moved: true, notice: null } });
    await waitFor(() => expect(screen.queryByText("Selecionado")).toBeNull());
  });

  it("pedido de cancelar: diz que pediu para cancelar e mantém os horários sugeridos", async () => {
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" cancelAsked />);
    await screen.findByText("10:00");
    expect(screen.getByText("Pediu para cancelar.")).toBeInTheDocument();
    expect(screen.queryByText(/Pediu para remarcar/)).toBeNull();
    expect(slot("11:00")).toBeInTheDocument();
  });

  it("mostra as mensagens da cliente na ordem, com o trecho do dia em destaque", async () => {
    load.mockResolvedValue({
      ...loaded,
      data: {
        ...loaded.data,
        messages: [
          { body: "Vou precisar remarcar", at: new Date("2026-12-21T12:00:00Z"), phrase: null },
          { body: "Desculpa", at: new Date("2026-12-21T12:01:00Z"), phrase: null },
          { body: "Pode ser quinta feira?", at: new Date("2026-12-21T12:02:00Z"), phrase: [9, 21] },
        ],
      },
    });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" />);
    await screen.findByText("Desculpa");
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items.slice(0, 3).map((t) => t?.split(/\d{2}:\d{2}/)[0])).toEqual([
      "Vou precisar remarcar",
      "Desculpa",
      "Pode ser quinta feira?",
    ]);
    expect(screen.getByText("quinta feira").tagName).toBe("MARK");
  });

  it("com 1 horário escolhido os dois botões estão ativos; com 2 ou mais só 'Perguntar'", async () => {
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    expect(screen.queryByRole("button", { name: /Perguntar ao cliente/ })).toBeNull();
    fireEvent.click(slot("10:00"));
    expect(screen.getByRole("button", { name: "Perguntar ao cliente (1 horário)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Remarcar direto" })).toBeEnabled();
    fireEvent.click(slot("11:00"));
    expect(screen.getByRole("button", { name: "Perguntar ao cliente (2 horários)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Remarcar direto" })).toBeDisabled();
  });

  it("Perguntar ao cliente manda os horários marcados e avisa", async () => {
    offerSlots.mockResolvedValue({ ok: true, data: { result: "sent" } });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(slot("11:00"));
    fireEvent.click(screen.getByRole("button", { name: /Perguntar ao cliente/ }));
    await waitFor(() =>
      expect(offerSlots).toHaveBeenCalledWith({
        id: "a1",
        slots: [
          { date: "2030-01-10", time: "10:00" },
          { date: "2030-01-10", time: "11:00" },
        ],
      }),
    );
  });

  it("oferta aberta mostra 'Opções enviadas às hh:mm'", async () => {
    load.mockResolvedValue({
      ...loaded,
      data: { ...loaded.data, offer: { status: "open", at: new Date("2030-01-09T15:00:00Z"), chosen: null } },
    });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
    expect(await screen.findByText(/Opções enviadas às 12:00/)).toBeInTheDocument();
  });

  it("cliente escolheu: mostra o horário e o botão 'Remarcar para este'", async () => {
    load.mockResolvedValue({
      ...loaded,
      data: {
        ...loaded.data,
        offer: { status: "chosen", at: new Date("2030-01-09T15:00:00Z"), chosen: { date: "2030-01-10", time: "11:00" } },
      },
    });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" />);
    expect(await screen.findByText(/Ana escolheu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remarcar para este" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("cliente respondeu 'nenhum desses': o painel diz e pede outros horários", async () => {
    load.mockResolvedValue({
      ...loaded,
      data: { ...loaded.data, offer: { status: "declined", at: new Date("2030-01-09T15:00:00Z"), chosen: null } },
    });
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" />);
    expect(await screen.findByText(/Ana disse que nenhum desses horários serve/)).toBeInTheDocument();
  });

  it.each([
    ["com telefone", false, "Ana ainda não sabe da mudança. Marque abaixo se quiser avisar agora."],
    ["sem telefone", true, "Ana não tem WhatsApp. Avise por onde vocês conversam."],
  ])("Remarcar direto, %s: conferência com antes e depois", async (_n, noPhone, texto) => {
    render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana Souza" noPhone={noPhone} />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    const tela = within(screen.getByRole("alertdialog", { name: "Remarcar para este horário?" }));
    expect(tela.getByText("qua 09/01, 09:00").tagName).toBe("DEL");
    expect(tela.getByText("qui 10/01, 10:00")).toBeInTheDocument();
    expect(tela.getByText("Escova")).toBeInTheDocument();
    expect(tela.getByText("R$ 90,00")).toBeInTheDocument();
    expect(tela.getByText(texto)).toBeInTheDocument();
    expect(!!tela.queryByRole("checkbox", { name: "Avisar Ana no WhatsApp" })).toBe(!noPhone);
    expect(resched).not.toHaveBeenCalled();
  });

  it("Voltar mantém a seleção e devolve o foco ao botão", async () => {
    render(<RescheduleOptions id="a1" servico="Escova" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("11:00"));
    const direto = screen.getByRole("button", { name: "Remarcar direto" });
    direto.focus();
    fireEvent.click(direto);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(direto).toHaveFocus());
    expect(direto).toBeInTheDocument();
    expect(slot("11:00")).toHaveAttribute("aria-pressed", "true");
  });

  it.each([
    ["2 ativos", "Bia"],
    ["1 ativo", undefined],
  ])("%s: linha de quem atende só em equipe, com os avisos do expediente dela", async (_n, professional) => {
    const day = { opens: "09:00", closes: "10:30", breakStart: "10:00", breakEnd: "10:30" };
    load.mockResolvedValue({ ok: true, data: { ...loaded.data, professional, week: Array(7).fill(day) } });
    render(<RescheduleOptions id="a1" servico="Escova" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    const tela = within(screen.getByRole("alertdialog", { name: "Remarcar para este horário?" }));
    expect(tela.queryByText("Profissional") !== null).toBe(!!professional);
    if (professional) expect(tela.getByText("Bia").parentElement!.querySelector("del")).toBeNull();
    expect(tela.getByText("Pega sua pausa, das 10:00 às 10:30.")).toBeInTheDocument();
    expect(tela.getByText("Fica fora do expediente.")).toBeInTheDocument();
  });

  it("horário mudou por fora (CHANGED): fecha, avisa e recarrega", async () => {
    resched.mockResolvedValue({ ok: false, code: "CHANGED" });
    render(<RescheduleOptions id="a1" servico="Escova" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    confirmar();
    await waitFor(() => expect(error).toHaveBeenCalledWith("CHANGED"));
    expect(refresh).toHaveBeenCalled();
    expect(conferenciaAberta()).toBeNull();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it("sem internet: fecha a conferência e avisa", async () => {
    resched.mockRejectedValue(new TypeError("fetch failed"));
    render(<RescheduleOptions id="a1" servico="Escova" current={atual} clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar direto" }));
    confirmar();
    await waitFor(() => expect(error).toHaveBeenCalledWith("NETWORK"));
    expect(conferenciaAberta()).toBeNull();
  });

  describe("a cliente disse dia e hora e o horário está livre", () => {
    const asked = {
      ...loaded,
      data: {
        ...loaded.data,
        pref: { date: "2030-01-10", time: "10:00", period: null },
        options: [
          { date: "2030-01-10", time: "10:00", exact: true },
          { date: "2030-01-10", time: "11:00", exact: false },
        ],
      },
    };
    const accept = () => screen.queryByRole("button", { name: "Aceitar Qui 10/01 às 10:00" });

    it("já vem selecionado e o botão grande aceita, sem perguntar à cliente", async () => {
      load.mockResolvedValue(asked);
      resched.mockResolvedValue({ ok: true, data: { sync: { status: "off" }, moved: true, notice: null } });
      render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
      await screen.findByText("Pedido pelo cliente");
      expect(slot("10:00")).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("button", { name: /Perguntar ao cliente/ })).toBeNull();
      fireEvent.click(accept()!);
      confirmar();
      await waitFor(() => expect(resched).toHaveBeenCalledWith("a1", "2030-01-10", "10:00", 60, false, undefined, false, undefined, SEEN));
    });

    it("tocar em outro horário troca a seleção que veio pronta", async () => {
      load.mockResolvedValue(asked);
      render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" />);
      await screen.findByText("Pedido pelo cliente");
      fireEvent.click(slot("11:00"));
      expect(slot("10:00")).toHaveAttribute("aria-pressed", "false");
      expect(accept()).toBeNull();
      expect(screen.getByRole("button", { name: "Perguntar ao cliente (1 horário)" })).toBeEnabled();
    });

    it("só o dia, pedido de cancelar ou opções já enviadas: nada vem selecionado", async () => {
      const cases = [
        [{ ...asked.data, pref: { date: "2030-01-10", time: null, period: null } }, false],
        [asked.data, true],
        [{ ...asked.data, offer: { status: "open", at: new Date("2030-01-09T15:00:00Z"), chosen: null } }, false],
      ] as const;
      for (const [data, cancelAsked] of cases) {
        load.mockResolvedValue({ ok: true, data });
        const { unmount } = render(<RescheduleOptions id="a1" servico="Escova" preco="R$ 90,00" current={atual} clientName="Ana" cancelAsked={cancelAsked} />);
        await screen.findByText("10:00");
        expect(slot("10:00")).toHaveAttribute("aria-pressed", "false");
        expect(accept()).toBeNull();
        unmount();
      }
    });
  });
});
