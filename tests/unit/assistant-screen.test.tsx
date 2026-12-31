import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/salon/mascot-actions", () => ({ saveMascot: vi.fn() }));

import { AssistantScreen } from "@/features/onboarding/AssistantScreen";
import { saveMascot } from "@/features/salon/mascot-actions";

// A entrada tem a folha "Como funciona?" (vaul); jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

describe("Seu assistente (primeiro acesso)", () => {
  beforeEach(() => {
    delete document.documentElement.dataset.mascot;
    localStorage.clear();
    vi.mocked(saveMascot).mockReset().mockResolvedValue({ ok: true, data: { days: 1, formal: false } });
  });

  it("salva no servidor o mascote que a pessoa escolheu (a prévia não conta como salvo)", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<AssistantScreen firstName="Carla" segments={[]} onDone={onDone} />);
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    await user.click(screen.getByRole("tab", { name: "Masculino" }));
    await user.click(screen.getByRole("button", { name: "Topete" }));
    await user.click(screen.getByRole("button", { name: "Continuar com Topete" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(saveMascot).toHaveBeenCalledWith("topete");
  });

  it("salva o Topete sugerido para barbearia, mesmo sem a pessoa tocar em nada", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<AssistantScreen firstName="Carla" segments={["barbeiro"]} onDone={onDone} />);
    await user.click(screen.getByRole("button", { name: "Continuar com Topete" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(saveMascot).toHaveBeenCalledWith("topete");
  });

  it("Pular desfaz a prévia e não salva nada", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<AssistantScreen firstName="Carla" segments={[]} onDone={onDone} />);
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    await user.click(screen.getByRole("tab", { name: "Masculino" }));
    await user.click(screen.getByRole("button", { name: "Topete" }));
    await user.click(screen.getByRole("button", { name: "Pular" }));
    expect(onDone).toHaveBeenCalled();
    expect(saveMascot).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.mascot).toBeUndefined();
  });

  it("reaberto no meio do primeiro acesso, mostra e mantém o mascote já escolhido", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    const tela = <AssistantScreen firstName="Carla" segments={[]} onDone={onDone} />;
    // Como no navegador: o HTML vem do servidor (sempre Bolha) e o <html> já está com a escolha
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(tela);
    document.documentElement.dataset.mascot = "topete";
    const root = await act(() => hydrateRoot(container, tela));

    await user.click(screen.getByRole("button", { name: "Continuar com Topete" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(saveMascot).toHaveBeenCalledWith("topete");
    expect(document.documentElement.dataset.mascot).toBe("topete");
    act(() => root.unmount());
    container.remove();
  });
});
