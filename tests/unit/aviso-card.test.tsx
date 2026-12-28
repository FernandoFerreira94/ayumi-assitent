import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Aviso } from "@/features/notifications/core";
import type { AvisoDetail } from "@/features/notifications/detail";
import { addDays, todayStr } from "@/lib/dates";

const refresh = vi.hoisted(() => vi.fn());
const identity = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: vi.fn() }));
vi.mock("@/features/recent-actions/actions", () => ({ loadRecent: vi.fn(), previewRecent: vi.fn(), undoRecent: vi.fn() }));
vi.mock("@/features/notifications/actions", () => ({ markAllAvisosRead: vi.fn(), markClientAvisoRead: vi.fn(), loadAvisoDetail: vi.fn() }));
vi.mock("@/features/public-booking/actions", () => ({ refusePublicBookingAction: vi.fn() }));
vi.mock("@/features/public-booking/ApproveSheet", () => ({ ApproveSheet: () => null }));
vi.mock("@/features/waitlist/OfferSheet", () => ({ OfferSheet: () => null }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: vi.fn(), rescheduleAppointment: vi.fn(), loadRescheduleOptions: vi.fn() }));
vi.mock("@/features/messaging/actions", () => ({ sendAppointmentMessageAction: vi.fn() }));
vi.mock("@/features/native/lock", () => ({ confirmIdentity: identity }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({
  EditDetailsSheet: ({ onOpenChange }: { onOpenChange?: (o: boolean) => void }) => (
    <>
      <button type="button" onClick={() => onOpenChange?.(true)}>Editar</button>
      <button type="button" onClick={() => onOpenChange?.(false)}>fechar-folha</button>
    </>
  ),
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => null }));
vi.mock("@/features/messaging/ConversationHost", () => ({ CONVERSATION_CLOSED: "fechou", openConversation: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const { NotificationsSheet } = await import("@/features/notifications/NotificationsSheet");
const { loadAvisoDetail, markClientAvisoRead } = await import("@/features/notifications/actions");
const { updateStatus, rescheduleAppointment, loadRescheduleOptions } = await import("@/features/appointments/actions");

const tomorrow = addDays(todayStr(), 1);
const detail = (over: Partial<AvisoDetail> = {}, name = "Bia Souza", id = "a1"): AvisoDetail => ({
  appointment: {
    id,
    clientId: "c1",
    clientName: name,
    hasPhone: true,
    serviceId: "s1",
    serviceName: "Gel",
    date: tomorrow,
    start: "10:00",
    minutes: 40,
    status: "pending_confirmation",
    statusText: "Aguardando",
    statusTone: "wait",
    dueCents: 5000,
  },
  toldAt: null,
  message: null,
  asked: null,
  durationMin: 40,
  readOnly: false,
  ...over,
});
const noReply = (id = "a1", name = "Bia"): Aviso => ({
  id: `noreply-${id}`,
  title: `${name} não respondeu`,
  hint: "Hoje às 10:00. Falta confirmar.",
  href: "?conversa=c1",
  icon: "message",
  tone: "warning",
  client: { id: "c1", name },
  appointmentId: id,
});

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const head = (name: string) => screen.getByRole("button", { name: new RegExp(`${name} não respondeu`) });
const bell = () => click(screen.getByRole("button", { name: /^Notificações/ }));
const card = (name: string) => head(name).closest("li")!;
let view: ReturnType<typeof render>;
const show = async (avisos: Aviso[] = [noReply()]) => {
  view = render(<NotificationsSheet avisos={avisos} />);
  await bell();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  identity.mockResolvedValue(true);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  vi.mocked(loadAvisoDetail).mockResolvedValue({ ok: true, data: detail() });
  vi.mocked(updateStatus).mockResolvedValue({ ok: true, data: { sync: "off" as never, wallet: null, told: false } });
  vi.mocked(rescheduleAppointment).mockResolvedValue({ ok: true, data: { sync: "off" as never, moved: true, notice: null, linkCleared: false } });
});

describe("card de aviso", () => {
  it("abre no lugar, busca uma vez e não marca como visto; abrir outro fecha o primeiro", async () => {
    await show([noReply(), noReply("a2", "Lia")]);
    await click(head("Bia"));
    expect(head("Bia")).toHaveAttribute("aria-expanded", "true");
    expect(within(card("Bia")).getByText("Gel")).toBeInTheDocument();
    await click(head("Lia"));
    expect(head("Bia")).toHaveAttribute("aria-expanded", "false");
    await click(head("Bia"));
    expect(vi.mocked(loadAvisoDetail).mock.calls.filter((c) => JSON.stringify(c[0]).includes("a1"))).toHaveLength(1);
    expect(markClientAvisoRead).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Notificações, 2 novas" })).toBeInTheDocument();
  });

  it("confirmar age uma vez, vira linha verde com Desfazer e fica até fechar o sino", async () => {
    await show();
    await click(head("Bia"));
    const ok = screen.getByRole("button", { name: "Confirmar horário" });
    await act(async () => {
      fireEvent.click(ok);
      fireEvent.click(ok);
    });
    expect(updateStatus).toHaveBeenCalledTimes(1);
    expect(updateStatus).toHaveBeenCalledWith("a1", "confirmed", false);
    expect(screen.getByText("Horário confirmado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
    view.rerender(<NotificationsSheet avisos={[]} />);
    expect(screen.getByText("Horário confirmado")).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Fechar" }));
    await click(screen.getByRole("button", { name: /^Notificações/ }));
    expect(screen.queryByText("Horário confirmado")).not.toBeInTheDocument();
  });

  it("Desfazer volta à situação de antes e devolve o card", async () => {
    await show();
    await click(head("Bia"));
    await click(screen.getByRole("button", { name: "Confirmar horário" }));
    await click(screen.getByRole("button", { name: "Desfazer" }));
    expect(updateStatus).toHaveBeenLastCalledWith("a1", "pending_confirmation", false);
    expect(head("Bia")).toBeInTheDocument();
  });

  it("cancelar só depois da pergunta e da identidade, com a caixa desmarcada", async () => {
    await show();
    await click(head("Bia"));
    await click(screen.getByRole("button", { name: "Cancelar" }));
    expect(updateStatus).not.toHaveBeenCalled();
    identity.mockResolvedValueOnce(false);
    await click(screen.getByRole("button", { name: "Cancelar horário" }));
    expect(updateStatus).not.toHaveBeenCalled();
    await click(screen.getByRole("button", { name: "Cancelar horário" }));
    expect(updateStatus).toHaveBeenCalledWith("a1", "cancelled", false);
  });

  it("erro sai dentro do card e o detalhe é recarregado", async () => {
    vi.mocked(updateStatus).mockResolvedValueOnce({ ok: false, code: "CHANGED" } as never);
    await show();
    await click(head("Bia"));
    await click(screen.getByRole("button", { name: "Confirmar horário" }));
    expect(within(card("Bia")).getByRole("alert")).toBeInTheDocument();
    expect(loadAvisoDetail).toHaveBeenCalledTimes(2);
  });

  it("resposta atrasada de um card não aparece no outro", async () => {
    let release!: (v: Awaited<ReturnType<typeof loadAvisoDetail>>) => void;
    vi.mocked(loadAvisoDetail)
      .mockImplementationOnce(() => new Promise((r) => (release = r)))
      .mockResolvedValue({ ok: true, data: detail({ message: "da Lia" }, "Lia", "a2") });
    await show([noReply(), noReply("a2", "Lia")]);
    await click(head("Bia"));
    await click(head("Lia"));
    await act(async () => release({ ok: true, data: detail({ message: "da Bia" }) }));
    expect(within(card("Lia")).getByText("“da Lia”")).toBeInTheDocument();
    expect(within(card("Lia")).queryByText("“da Bia”")).not.toBeInTheDocument();
  });

  it("Remarcar muda para o horário escolhido com o começo que viu", async () => {
    vi.mocked(loadRescheduleOptions).mockResolvedValue({
      ok: true,
      data: { options: [{ date: tomorrow, time: "09:00", exact: false }] },
    } as never);
    await show();
    await click(head("Bia"));
    await click(screen.getByRole("button", { name: "Remarcar" }));
    await click(screen.getByRole("radio", { name: "amanhã, 9h" }));
    await click(screen.getByRole("button", { name: "Mudar para amanhã, 9h" }));
    expect(rescheduleAppointment).toHaveBeenCalledWith(
      "a1", tomorrow, "09:00", 40, false, undefined, false, undefined, new Date(`${tomorrow}T10:00:00-03:00`).toISOString(),
    );
    expect(screen.getByText("Remarcado para amanhã, 9h")).toBeInTheDocument();
  });

  it("Aceitar pergunta antes e, sem marcar a caixa, não avisa", async () => {
    const a = detail({ asked: { date: tomorrow, time: "15:00" } });
    a.appointment!.status = "reschedule_requested";
    vi.mocked(loadAvisoDetail).mockResolvedValue({ ok: true, data: a });
    await show([{ ...noReply(), id: "message-c1", title: "Bia não respondeu", intent: "reschedule", appointmentId: undefined }]);
    await click(head("Bia"));
    await click(screen.getByRole("button", { name: "Aceitar amanhã, 15h" }));
    expect(rescheduleAppointment).not.toHaveBeenCalled();
    await click(screen.getByRole("button", { name: "Aceitar horário" }));
    expect(vi.mocked(rescheduleAppointment).mock.calls[0][4]).toBe(false);
  });

  it("Editar esconde o sino e volta aberto no mesmo card", async () => {
    await show([{ ...noReply(), id: "agenda-a1-1", title: "Bia não respondeu" }]);
    await click(head("Bia"));
    const dialog = screen.getByRole("dialog", { hidden: true });
    await click(screen.getByRole("button", { name: "Editar" }));
    expect(dialog).not.toHaveAttribute("open");
    view.rerender(<NotificationsSheet avisos={[]} />);
    await click(screen.getByRole("button", { name: "fechar-folha", hidden: true }));
    expect(dialog).toHaveAttribute("open");
    expect(head("Bia")).toHaveAttribute("aria-expanded", "true");
  });

  it("deslizar no cabeçalho marca como visto; num botão do corpo não", async () => {
    vi.useFakeTimers();
    await show();
    await click(head("Bia"));
    const swipe = async (el: Element) => {
      await act(async () => {
        fireEvent.pointerDown(el, { pointerId: 1, clientX: 0, clientY: 0, button: 0 });
        fireEvent.pointerMove(el, { pointerId: 1, clientX: 140, clientY: 0 });
        fireEvent.pointerUp(el, { pointerId: 1 });
        vi.advanceTimersByTime(400);
      });
    };
    await swipe(screen.getByRole("button", { name: "Confirmar horário" }));
    expect(head("Bia")).toBeInTheDocument();
    await swipe(head("Bia"));
    expect(screen.queryByRole("button", { name: /Bia não respondeu/ })).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("conta só para consulta vê as informações, sem botões de ação", async () => {
    vi.mocked(loadAvisoDetail).mockResolvedValue({ ok: true, data: detail({ readOnly: true }) });
    await show();
    await click(head("Bia"));
    expect(within(card("Bia")).getByText("Gel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar horário" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
  });
});
