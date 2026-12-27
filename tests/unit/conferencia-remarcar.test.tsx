import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const edit = vi.fn();
const options = vi.fn();
const conferirEdicao = vi.fn();
const refresh = vi.fn();
const error = vi.fn();
const success = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: (c: string) => error(c), success: (t: string) => success(t) },
}));
vi.mock("@/features/appointments/actions", () => ({
  editAppointmentAction: (...a: unknown[]) => edit(...a),
  loadBookingOptions: (...a: unknown[]) => options(...a),
}));
vi.mock("@/features/conferencia/actions", () => ({ conferirEdicao: (...a: unknown[]) => conferirEdicao(...a) }));
vi.mock("@/features/appointments/sync-warning", () => ({ warnSync: vi.fn() }));
vi.mock("@/features/appointments/reschedule-notice", () => ({ showRescheduleNotice: vi.fn() }));
vi.mock("@/features/appointments/ReservedAsk", () => ({
  ReservedAsk: ({ open, onReplace }: { open: boolean; onReplace: (notify: boolean) => void }) =>
    open ? (
      <button type="button" onClick={() => onReplace(false)}>
        trocar reserva
      </button>
    ) : null,
}));

import { EditAppointmentSheet } from "@/features/appointments/EditAppointmentSheet";
import { conferenciaDaMudanca, type Mudanca } from "@/features/conferencia/texto";

// Terça e quarta no futuro
const DE = "2030-01-08";
const PARA = "2030-01-09";
const SEEN = new Date(`${DE}T14:00:00-03:00`).toISOString();
const AVISO = "Ana ainda não sabe da mudança. Marque abaixo se quiser avisar agora.";
const SEM_ZAP = "Ana não tem WhatsApp. Avise por onde vocês conversam.";

const mudanca = (extra: Partial<Mudanca> = {}): Mudanca => ({
  cliente: "Ana Souza",
  servico: "Escova",
  preco: "R$ 90,00",
  de: { date: DE, time: "14:00" },
  para: { date: PARA, time: "16:00" },
  podeAvisar: true,
  ...extra,
});

describe("conferenciaDaMudanca", () => {
  it("linha Duração só quando ela muda", () => {
    const l = conferenciaDaMudanca(mudanca({ duracao: { de: 60, para: 90 } })).linhas;
    expect(l).toContainEqual({ label: "Duração", value: "1h30", antes: "1h" });
    const igual = conferenciaDaMudanca(mudanca({ duracao: { de: 60, para: 60 } })).linhas;
    expect(igual.map((x) => x.label)).not.toContain("Duração");
  });

  it("antes e depois, valor e a caixa de aviso", () => {
    expect(conferenciaDaMudanca(mudanca())).toEqual({
      titulo: "Remarcar para este horário?",
      linhas: [
        { label: "Cliente", value: "Ana Souza" },
        { label: "Serviço", value: "Escova" },
        { label: "Quando", value: "qua 09/01, 16:00", antes: "ter 08/01, 14:00" },
        { label: "Valor", value: "R$ 90,00" },
      ],
      efeitos: [{ tom: "info", texto: AVISO }],
      caixa: "Avisar Ana no WhatsApp",
    });
  });

  it("sem telefone avisa que não tem WhatsApp; no passado não diz nada", () => {
    const sem = conferenciaDaMudanca(mudanca({ podeAvisar: false, semTelefone: true }));
    expect(sem.efeitos).toEqual([{ tom: "info", texto: SEM_ZAP }]);
    expect(sem.caixa).toBeUndefined();
    expect(conferenciaDaMudanca(mudanca({ podeAvisar: false })).efeitos).toEqual([]);
  });

  it("pausa e fora do expediente viram avisos; profissional com o antes", () => {
    const c = conferenciaDaMudanca(
      mudanca({
        pausa: "12:00 às 13:00",
        foraDoExpediente: true,
        de: { date: DE, time: "14:00", professional: "Bia" },
        para: { date: DE, time: "14:00", professional: "Marina" },
      }),
    );
    expect(c.efeitos.slice(1)).toEqual([
      { tom: "wait", texto: "Pega sua pausa, das 12:00 às 13:00." },
      { tom: "wait", texto: "Fica fora do expediente." },
    ]);
    expect(c.linhas).toContainEqual({ label: "Profissional", value: "Marina", antes: "Bia" });
    expect(c.linhas).toContainEqual({ label: "Quando", value: "ter 08/01, 14:00" });
  });
});

