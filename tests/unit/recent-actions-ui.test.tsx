import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { undoRecent as UndoRecent } from "@/features/recent-actions/actions";
import type { UndoPreview } from "@/features/recent-actions/preview";
import type { RecentAction } from "@/features/recent-actions/rules";

const confirmIdentity = vi.hoisted(() => vi.fn());

// O jsdom não anima: sem isto a folha do resumo, já fechada, continuaria na árvore escondendo o resto
const estilo = window.getComputedStyle.bind(window);
window.getComputedStyle = (el, pseudo) => {
  // Como no navegador, o estilo lido uma vez acompanha a peça: o estado é conferido a cada leitura
  return new Proxy(estilo(el, pseudo), {
    get: (alvo, nome) => {
      if (nome === "animationName" && (el as HTMLElement).dataset.state === "closed") return "none";
      const valor = Reflect.get(alvo, nome);
      return typeof valor === "function" ? valor.bind(alvo) : valor;
    },
  });
};
vi.mock("@/features/native/lock", () => ({ confirmIdentity }));
vi.mock("@/features/recent-actions/actions", () => ({ loadRecent: vi.fn(), previewRecent: vi.fn(), undoRecent: vi.fn() }));
vi.mock("@/lib/use-armado", () => ({ useArmado: () => () => true }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: vi.fn() }));
vi.mock("@/features/messaging/ConversationHost", () => ({ OPEN_CONVERSATION: "abrir", openConversation: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
// As folhas de edição têm testes próprios: aqui basta saber que salvar recarrega a lista
vi.mock("@/features/appointments/EditDetailsSheet", () => ({
  EditDetailsSheet: ({ onSaved }: { onSaved?: () => void }) => <button onClick={onSaved}>Editar</button>,
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({
  EditAppointmentSheet: ({ onSaved, triggerClassName }: { onSaved?: () => void; triggerClassName: string }) => (
    <button className={triggerClassName} onClick={onSaved}>
      Remarcar
    </button>
  ),
}));

const { RecentActionsHost, openRecentActions } = await import("@/features/recent-actions/RecentActionsHost");
const { loadRecent, previewRecent, undoRecent } = await import("@/features/recent-actions/actions");
const { updateStatus } = await import("@/features/appointments/actions");
const { openConversation } = await import("@/features/messaging/ConversationHost");
const { notify } = await import("@/components/feedback/toast");

const appointment: NonNullable<RecentAction["appointment"]> = {
  id: "ap1",
  clientId: "c1",
  clientName: "Ana Lima",
  hasPhone: true,
  serviceId: "s1",
  serviceName: "Escova",
  date: "2099-01-05",
  start: "09:00",
  minutes: 60,
  status: "pending_confirmation",
  statusText: "Aguardando confirmação",
  statusTone: "wait",
  dueCents: 8000,
};

const item = (id: string, extra: Partial<RecentAction> = {}): RecentAction => ({
  id,
  at: new Date(Date.now() - 2 * 60_000).toISOString(),
  title: "Marcou Ana Lima",
  detail: "",
  slot: "seg 05/01 · 9h",
  icon: "calendar",
  tone: "plain",
  blocked: null,
  asks: false,
  cancels: true,
  appointment,
  ...extra,
});

type Undo = Awaited<ReturnType<typeof UndoRecent>>;
type UndoData = Extract<Undo, { ok: true }>["data"];

const done = (over: Partial<UndoData> = {}): Undo => ({
  ok: true,
  data: { redoId: "e:9", message: "Agendamento de Ana cancelado", sync: "synced", notice: null, booking: null, ...over },
});

const horario: UndoPreview["before"] = {
  id: "ap1",
  clientId: "c1",
  clientName: "Ana Lima",
  service: "Escova",
  professionalId: null,
  professional: null,
  startsAt: "2099-01-05T12:00:00.000Z",
  endsAt: "2099-01-05T13:00:00.000Z",
  status: "pending_confirmation",
  priceCents: 8000,
  paidCents: 0,
  temPacote: false,
  baixaCents: 0,
  awaitingOwner: false,
  hasPhone: true,
  optedOut: false,
  cancelNoticeOn: true,
};

function resumo(asks = false) {
  vi.mocked(previewRecent).mockResolvedValue({
    ok: true,
    data: { before: horario, after: { ...horario, status: "cancelled" }, kind: "cancel", wallet: null, asks, selo: "s1" },
  });
}

/** Desfazer ou Refazer até o fim: o botão da linha e o do resumo. */
async function confirma(name = "Desfazer") {
  await click(botao(name));
  await click(botao(name));
}

/** Como o servidor devolve a ação já desfeita: continua na lista, travada, com o horário de agora. */
const desfeita = (id: string, status: "cancelled" | "pending_confirmation" = "cancelled") =>
  item(id, {
    blocked: "Mudou de novo depois",
    appointment: {
      ...appointment,
      status,
      statusText: status === "cancelled" ? "Cancelado" : "Aguardando confirmação",
      statusTone: status === "cancelled" ? "fail" : "wait",
      dueCents: status === "cancelled" ? 0 : appointment.dueCents,
    },
  });

function lista(items: RecentAction[], readOnly = false) {
  vi.mocked(loadRecent).mockResolvedValue({ ok: true, data: { items, readOnly } });
}

async function abre(openId?: string) {
  render(<RecentActionsHost />);
  await act(async () => openRecentActions(openId));
}

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const botao = (name: string | RegExp) => screen.getByRole("button", { name });
const semBotao = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
const linha = (title: string) => screen.getByRole("button", { name: new RegExp(title) });

describe("folha Últimas ações", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmIdentity.mockResolvedValue(true);
    vi.mocked(undoRecent).mockResolvedValue(done());
    resumo();
    vi.mocked(updateStatus).mockResolvedValue({ ok: true, data: { sync: "synced", wallet: null, told: false } });
  });

  it("abre com a primeira linha aberta e uma só de cada vez", async () => {
    lista([item("e:2"), item("e:1", { title: "Marcou Bia Reis" })]);
    await abre();
    expect(screen.getByText("Hoje")).toBeInTheDocument();
    expect(linha("Marcou Ana Lima")).toHaveAttribute("aria-expanded", "true");
    expect(linha("Marcou Bia Reis")).toHaveAttribute("aria-expanded", "false");
    await click(linha("Marcou Bia Reis"));
    expect(linha("Marcou Ana Lima")).toHaveAttribute("aria-expanded", "false");
    expect(linha("Marcou Bia Reis")).toHaveAttribute("aria-expanded", "true");
  });

  it("openId abre a linha pedida; desconhecido abre a primeira", async () => {
    lista([item("e:2"), item("e:1", { title: "Marcou Bia Reis" })]);
    await abre("e:1");
    expect(linha("Marcou Bia Reis")).toHaveAttribute("aria-expanded", "true");
    await act(async () => openRecentActions("e:777"));
    expect(linha("Marcou Ana Lima")).toHaveAttribute("aria-expanded", "true");
  });

  it("vazio e erro", async () => {
    lista([]);
    await abre();
    expect(screen.getByText("Nada feito nos últimos 7 dias.")).toBeInTheDocument();
    vi.mocked(loadRecent).mockResolvedValue({ ok: false, code: "UNKNOWN" });
    await act(async () => openRecentActions());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(botao("Tentar de novo")).toBeInTheDocument();
  });

  it("linha bloqueada mostra o motivo e não tem Desfazer", async () => {
    lista([item("e:1", { title: "Ana Lima voltou para Aguardando confirmação", blocked: "Pagamento corrigido" })]);
    await abre();
    expect(screen.getByText("Pagamento corrigido")).toBeInTheDocument();
    semBotao("Desfazer");
  });

  it("um toque desfaz, mostra o resultado e Refazer chama com o redoId", async () => {
    lista([item("e:1")]);
    await abre();
    lista([item("e:9", { title: "Cancelou Ana Lima", cancels: false }), desfeita("e:1")]);
    await confirma();
    expect(undoRecent).toHaveBeenCalledWith("e:1", false, "s1");
    expect(screen.getByRole("status")).toHaveTextContent("Agendamento de Ana cancelado");
    expect(screen.getByText("desfeito agora")).toBeInTheDocument();
    // A linha original saiu e a ação nova está representada por esta mesma linha
    expect(screen.queryByText("Marcou Ana Lima")).not.toBeInTheDocument();
    expect(screen.queryByText("Cancelou Ana Lima")).not.toBeInTheDocument();
    expect(notify.success).not.toHaveBeenCalled();

    vi.mocked(undoRecent).mockResolvedValue(done({ redoId: "e:10", message: "Ana voltou para a agenda" }));
    lista([item("e:10", { title: "Marcou Ana Lima" }), { ...desfeita("e:9"), title: "Cancelou Ana Lima" }, desfeita("e:1")]);
    await confirma("Refazer");
    expect(undoRecent).toHaveBeenLastCalledWith("e:9", false, "s1");
    expect(screen.getByRole("status")).toHaveTextContent("Ana voltou para a agenda");
    expect(screen.getByText("refeito agora")).toBeInTheDocument();
    // As ações que os toques criaram continuam representadas pela mesma linha
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(botao("Desfazer")).toBeInTheDocument();
  });

  it("sem redoId mostra o resultado sem Refazer", async () => {
    lista([item("p:1", { title: "Recebeu de Ana Lima" })]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue(done({ redoId: null, message: "Pagamento de Ana anulado" }));
    lista([desfeita("p:1", "pending_confirmation")]);
    await confirma();
    expect(screen.getByRole("status")).toHaveTextContent("Pagamento de Ana anulado");
    semBotao("Refazer");
    semBotao("Desfazer");
  });

  it.each([
    [{ booking: "failed" as const }, "A mensagem não foi enviada ao cliente"],
    [{ booking: "skipped" as const }, "A mensagem não foi enviada ao cliente"],
    [{ notice: "offline" as const }, "WhatsApp desconectado"],
    [{ notice: "off" as const }, "A mensagem não foi enviada ao cliente"],
  ])("avisa na linha quando a mensagem marcada não saiu: %o", async (over, text) => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue(done(over));
    await confirma();
    expect(screen.getByRole("status")).toHaveTextContent(text);
  });

  it("mensagem entregue não gera aviso", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue(done({ notice: "sent", booking: "sent" }));
    await confirma();
    expect(screen.getByRole("status")).not.toHaveTextContent("mensagem");
  });

  it("mostra o resumo e só age no último botão", async () => {
    lista([item("e:1")]);
    await abre();
    await click(botao("Desfazer"));
    expect(previewRecent).toHaveBeenCalledWith("e:1");
    expect(undoRecent).not.toHaveBeenCalled();
    const tela = screen.getByRole("alertdialog", { name: "Desfazer esta ação?" });
    expect(tela).toHaveTextContent("O horário é cancelado e fica livre.");
    expect(tela).toHaveTextContent("Nenhuma mensagem é enviada agora.");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await click(botao("Voltar"));
    expect(undoRecent).not.toHaveBeenCalled();
  });

  it("horário que mudou desde o resumo: não age, avisa e lê de novo", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue({ ok: false, code: "CHANGED" });
    await confirma();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("mudou enquanto a tela estava aberta");
    expect(previewRecent).toHaveBeenCalledTimes(2);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("resumo que falha não deixa confirmar", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(previewRecent).mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
    await click(botao("Desfazer"));
    semBotao("Desfazer");
    expect(botao("Tentar de novo")).toBeInTheDocument();
  });

  it("asks: caixa desmarcada manda false", async () => {
    lista([item("e:1", { asks: true })]);
    resumo(true);
    await abre();
    await click(botao("Desfazer"));
    expect(screen.getByRole("checkbox", { name: "Avisar Ana no WhatsApp" })).not.toBeChecked();
    await click(botao("Desfazer"));
    expect(undoRecent).toHaveBeenCalledExactlyOnceWith("e:1", false, "s1");
  });

  it("asks com a caixa marcada manda true", async () => {
    lista([item("e:1", { asks: true })]);
    resumo(true);
    await abre();
    await click(botao("Desfazer"));
    await click(screen.getByRole("checkbox"));
    await click(botao("Desfazer"));
    expect(undoRecent).toHaveBeenCalledExactlyOnceWith("e:1", true, "s1");
  });

  it("dois cliques fazem uma chamada e travam os botões da linha", async () => {
    lista([item("e:1")]);
    await abre();
    let solta: (v: Undo) => void = () => {};
    vi.mocked(undoRecent).mockReturnValue(new Promise((r) => (solta = r)));
    await click(botao("Desfazer"));
    const desfazer = botao("Desfazer");
    await act(async () => {
      fireEvent.click(desfazer);
      fireEvent.click(desfazer);
    });
    expect(undoRecent).toHaveBeenCalledTimes(1);
    expect(botao("Desfazendo…")).toBeDisabled();
    expect(botao("Voltar")).toBeDisabled();
    await act(async () => solta(done()));
  });

  it("Refazer mostra o resumo como Refazer, da ação nova", async () => {
    lista([item("e:1")]);
    await abre();
    lista([item("e:9", { title: "Cancelou Ana Lima" }), desfeita("e:1")]);
    await confirma();
    await click(botao("Refazer"));
    expect(screen.getByRole("alertdialog", { name: "Refazer esta ação?" })).toBeInTheDocument();
    expect(previewRecent).toHaveBeenLastCalledWith("e:9");
    expect(undoRecent).toHaveBeenCalledTimes(1);
    await click(botao("Refazer"));
    expect(undoRecent).toHaveBeenLastCalledWith("e:9", false, "s1");
  });

  it.each([
    ["sem Refazer", null],
    ["com Refazer de pagamento", "r:1"],
  ])("linha resolvida %s mostra a situação da lista recarregada", async (_, redoId) => {
    lista([item("e:1")]);
    await abre();
    let chega: (v: Awaited<ReturnType<typeof loadRecent>>) => void = () => {};
    vi.mocked(loadRecent).mockReturnValue(new Promise((r) => (chega = r)));
    vi.mocked(undoRecent).mockResolvedValue(done({ redoId }));
    await confirma();
    // Até a recarga chegar não há situação nem ações: as de antes já não valem
    expect(screen.queryByText("Aguardando confirmação")).not.toBeInTheDocument();
    for (const name of ["Editar", "Remarcar", "WhatsApp", "Cancelar"]) semBotao(name);
    await act(async () => chega({ ok: true, data: { items: [desfeita("e:1")], readOnly: false } }));
    expect(screen.getByText("Cancelado")).toBeInTheDocument();
    expect(botao("WhatsApp")).toBeInTheDocument();
    for (const name of ["Editar", "Remarcar", "Cancelar"]) semBotao(name);
  });

  it("linha resolvida acha o horário por outra ação dele quando a original saiu", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue(done({ redoId: null }));
    lista([{ ...desfeita("e:5"), title: "Cancelou Ana Lima" }]);
    await confirma();
    expect(screen.getByText("Cancelado")).toBeInTheDocument();
  });

  it("se a recarga falha, a situação continua escondida", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(loadRecent).mockResolvedValue({ ok: false, code: "UNKNOWN" });
    await confirma();
    expect(screen.queryByText("Aguardando confirmação")).not.toBeInTheDocument();
    semBotao("Editar");
    // Sem painel na tela, a linha não se diz aberta
    expect(linha("Agendamento de Ana cancelado")).toHaveAttribute("aria-expanded", "false");
  });

  describe("o foco volta para o botão da linha quando o botão focado some", () => {
    const toca = async (el: HTMLElement) => {
      el.focus();
      await click(el);
    };

    it("sem Refazer", async () => {
      lista([item("e:1")]);
      await abre();
      vi.mocked(undoRecent).mockResolvedValue(done({ redoId: null }));
      lista([desfeita("e:1")]);
      await toca(botao("Desfazer"));
      await toca(botao("Desfazer"));
      expect(linha("Agendamento de Ana cancelado")).toHaveFocus();
    });

    it("depois de Cancelar", async () => {
      lista([item("e:1")]);
      await abre();
      await toca(botao("Cancelar"));
      lista([desfeita("e:1")]);
      await toca(botao("Cancelar horário"));
      expect(linha("Marcou Ana Lima")).toHaveFocus();
    });

    it("uma vez só: depois da recarga a linha não puxa o foco de novo", async () => {
      const outra = item("e:2", { title: "Marcou Bia Reis" });
      lista([item("e:1"), outra]);
      await abre();
      lista([item("e:9", { title: "Cancelou Ana Lima" }), desfeita("e:1"), outra]);
      await toca(screen.getAllByRole("button", { name: "Desfazer" })[0]!);
      await toca(botao("Desfazer"));
      const folha = screen.getByRole("dialog");
      act(() => folha.focus());
      await click(linha("Marcou Bia Reis"));
      expect(folha).toHaveFocus();
    });

    it("erro que trava a linha", async () => {
      lista([item("e:1")]);
      await abre();
      vi.mocked(undoRecent).mockResolvedValue({ ok: false, code: "UNDO_STALE" });
      lista([desfeita("e:1")]);
      await toca(botao("Desfazer"));
      await toca(botao("Desfazer"));
      expect(linha("Marcou Ana Lima")).toHaveFocus();
    });
  });

  it("linha de lote não é um botão que não faz nada", async () => {
    lista([item("e:1", { title: "Concluiu 3 atendimentos", appointment: null, blocked: "Vários de uma vez" })]);
    await abre();
    expect(screen.getByText("Concluiu 3 atendimentos")).toBeInTheDocument();
    semBotao(/Concluiu 3 atendimentos/);
  });

  it("pedido de remarcar destaca o Remarcar, como no cartão", async () => {
    lista([item("e:1", { appointment: { ...appointment, status: "reschedule_requested" } })]);
    await abre();
    expect(botao("Remarcar")).toHaveClass("is-highlight");
  });

  it("erro avisa pelo catálogo e recarrega", async () => {
    lista([item("e:1")]);
    await abre();
    vi.mocked(undoRecent).mockResolvedValue({ ok: false, code: "UNDO_STALE" });
    await confirma();
    expect(notify.error).toHaveBeenCalledWith("UNDO_STALE");
    expect(loadRecent).toHaveBeenCalledTimes(2);
  });

  it("aberto mostra as quatro ações; sem telefone não há WhatsApp", async () => {
    lista([item("e:1")]);
    await abre();
    for (const name of ["Editar", "Remarcar", "WhatsApp", "Cancelar"]) expect(botao(name)).toBeInTheDocument();
    expect(screen.getByText("Aguardando confirmação")).toBeInTheDocument();
    expect(screen.getByText(/80,00 a receber/)).toBeInTheDocument();
    lista([item("e:1", { appointment: { ...appointment, hasPhone: false } })]);
    await act(async () => openRecentActions());
    semBotao("WhatsApp");
  });

  it("concluído: Editar e WhatsApp; cancelado: só WhatsApp", async () => {
    lista([item("e:1", { appointment: { ...appointment, status: "done" } })]);
    await abre();
    expect(botao("Editar")).toBeInTheDocument();
    expect(botao("WhatsApp")).toBeInTheDocument();
    semBotao("Remarcar");
    semBotao("Cancelar");
    lista([item("e:1", { appointment: { ...appointment, status: "cancelled" } })]);
    await act(async () => openRecentActions());
    expect(botao("WhatsApp")).toBeInTheDocument();
    for (const name of ["Editar", "Remarcar", "Cancelar"]) semBotao(name);
  });

  it("readOnly não tem Desfazer nem ações", async () => {
    lista([item("e:1")], true);
    await abre();
    for (const name of ["Desfazer", "Editar", "Remarcar", "WhatsApp", "Cancelar"]) semBotao(name);
  });

  it("WhatsApp abre a conversa e salvar na folha de edição recarrega", async () => {
    lista([item("e:1")]);
    await abre();
    await click(botao("Remarcar"));
    expect(loadRecent).toHaveBeenCalledTimes(2);
    await click(botao("WhatsApp"));
    expect(openConversation).toHaveBeenCalledWith("c1", "");
  });

  it("Cancelar pergunta com a caixa desmarcada e chama updateStatus", async () => {
    lista([item("e:1")]);
    await abre();
    await click(botao("Cancelar"));
    expect(updateStatus).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Cancelar o horário de Ana Lima às 09:00?" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    await click(botao("Cancelar horário"));
    expect(updateStatus).toHaveBeenCalledExactlyOnceWith("ap1", "cancelled", false);
    expect(loadRecent).toHaveBeenCalledTimes(2);
  });

  it("Cancelar sem telefone ou no passado não tem a caixa", async () => {
    lista([item("e:1", { appointment: { ...appointment, date: "2020-01-05" } })]);
    await abre();
    await click(botao("Cancelar"));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await click(botao("Cancelar horário"));
    expect(updateStatus).toHaveBeenCalledWith("ap1", "cancelled", false);
  });
});

