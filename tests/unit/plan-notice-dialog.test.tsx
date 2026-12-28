import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ dismissPlanNoticeAction: vi.fn() }));
vi.mock("@/features/billing/plan-notice-actions", () => actions);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null }));

import { planNotice } from "@/features/billing/plan-change";
import { PlanNoticeDialog, SHOW_EVERY_MS } from "@/features/billing/ui/PlanNoticeDialog";

// jsdom não implementa showModal/close
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

const facts = { agenda: false, officialWhatsapp: false };
const gained = planNotice("gratis:individual", "gratis:empresa", facts)!;
const lost = planNotice("gratis:empresa", "gratis:individual", facts)!;
const tick = () => act(() => vi.advanceTimersByTime(SHOW_EVERY_MS));
function open(notice = gained) {
  render(<PlanNoticeDialog notice={notice} />);
  tick();
  vi.useRealTimers();
}
const list = (name: string) => within(screen.getByRole("list", { name })).getAllByRole("listitem").map((l) => l.textContent);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.clearAllMocks();
  actions.dismissPlanNoticeAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("aviso de mudança de plano", () => {
  it("ganho: mostra o plano novo, o que é novo e o que continua", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Seu plano agora é o Empresa" })).toBeTruthy();
    expect(list("Novo para você")).toEqual(gained.news);
    expect(list("Continua com você")).toEqual(gained.keeps);
    expect(screen.queryByRole("list", { name: "O que saiu" })).toBeNull();
  });

  it("perda: mostra o que saiu e diz que os dados continuam", () => {
    open(lost);
    expect(list("O que saiu")).toEqual(lost.lost);
    expect(screen.getByText("Clientes, agenda e histórico continuam salvos.")).toBeTruthy();
  });

  it("espera outro alerta fechar", () => {
    const other = document.createElement("div");
    other.setAttribute("role", "dialog");
    document.body.append(other);
    render(<PlanNoticeDialog notice={gained} />);
    tick();
    expect(screen.queryByRole("heading")).toBeNull();
    other.remove();
    tick();
    expect(screen.getByRole("heading", { name: gained.title })).toBeTruthy();
  });

  it("Entendi grava o plano mostrado e fecha", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("heading")).toBeNull();
    await waitFor(() => expect(actions.dismissPlanNoticeAction).toHaveBeenCalledWith("gratis:empresa"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("falha ao gravar: mostra o erro com tentar de novo", async () => {
    actions.dismissPlanNoticeAction.mockRejectedValueOnce(new Error("rede"));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NETWORK", expect.any(Function)));
    act(() => toast.error.mock.calls[0]![1]());
    await waitFor(() => expect(actions.dismissPlanNoticeAction).toHaveBeenCalledTimes(2));
  });
});