describe("remarcar pela ficha", () => {
  const day = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["performance"] });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    options.mockResolvedValue({
      ok: true,
      data: {
        services: [
          { id: "s1", label: "Escova", durationMin: 60 },
          { id: "s2", label: "Corte", durationMin: 60 },
        ],
        week: Array(7).fill(day),
        professionals: [],
      },
    });
    conferirEdicao.mockResolvedValue({ ok: true, data: { saiSozinho: false, optedOut: false } });
    edit.mockResolvedValue({ ok: true, data: { sync: { status: "off" }, notice: null, linkCleared: false } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const folha = (extra: Partial<React.ComponentProps<typeof EditAppointmentSheet>> = {}) => (
      <EditAppointmentSheet
        id="a1"
        clientName="Ana Souza"
        serviceId="s1"
        serviceName="Escova"
        price="R$ 90,00"
        date={DE}
        start="14:00"
        minutes={60}
        nested={false}
        triggerClassName=""
        {...extra}
      />
  );
  async function abrir(extra: Partial<React.ComponentProps<typeof EditAppointmentSheet>> = {}) {
    const view = render(folha(extra));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    await screen.findByRole("option", { name: "Corte" });
    return view;
  }
  const horario = (time: string) => fireEvent.change(screen.getByLabelText("Horário"), { target: { value: time } });
  const servico = (id: string) => fireEvent.change(screen.getByLabelText("Serviço"), { target: { value: id } });
  /** Com a caixa em jogo o resumo passa por uma leitura no servidor: espera ele aparecer. */
  async function salvar() {
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await act(async () => {});
  }
  /** No jsdom a animação de saída do vaul nunca termina: a folha fechada fica na árvore, com data-state="closed". */
  const aberta = (role = "alertdialog") => document.querySelector(`[role="${role}"][data-state="open"]`);
  const conferencia = () => screen.queryByRole("alertdialog", { name: "Remarcar para este horário?" });
  async function confirmar() {
    await within(conferencia()!).findByText("Cliente");
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.click(within(conferencia()!).getByRole("button", { name: "Remarcar" }));
  }

  it.each([
    ["com telefone", false, AVISO],
    ["sem telefone", true, SEM_ZAP],
  ])("mudou o horário, %s: mostra antes e depois e nada é salvo antes do botão", async (_n, noPhone, texto) => {
    await abrir({ noPhone });
    horario("16:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(await tela.findByText(texto)).toBeInTheDocument();
    expect(tela.getByText("ter 08/01, 14:00").tagName).toBe("DEL");
    expect(tela.getByText("ter 08/01, 16:00")).toBeInTheDocument();
    expect(tela.getByText("R$ 90,00")).toBeInTheDocument();
    expect(tela.getByText(texto)).toBeInTheDocument();
    expect(!!tela.queryByRole("checkbox", { name: "Avisar Ana no WhatsApp" })).toBe(!noPhone);
    expect(edit).not.toHaveBeenCalled();
    await confirmar();
    await waitFor(() => expect(success).toHaveBeenCalledWith("Agendamento atualizado"));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({ time: "16:00", notify: false, seenStart: SEEN }));
  });

  it("caixa marcada manda avisar; o botão ignora o toque antes de 500 ms", async () => {
    await abrir();
    horario("16:00");
    await salvar();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Avisar Ana no WhatsApp" }));
    fireEvent.click(within(conferencia()!).getByRole("button", { name: "Remarcar" }));
    expect(edit).not.toHaveBeenCalled();
    await confirmar();
    await waitFor(() => expect(edit).toHaveBeenCalledWith(expect.objectContaining({ notify: true })));
  });

  it("Voltar não salva e devolve o foco ao Salvar", async () => {
    await abrir();
    horario("16:00");
    const botao = screen.getByRole("button", { name: "Salvar" });
    botao.focus();
    await salvar();
    fireEvent.click(within(conferencia()!).getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(aberta()).toBeNull());
    await waitFor(() => expect(botao).toHaveFocus());
    expect(edit).not.toHaveBeenCalled();
  });

  it("só o serviço mudou: salva direto", async () => {
    await abrir();
    servico("s2");
    await salvar();
    expect(conferencia()).toBeNull();
    await waitFor(() => expect(edit).toHaveBeenCalledWith(expect.objectContaining({ serviceId: "s2", seenStart: SEEN })));
  });

  it("só o serviço mudou e pega a pausa: a pergunta da pausa continua", async () => {
    render(
      <EditAppointmentSheet id="a1" clientName="Ana Souza" serviceId="s1" serviceName="Escova" date={DE} start="12:00" minutes={60} nested={false} triggerClassName="" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    await screen.findByRole("option", { name: "Corte" });
    servico("s2");
    await salvar();
    expect(screen.getByRole("alertdialog", { name: "Vai pegar sua pausa" })).toBeInTheDocument();
    expect(conferencia()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar mesmo assim" }));
    await waitFor(() => expect(edit).toHaveBeenCalledOnce());
  });

  it("serviço e horário juntos: serviço antigo riscado e sem Valor", async () => {
    await abrir();
    servico("s2");
    horario("16:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(tela.getByText("Escova").tagName).toBe("DEL");
    expect(tela.getByText("Corte")).toBeInTheDocument();
    expect(tela.queryByText("Valor")).toBeNull();
  });

  it("horário na pausa vira linha, sem a pergunta", async () => {
    await abrir();
    horario("12:00");
    await salvar();
    expect(within(conferencia()!).getByText("Pega sua pausa, das 12:00 às 13:00.")).toBeInTheDocument();
    expect(screen.queryByText("Vai pegar sua pausa")).toBeNull();
  });

  it("fora do expediente vira linha", async () => {
    await abrir();
    horario("19:00");
    await salvar();
    expect(within(conferencia()!).getByText("Fica fora do expediente.")).toBeInTheDocument();
  });

  /** Bia trabalha das 10h às 15h e almoça às 11h; o expediente da opção padrão é o `day` (pausa às 12h). */
  const bia = { id: "p2", label: "Bia", week: Array(7).fill({ opens: "10:00", closes: "15:00", breakStart: "11:00", breakEnd: "11:30" }) };
  function equipe() {
    options.mockResolvedValue({
      ok: true,
      data: {
        services: [{ id: "s2", label: "Corte", durationMin: 60 }],
        week: Array(7).fill(day),
        professionals: [{ id: "p1", label: "Marina", week: Array(7).fill(day) }, bia],
      },
    });
  }

  it.each([
    ["11:00", "Pega sua pausa, das 11:00 às 11:30."],
    ["16:00", "Fica fora do expediente."],
  ])("equipe, %s: linha de quem atende e avisos pelo expediente dela", async (time, aviso) => {
    equipe();
    await abrir({ professionalId: "p2" });
    horario(time);
    await salvar();
    const tela = within(conferencia()!);
    expect(tela.getByText("Profissional")).toBeInTheDocument();
    expect(tela.getByText("Bia").parentElement!.querySelector("del")).toBeNull();
    expect(tela.getByText(aviso)).toBeInTheDocument();
  });

  it.each([
    ["sem id", undefined],
    ["fora da lista", "p9"],
  ])("equipe, %s: sem linha e sem expediente inventado", async (_n, professionalId) => {
    equipe();
    await abrir({ professionalId });
    horario("12:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(tela.queryByText("Profissional")).toBeNull();
    expect(tela.queryByText(/Pega sua pausa|Fica fora do expediente/)).toBeNull();
  });

  it("1 profissional: sem linha, com o expediente do estabelecimento", async () => {
    await abrir({ professionalId: "p1" });
    horario("12:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(tela.queryByText("Profissional")).toBeNull();
    expect(tela.getByText("Pega sua pausa, das 12:00 às 13:00.")).toBeInTheDocument();
  });

  it("o começo visto ao abrir vale até o fim, mesmo com a tela atualizada por baixo", async () => {
    const view = await abrir();
    view.rerender(folha({ start: "15:00" }));
    horario("16:00");
    await salvar();
    expect(within(conferencia()!).getByText("ter 08/01, 14:00")).toBeInTheDocument();
    await confirmar();
    await waitFor(() => expect(edit).toHaveBeenCalledWith(expect.objectContaining({ seenStart: SEEN })));
  });

  it("horário reservado: pergunta depois e repete com o mesmo começo visto", async () => {
    edit.mockResolvedValueOnce({ ok: false, code: "SLOT_RESERVED", reservedId: "r1" });
    await abrir();
    horario("16:00");
    await salvar();
    expect(screen.queryByRole("button", { name: "trocar reserva" })).toBeNull();
    await confirmar();
    fireEvent.click(await screen.findByRole("button", { name: "trocar reserva", hidden: true }));
    expect(aberta()).toBeNull();
    await waitFor(() => expect(edit).toHaveBeenCalledTimes(2));
    expect(edit).toHaveBeenLastCalledWith(
      expect.objectContaining({ seenStart: SEEN, replace: { reservedId: "r1", notifyClient: false } }),
    );
  });

  it("reserva trocada com sucesso: o foco não vai para o Salvar da folha que fecha", async () => {
    edit.mockResolvedValueOnce({ ok: false, code: "SLOT_RESERVED", reservedId: "r1" });
    await abrir();
    horario("16:00");
    const botao = screen.getByRole("button", { name: "Salvar" });
    botao.focus();
    await salvar();
    await confirmar();
    const trocar = await screen.findByRole("button", { name: "trocar reserva", hidden: true });
    const foco = vi.spyOn(botao, "focus");
    fireEvent.click(trocar);
    await waitFor(() => expect(success).toHaveBeenCalled());
    await waitFor(() => expect(aberta("dialog")).toBeNull());
    expect(foco).not.toHaveBeenCalled();
  });

  it("horário mudou por fora (CHANGED): fecha, avisa e recarrega", async () => {
    edit.mockResolvedValue({ ok: false, code: "CHANGED" });
    await abrir();
    horario("16:00");
    await salvar();
    await confirmar();
    await waitFor(() => expect(error).toHaveBeenCalledWith("CHANGED"));
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(aberta("dialog")).toBeNull());
  });

  it("aviso que sai de qualquer jeito: o resumo diz e não oferece a caixa", async () => {
    conferirEdicao.mockResolvedValue({ ok: true, data: { saiSozinho: true, optedOut: false } });
    await abrir();
    horario("16:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(
      await tela.findByText("Ana recebe o aviso no WhatsApp: o novo horário já está dentro do prazo do lembrete."),
    ).toBeInTheDocument();
    expect(tela.queryByRole("checkbox")).toBeNull();
    expect(tela.queryByText(AVISO)).toBeNull();
    expect(conferirEdicao).toHaveBeenCalledWith("a1", DE, "16:00");
  });

  it("quem pediu SAIR: sem caixa e nada é enviado", async () => {
    await abrir({ optedOut: true });
    horario("16:00");
    await salvar();
    const tela = within(conferencia()!);
    expect(tela.getByText("Ana pediu para não receber mensagens. Nada é enviado.")).toBeInTheDocument();
    expect(tela.queryByRole("checkbox")).toBeNull();
  });

  it("erro ao salvar: o foco volta ao Salvar", async () => {
    edit.mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
    await abrir();
    horario("16:00");
    const botao = screen.getByRole("button", { name: "Salvar" });
    botao.focus();
    await salvar();
    await confirmar();
    await waitFor(() => expect(aberta()).toBeNull());
    await waitFor(() => expect(botao).toHaveFocus());
  });

  it("sem internet: fecha a conferência e mostra o erro, sem botão girando", async () => {
    edit.mockRejectedValue(new TypeError("fetch failed"));
    await abrir();
    horario("16:00");
    await salvar();
    await confirmar();
    expect(await screen.findByText(/internet|conexão/i)).toBeInTheDocument();
    await waitFor(() => expect(aberta()).toBeNull());
    expect(await screen.findByRole("button", { name: "Salvar", hidden: true })).toBeEnabled();
  });
});
