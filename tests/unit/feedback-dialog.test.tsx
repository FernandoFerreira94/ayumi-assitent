import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ sendLaunchFeedback: vi.fn(), skipLaunchFeedback: vi.fn() }));
vi.mock("@/features/launch/actions", () => actions);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

import { ASK_EVERY_MS, FeedbackDialog } from "@/features/launch/FeedbackDialog";

// jsdom não implementa showModal/close
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

const tick = () => act(() => vi.advanceTimersByTime(ASK_EVERY_MS));
function open() {
  render(<FeedbackDialog />);
  tick();
  vi.useRealTimers();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  actions.sendLaunchFeedback.mockResolvedValue({ ok: true });
  actions.skipLaunchFeedback.mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

describe("FeedbackDialog", () => {
  it("pergunta primeiro, sem mostrar o formulário", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Quer dar sua opinião sobre o Bubbly?" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("espera outro alerta fechar antes de abrir", () => {
    const other = document.body.appendChild(document.createElement("dialog"));
    other.open = true;
    render(<FeedbackDialog />);
    tick();
    expect(screen.queryByRole("dialog", { name: /sua opinião/ })).toBeNull();
    other.remove();
    tick();
    expect(screen.getByRole("dialog", { name: /sua opinião/ })).toBeTruthy();
  });

  it("aceitar abre as perguntas e enviar agradece e fecha", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Dar minha opinião" }));
    fireEvent.change(screen.getByLabelText("O que está faltando?"), { target: { value: "Relatório" } });
    fireEvent.click(screen.getByRole("radio", { name: "9" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(actions.sendLaunchFeedback).toHaveBeenCalledWith({ helps: "", missing: "Relatório", score: 9 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("falha ao enviar mantém o que foi escrito", async () => {
    actions.sendLaunchFeedback.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Dar minha opinião" }));
    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("UNKNOWN"));
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "5" }).checked).toBe(true);
  });

  it("Agora não fecha, grava e oferece tentar de novo se falhar", async () => {
    actions.skipLaunchFeedback.mockRejectedValue(new Error("offline"));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NETWORK", expect.any(Function)));
    expect(actions.skipLaunchFeedback).toHaveBeenCalledOnce();
  });
});
