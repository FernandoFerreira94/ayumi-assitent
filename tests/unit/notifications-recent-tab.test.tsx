import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecentAction } from "@/features/recent-actions/rules";

const open = vi.hoisted(() => vi.fn());
vi.mock("@/lib/use-armado", () => ({ useArmado: () => () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: open }));
vi.mock("@/features/recent-actions/actions", () => ({ loadRecent: vi.fn(), previewRecent: vi.fn(), undoRecent: vi.fn() }));
vi.mock("@/features/notifications/actions", () => ({ markAllAvisosRead: vi.fn(), markClientAvisoRead: vi.fn() }));
vi.mock("@/features/public-booking/actions", () => ({ refusePublicBookingAction: vi.fn() }));
vi.mock("@/features/public-booking/ApproveSheet", () => ({ ApproveSheet: () => null }));
vi.mock("@/features/waitlist/OfferSheet", () => ({ OfferSheet: () => null }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: vi.fn() }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({
  EditDetailsSheet: ({ onOpenChange }: { onOpenChange?: (o: boolean) => void }) => (
    <>
      <button type="button" onClick={() => onOpenChange?.(true)}>Editar</button>
      <button type="button" onClick={() => onOpenChange?.(false)}>fechar-folha</button>
    </>
  ),
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => null }));
vi.mock("@/features/messaging/ConversationHost", () => ({ OPEN_CONVERSATION: "abrir", CONVERSATION_CLOSED: "fechou", openConversation: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const { NotificationsSheet } = await import("@/features/notifications/NotificationsSheet");
const { loadRecent, undoRecent, previewRecent } = await import("@/features/recent-actions/actions");

const item = (over: Partial<RecentAction> = {}): RecentAction => ({
  id: "e:1",
  at: new Date().toISOString(),
  title: "Marcou Ana Lima",
  detail: "Escova",
  slot: "seg 05/01 · 09h",
  icon: "calendar",
  tone: "plain",
  blocked: null,
  asks: false,
  cancels: true,
  appointment: null,
  ...over,
});
const aviso = { id: "whatsapp" as const, title: "WhatsApp desconectado", hint: "Conecte", href: "/ajustes/whatsapp", icon: "chat" as const, tone: "danger" as const };

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const aba = (name: string) => screen.getByRole("tab", { name });
const openBell = () => click(screen.getByRole("button", { name: /^Notificações/ }));

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  // jsdom não implementa <dialog>.showModal/close
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  vi.mocked(loadRecent).mockResolvedValue({ ok: true, data: { items: [item()], readOnly: false } });
  render(<NotificationsSheet avisos={[aviso]} />);
  await openBell();
});

describe("aba O que eu fiz no sino", () => {
  it("abre em Avisos, sem buscar; o primeiro toque busca uma vez só", async () => {
    expect(aba("Avisos")).toHaveAttribute("aria-selected", "true");
    expect(loadRecent).not.toHaveBeenCalled();
    await click(aba("O que eu fiz"));
    expect(screen.getByText("Marcou Ana Lima")).toBeInTheDocument();
    await click(aba("Avisos"));
    await click(aba("O que eu fiz"));
    expect(loadRecent).toHaveBeenCalledTimes(1);
  });

  it("marcar todas como lidas só na aba Avisos, e o número do sino não muda", async () => {
    expect(screen.getByRole("button", { name: "Marcar todas como lidas" })).toBeInTheDocument();
    await click(aba("O que eu fiz"));
    expect(screen.queryByRole("button", { name: "Marcar todas como lidas" })).not.toBeInTheDocument();
    expect(screen.queryByText("WhatsApp desconectado")).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Notificações, 1 novas" })).toBeInTheDocument();
  });

  const appt = {
    id: "a1",
    clientId: "c1",
    clientName: "Ana Lima",
    hasPhone: true,
    serviceId: "s1",
    serviceName: "Escova",
    date: "2031-01-05",
    start: "09:00",
    minutes: 60,
    status: "pending_confirmation" as const,
    statusText: "Aguardando",
    statusTone: "wait" as const,
    dueCents: 0,
  };
  const withItem = (over: Partial<RecentAction> = {}) =>
    vi.mocked(loadRecent).mockResolvedValue({ ok: true, data: { items: [item({ appointment: appt, ...over })], readOnly: false } });
  const line = () => screen.getByRole("button", { name: /Marcou Ana Lima/ });
  const horario = {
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
  const preview = () =>
    vi.mocked(previewRecent).mockResolvedValue({
      ok: true,
      data: { before: horario, after: { ...horario, status: "cancelled" }, kind: "cancel", wallet: null, asks: false, selo: "s" } as never,
    });

  it("a linha abre no lugar, com o sino aberto", async () => {
    withItem();
    const dialog = screen.getByRole("dialog", { name: "Notificações" });
    await click(aba("O que eu fiz"));
    await click(line());
    expect(line()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Você marcou")).toBeInTheDocument();
    expect(dialog).toHaveAttribute("open");
    expect(open).not.toHaveBeenCalled();
  });

  it("Desfazer mostra o resumo dentro do card e só age no último botão; CHANGED mantém o resumo", async () => {
    withItem();
    preview();
    vi.mocked(undoRecent).mockResolvedValueOnce({ ok: false, code: "CHANGED" }).mockResolvedValue({
      ok: true,
      data: { redoId: "e:2", message: "Desfeito", sync: "synced", notice: null, booking: null },
    });
    await click(aba("O que eu fiz"));
    await click(line());
    await click(screen.getByRole("button", { name: "Desfazer" }));
    expect(screen.getByRole("alertdialog", { name: "Desfazer esta ação?" })).toBeInTheDocument();
    expect(undoRecent).not.toHaveBeenCalled();
    await click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desfazer" }));
    expect(undoRecent).toHaveBeenCalledWith("e:1", false, "s");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desfazer" }));
    expect(screen.getByRole("button", { name: "Refazer" })).toBeInTheDocument();
  });

  it("passou de 24 h: diz o motivo em uma frase e oferece confirmar", async () => {
    withItem({ blocked: "Mais de 24 h" });
    await click(aba("O que eu fiz"));
    await click(line());
    expect(screen.getByText("Não dá mais para desfazer: passou de 24 h.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desfazer" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar horário" })).toBeInTheDocument();
  });

  it("lote abre só com a frase", async () => {
    withItem({ appointment: null, blocked: "Vários de uma vez" });
    await click(aba("O que eu fiz"));
    await click(line());
    expect(screen.getByText("Não dá para desfazer: vários de uma vez.")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("Editar esconde o sino e o traz de volta na mesma aba e linha", async () => {
    withItem();
    const dialog = screen.getByRole("dialog", { name: "Notificações" });
    await click(aba("O que eu fiz"));
    await click(line());
    await click(screen.getByRole("button", { name: "Editar" }));
    expect(dialog).not.toHaveAttribute("open");
    await click(screen.getByRole("button", { name: "fechar-folha", hidden: true }));
    expect(dialog).toHaveAttribute("open");
    expect(aba("O que eu fiz")).toHaveAttribute("aria-selected", "true");
    expect(line()).toHaveAttribute("aria-expanded", "true");
  });

  it("ao reabrir o sino volta para Avisos e busca de novo", async () => {
    await click(aba("O que eu fiz"));
    await click(screen.getByRole("button", { name: "Fechar" }));
    await openBell();
    expect(aba("Avisos")).toHaveAttribute("aria-selected", "true");
    await click(aba("O que eu fiz"));
    expect(loadRecent).toHaveBeenCalledTimes(2);
  });

  it("falha mostra o erro e deixa tentar de novo", async () => {
    vi.mocked(loadRecent).mockResolvedValueOnce({ ok: false, code: "UNKNOWN" });
    await click(aba("O que eu fiz"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(screen.getByText("Marcou Ana Lima")).toBeInTheDocument();
  });
});
