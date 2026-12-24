import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlassToasts } from "@/components/feedback/GlassToasts";
import { getToastSink, setToastSink } from "@/components/feedback/toast-sink";
import { AppToaster, notify } from "@/components/feedback/toast";

// jsdom não mede layout; o kit só precisa que exista
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Element.prototype.getAnimations ??= () => [];

afterEach(() => {
  cleanup();
  setToastSink(null);
});

describe("destino dos avisos", () => {
  it("sem destino, vai para o Sonner", async () => {
    render(<AppToaster />);
    act(() => void notify.success("Salvo"));
    await waitFor(() => expect(document.querySelector("[data-sonner-toast]")).not.toBeNull());
  });
  it("com destino, o aviso não aparece duas vezes", () => {
    const show = vi.fn(() => "g1");
    setToastSink({ show, dismiss: vi.fn(), owns: (id) => id === "g1" });
    notify.undoable("Agendamento cancelado", vi.fn(), undefined, "warning");
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "warning", duration: 6000, action: expect.objectContaining({ label: "Desfazer" }) }),
    );
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  });
  it("carregando nascido no Sonner termina no Sonner", () => {
    render(<AppToaster />);
    let id: string | number;
    act(() => {
      id = notify.loading("Excluindo");
    });
    const show = vi.fn(() => "g2");
    setToastSink({ show, dismiss: vi.fn(), owns: () => false });
    act(() => void notify.success("Excluído", undefined, id));
    expect(show).not.toHaveBeenCalled();
  });
  it("sem id, dismiss limpa os dois", () => {
    const dismiss = vi.fn();
    setToastSink({ show: vi.fn(() => "g3"), dismiss, owns: () => true });
    notify.dismiss();
    expect(dismiss).toHaveBeenCalledWith(undefined);
  });
});

describe("pilha em vidro", () => {
  it("mostra o texto e o Desfazer que funciona", async () => {
    const undo = vi.fn();
    render(<GlassToasts />);
    expect(getToastSink()).not.toBeNull();
    act(() => void notify.undoable("Atendimento concluído", undo));
    expect(await screen.findByText("Atendimento concluído")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(undo).toHaveBeenCalledOnce();
  });
  it("carregando vira sucesso no mesmo aviso", async () => {
    render(<GlassToasts />);
    let id: string | number;
    act(() => {
      id = notify.loading("Excluindo");
    });
    act(() => void notify.success("Excluído", undefined, id));
    expect(await screen.findByText("Excluído")).toBeInTheDocument();
    expect(screen.queryByText("Excluindo")).toBeNull();
  });
  it("ao desmontar, o destino sai", () => {
    const { unmount } = render(<GlassToasts />);
    unmount();
    expect(getToastSink()).toBeNull();
  });
});
