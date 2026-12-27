import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Motor simulado: só interessa onde o vidro entra
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, GlassSwap: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import { Conferencia, type Efeito } from "@/components/ui/Conferencia";
import { setGlass } from "@/features/glass/useGlass";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  act(() => setGlass(false));
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Props = React.ComponentProps<typeof Conferencia>;
const onConfirm = vi.fn();
const onBack = vi.fn();
const props = (extra: Partial<Props> = {}): Props => ({
  open: true,
  titulo: "Cancelar o horário?",
  linhas: [
    { label: "Cliente", value: "Ana Souza" },
    { label: "Quando", value: "Sex 27/12 às 15:00", antes: "Qui 26/12 às 14:00" },
  ],
  efeitos: [{ texto: "O horário fica livre.", tom: "info" }],
  confirmar: "Cancelar horário",
  onConfirm,
  onBack,
  ...extra,
});
const show = (extra: Partial<Props> = {}) => {
  onConfirm.mockClear();
  onBack.mockClear();
  const view = render(<Conferencia {...props(extra)} />);
  return { ...view, update: (next: Partial<Props>) => view.rerender(<Conferencia {...props({ ...extra, ...next })} />) };
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const final = () => screen.getByRole("button", { name: "Cancelar horário" });
const back = () => screen.getByRole("button", { name: "Voltar" });

describe("Conferencia", () => {
  it("mostra o título como nome, as linhas (com o antes riscado) e os efeitos", () => {
    show();
    expect(screen.getByRole("alertdialog", { name: "Cancelar o horário?" })).toBeInTheDocument();
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("Qui 26/12 às 14:00").tagName).toBe("DEL");
    expect(screen.getByText("O horário fica livre.")).toBeInTheDocument();
  });

  it("toque antes de 500 ms não confirma; depois confirma uma vez", () => {
    show();
    wait(499);
    fireEvent.click(final());
    expect(onConfirm).not.toHaveBeenCalled();
    wait(1);
    fireEvent.click(final());
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("a trava conta de quando fica pronta, não de quando abre", () => {
    const { update } = show({ estado: "loading" });
    wait(2000);
    update({ estado: "ready" });
    wait(100);
    fireEvent.click(final());
    expect(onConfirm).not.toHaveBeenCalled();
    wait(400);
    fireEvent.click(final());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("foco começa no Voltar; Esc chama onBack e não onConfirm", () => {
    show();
    expect(back()).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onBack).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("carregando: botão final desligado", () => {
    show({ estado: "loading" });
    expect(final()).toBeDisabled();
    expect(back()).toBeEnabled();
    expect(screen.queryByText("O horário fica livre.")).toBeNull();
    expect(screen.queryByText("Ana Souza")).toBeNull();
  });

  it("error mostra Tentar de novo e não mostra o botão final", () => {
    const onRetry = vi.fn();
    show({ estado: "error", erro: "Sem internet.", onRetry, caixa: "Avisar no WhatsApp" });
    expect(screen.getByText("Sem internet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Cancelar horário" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(back()).toBeEnabled();
  });

  it("aviso de mudança sai como alerta", () => {
    show({ aviso: "Esse horário mudou. Confira de novo." });
    expect(screen.getByRole("alert")).toHaveTextContent("Esse horário mudou. Confira de novo.");
  });

  it("caixa nasce desmarcada em cada abertura e troca os efeitos", () => {
    const efeitos = (marcada: boolean): Efeito[] => [
      marcada ? { texto: "Ana recebe a mensagem.", tom: "ok" } : { texto: "Ana não recebe aviso.", tom: "info" },
    ];
    const { update } = show({ caixa: "Avisar no WhatsApp", efeitos });
    const caixa = () => screen.getByRole("checkbox", { name: "Avisar no WhatsApp" });
    expect(caixa()).not.toBeChecked();
    expect(screen.getByText("Ana não recebe aviso.")).toBeInTheDocument();
    fireEvent.click(caixa());
    expect(screen.getByText("Ana recebe a mensagem.")).toBeInTheDocument();
    wait(500);
    fireEvent.click(final());
    expect(onConfirm).toHaveBeenCalledWith(true);

    update({ open: false });
    update({ open: true });
    expect(caixa()).not.toBeChecked();
    expect(screen.getByText("Ana não recebe aviso.")).toBeInTheDocument();
  });

  it("caixa que sai da tela não vai marcada na confirmação", () => {
    const { update } = show({ caixa: "Avisar no WhatsApp" });
    fireEvent.click(screen.getByRole("checkbox"));
    update({ caixa: undefined });
    wait(500);
    fireEvent.click(final());
    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("ocupado: botão final e Voltar desligados, Esc não fecha", () => {
    show({ ocupado: true, ocupadoLabel: "Cancelando…", caixa: "Avisar no WhatsApp" });
    expect(screen.getByRole("button", { name: "Cancelando…" })).toBeDisabled();
    expect(back()).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onBack).not.toHaveBeenCalled();
  });

  const clicaAposTrava = () => {
    wait(499);
    fireEvent.click(final());
    expect(onConfirm).not.toHaveBeenCalled();
    wait(1);
    fireEvent.click(final());
    expect(onConfirm).toHaveBeenCalledOnce();
  };

  it("a trava rearma depois de ocupado", () => {
    const { update } = show();
    wait(2000);
    update({ ocupado: true });
    update({ ocupado: false });
    clicaAposTrava();
  });

  it("a trava rearma depois de reabrir", () => {
    const { update } = show();
    wait(2000);
    update({ open: false });
    update({ open: true });
    clicaAposTrava();
  });

  it("a trava rearma quando o aviso aparece e quando muda", () => {
    const { update } = show();
    wait(2000);
    update({ aviso: "Esse horário mudou." });
    clicaAposTrava();
    onConfirm.mockClear();
    update({ aviso: "O sinal foi pago." });
    clicaAposTrava();
  });

  it("o texto do erro é um alerta", () => {
    show({ estado: "error", erro: "Sem internet." });
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet.");
  });

  it("o foco de Tentar de novo não passa para o botão final", () => {
    const { update } = show({ estado: "error", onRetry: vi.fn() });
    const retry = screen.getByRole("button", { name: "Tentar de novo" });
    retry.focus();
    update({ estado: "loading" });
    update({ estado: "ready" });
    expect(retry).not.toBeInTheDocument();
    expect(final()).not.toHaveFocus();
  });

  it("50 itens: o meio rola com aviso, itens e efeitos; título, caixa e botões ficam fora", () => {
    const itens = Array.from({ length: 50 }, (_, i) => ({ id: String(i), titulo: `Cliente ${i}`, detalhe: "Escova", valor: "R$ 80,00" }));
    show({ itens, aviso: "Esse horário mudou.", caixa: "Avisar no WhatsApp" });
    const meio = screen.getByRole("region", { name: "Resumo" });
    expect(meio).toHaveClass("flex-1", "min-h-0", "overflow-y-auto", "overscroll-contain");
    expect(meio).toHaveAttribute("tabindex", "0");
    for (const dentro of [screen.getByRole("alert"), screen.getByText("Ana Souza"), screen.getByText("O horário fica livre.")])
      expect(meio).toContainElement(dentro);
    for (const fora of [screen.getByText("Cancelar o horário?"), screen.getByRole("checkbox"), final(), back()])
      expect(meio).not.toContainElement(fora);

    const lista = within(meio).getByRole("list");
    expect(within(lista).getAllByRole("listitem")).toHaveLength(50);
    expect(lista).toHaveClass("max-h-[35dvh]", "overflow-y-auto");
    // Sem contain: no fim da lista o gesto segue para a área do meio
    expect(lista).not.toHaveClass("overscroll-contain");
    expect(lista).toHaveAttribute("tabindex", "0");
  });

  it("sem a chave não há data-glass-host; com a chave há, e o papel e o nome são iguais", async () => {
    const { unmount } = show();
    expect(document.querySelector("[data-glass-host]")).toBeNull();
    expect(document.querySelector(".folha-solta-x")).toBeNull();
    unmount();

    vi.useRealTimers();
    act(() => setGlass(true));
    show();
    const dialog = screen.getByRole("alertdialog", { name: "Cancelar o horário?" });
    expect(dialog).toHaveAttribute("data-glass-host");
    // Mais de um corpo: a folha e o botão final
    expect((await screen.findAllByTestId("vidro")).length).toBeGreaterThan(0);
    fireEvent.click(dialog.querySelector(".folha-solta-x")!);
    expect(onBack).toHaveBeenCalledOnce();
  });

  // O botão vermelho comum vira vidro e o texto some: no vidro o cancelar é de segurar, com o vermelho fraco
  it("com o vidro, o botão de perigo é de segurar e só vale depois da trava", async () => {
    vi.useRealTimers();
    act(() => setGlass(true));
    show({ danger: true });
    const segurar = await screen.findByRole("button", { name: /Segure para cancelar horário/ });
    expect(segurar).toHaveClass("segurar-excluir", "segurar-suave");
    expect(screen.getByRole("button", { name: "Voltar" })).toHaveFocus();
    fireEvent.click(segurar);
    fireEvent.click(segurar);
    expect(onConfirm).not.toHaveBeenCalled();
    await act(() => new Promise((r) => setTimeout(r, 550)));
    fireEvent.click(segurar);
    fireEvent.click(segurar);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
