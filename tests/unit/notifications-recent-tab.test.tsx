import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecentAction } from "@/features/recent-actions/rules";

const open = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: open }));
vi.mock("@/features/recent-actions/actions", () => ({ loadRecent: vi.fn(), undoRecent: vi.fn() }));
vi.mock("@/features/notifications/actions", () => ({ markAllAvisosRead: vi.fn(), markClientAvisoRead: vi.fn() }));
vi.mock("@/features/public-booking/actions", () => ({ refusePublicBookingAction: vi.fn() }));
vi.mock("@/features/public-booking/ApproveSheet", () => ({ ApproveSheet: () => null }));
vi.mock("@/features/waitlist/OfferSheet", () => ({ OfferSheet: () => null }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: vi.fn() }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({ EditDetailsSheet: () => null }));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => null }));
vi.mock("@/features/messaging/ConversationHost", () => ({ OPEN_CONVERSATION: "abrir", openConversation: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const { NotificationsSheet } = await import("@/features/notifications/NotificationsSheet");
const { loadRecent, undoRecent } = await import("@/features/recent-actions/actions");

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

  it("Desfazer resolve na própria linha, sem fechar o sino", async () => {
    vi.mocked(undoRecent).mockResolvedValue({
      ok: true,
      data: { redoId: null, message: "Agendamento de Ana cancelado", sync: "synced", notice: null, booking: null },
    });
    await click(aba("O que eu fiz"));
    await click(screen.getByRole("button", { name: "Desfazer" }));
    expect(undoRecent).toHaveBeenCalledWith("e:1", false);
    expect(screen.getByRole("dialog", { name: "Notificações" })).toHaveAttribute("open");
    expect(screen.getByRole("status")).toHaveTextContent("Agendamento de Ana cancelado");
    expect(open).not.toHaveBeenCalled();
  });

  it("tocar na linha fecha o sino e abre a lista nela", async () => {
    const dialog = screen.getByRole("dialog", { name: "Notificações" });
    await click(aba("O que eu fiz"));
    await click(screen.getByRole("button", { name: /Marcou Ana Lima/ }));
    expect(dialog).not.toHaveAttribute("open");
    expect(open).toHaveBeenCalledWith("e:1");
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