describe("bloqueio por biometria nas Últimas ações", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmIdentity.mockResolvedValue(true);
    vi.mocked(undoRecent).mockResolvedValue(done());
    resumo();
    vi.mocked(updateStatus).mockResolvedValue({ ok: true, data: { sync: "synced", wallet: null, told: false } });
    lista([item("e:1")]);
  });

  const cancela = async () => {
    await abre();
    await click(botao("Cancelar"));
    await click(botao("Cancelar horário"));
  };

  it("cancelar sem confirmar: nada muda e a pergunta continua aberta", async () => {
    confirmIdentity.mockResolvedValue(false);
    await cancela();
    expect(confirmIdentity).toHaveBeenCalledWith("Cancelar o horário");
    expect(updateStatus).not.toHaveBeenCalled();
    expect(botao("Cancelar horário")).toBeInTheDocument();
  });

  it("cancelar confirmado: cancela uma vez", async () => {
    await cancela();
    expect(updateStatus).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateStatus).mock.calls[0]!.slice(0, 2)).toEqual(["ap1", "cancelled"]);
  });

  it("Desfazer que não cancela não pede confirmação", async () => {
    lista([item("e:1", { cancels: false })]);
    await abre();
    await confirma();
    expect(undoRecent).toHaveBeenCalledTimes(1);
    expect(confirmIdentity).not.toHaveBeenCalled();
  });

  it("Desfazer que cancela pede no último botão; sem confirmar nada muda e o resumo continua", async () => {
    confirmIdentity.mockResolvedValue(false);
    lista([item("e:1")]);
    await abre();
    await click(botao("Desfazer"));
    expect(confirmIdentity).not.toHaveBeenCalled();
    await click(botao("Desfazer"));
    expect(confirmIdentity).toHaveBeenCalledWith("Cancelar o horário");
    expect(undoRecent).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    confirmIdentity.mockResolvedValue(true);
    await click(botao("Desfazer"));
    expect(undoRecent).toHaveBeenCalledExactlyOnceWith("e:1", false, "s1");
  });

  it("Refazer de um Desfazer que cancelou não pede", async () => {
    await abre();
    lista([item("e:9", { title: "Cancelou Ana Lima", cancels: false }), desfeita("e:1")]);
    await confirma();
    await confirma("Refazer");
    expect(undoRecent).toHaveBeenCalledTimes(2);
    expect(confirmIdentity).toHaveBeenCalledTimes(1);
  });

  it.each(["com a lista recarregada", "antes de a lista chegar"])("Refazer que cancela pede, %s", async (quando) => {
    const cancelado = { ...appointment, status: "cancelled" as const };
    lista([item("e:1", { title: "Cancelou Ana Lima", cancels: false, appointment: cancelado })]);
    await abre();
    if (quando === "antes de a lista chegar") vi.mocked(loadRecent).mockReturnValue(new Promise(() => {}));
    else lista([item("e:9", { title: "Reabriu Ana Lima", cancels: true }), desfeita("e:1", "pending_confirmation")]);
    await confirma();
    expect(confirmIdentity).not.toHaveBeenCalled();
    await confirma("Refazer");
    expect(confirmIdentity).toHaveBeenCalledWith("Cancelar o horário");
    expect(undoRecent).toHaveBeenCalledTimes(2);
  });
});
