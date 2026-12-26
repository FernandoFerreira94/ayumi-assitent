import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LockStatus } from "@/features/native/lock";

const m = vi.hoisted(() => ({
  native: true,
  status: vi.fn(),
  setOptions: vi.fn(),
  problem: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => m.native, isPluginAvailable: () => true },
  registerPlugin: () => ({ status: m.status, setOptions: m.setOptions, confirm: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { problem: m.problem } }));

import { LockCard } from "@/features/native/LockCard";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);

const OFF: LockStatus = { available: true, kind: "face", open: false, actions: false };

const card = () => screen.findByRole("button", { name: /Bloqueio do app/ });
async function openSheet() {
  fireEvent.click(await card());
  return screen.findByRole("dialog");
}
const toggle = (name: string) => screen.getByRole("switch", { name });
const comeBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));

beforeEach(() => {
  m.native = true;
  m.status.mockReset().mockResolvedValue(OFF);
  m.setOptions.mockReset().mockResolvedValue({ ok: true });
  m.problem.mockReset();
});

describe("LockCard", () => {
  it("sem o plugin não renderiza nada", () => {
    m.native = false;
    const { container } = render(<LockCard />);
    expect(container).toBeEmptyDOMElement();
    expect(m.status).not.toHaveBeenCalled();
  });

  it("status que falha não mostra o cartão", async () => {
    m.status.mockRejectedValue(new Error("x"));
    const { container } = render(<LockCard />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it("celular sem senha explica e não abre a folha", async () => {
    m.status.mockResolvedValue({ ...OFF, available: false });
    render(<LockCard />);
    const hint = await screen.findByText("Crie uma senha no celular para usar");
    // Precisa quebrar linha: cortada em 320 px, a pessoa não sabe o que fazer
    expect(hint).not.toHaveClass("truncate");
    fireEvent.click(hint);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a folha vem da Gaveta do app, nunca direto do vaul", () => {
    const source = readFileSync(resolve(process.cwd(), "src/features/native/LockCard.tsx"), "utf8");
    expect(source).not.toContain('from "vaul"');
    expect(source).toContain('from "@/components/ui/Gaveta"');
  });

  it.each([
    [{}, "Desligado"],
    [{ open: true }, "Ligado"],
    [{ actions: true }, "Ligado"],
  ])("o cartão resume o estado %o", async (on, text) => {
    m.status.mockResolvedValue({ ...OFF, ...on });
    render(<LockCard />);
    expect(await card()).toHaveTextContent(text);
  });

  it.each([
    ["face", "Face ID"],
    ["touch", "Touch ID"],
    ["generic", "Digital, rosto ou senha do celular"],
  ] as const)("a folha diz quem confirma (%s)", async (kind, name) => {
    m.status.mockResolvedValue({ ...OFF, kind });
    render(<LockCard />);
    expect(await openSheet()).toHaveAccessibleDescription(name);
  });

  it("ligar Ao abrir o app pede o estado novo e mostra ligado", async () => {
    render(<LockCard />);
    await openSheet();
    fireEvent.click(toggle("Ao abrir o app"));
    expect(m.setOptions).toHaveBeenCalledWith({ open: true, actions: false });
    await waitFor(() => expect(toggle("Ao abrir o app")).toBeChecked());
    expect(toggle("Ao cancelar e excluir")).not.toBeChecked();
  });

  it("sem confirmação o interruptor fica como estava", async () => {
    m.setOptions.mockResolvedValue({ ok: false });
    render(<LockCard />);
    await openSheet();
    await act(async () => void fireEvent.click(toggle("Ao cancelar e excluir")));
    expect(m.setOptions).toHaveBeenCalledWith({ open: false, actions: true });
    expect(toggle("Ao cancelar e excluir")).not.toBeChecked();
    expect(toggle("Ao cancelar e excluir")).toBeEnabled();
  });

  it("erro do celular avisa e mantém o estado", async () => {
    m.setOptions.mockRejectedValue(new Error("x"));
    render(<LockCard />);
    await openSheet();
    await act(async () => void fireEvent.click(toggle("Ao abrir o app")));
    expect(m.problem).toHaveBeenCalledWith("Não deu para confirmar", "Tente de novo.");
    expect(toggle("Ao abrir o app")).not.toBeChecked();
  });

  it("com o pedido aberto os dois travam e voltar ao app não passa por cima", async () => {
    let answer!: (r: { ok: boolean }) => void;
    m.setOptions.mockReturnValue(new Promise((r) => (answer = r)));
    render(<LockCard />);
    await openSheet();
    fireEvent.click(toggle("Ao abrir o app"));
    expect(toggle("Ao abrir o app")).toBeDisabled();
    expect(toggle("Ao cancelar e excluir")).toBeDisabled();
    fireEvent.click(toggle("Ao cancelar e excluir"));
    expect(m.setOptions).toHaveBeenCalledTimes(1);
    await comeBack();
    expect(m.status).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ok: true }));
    expect(toggle("Ao abrir o app")).toBeChecked();
  });

  it("leitura começada antes da troca não desfaz o que foi confirmado", async () => {
    render(<LockCard />);
    await openSheet();
    let late!: (s: LockStatus) => void;
    m.status.mockReturnValueOnce(new Promise<LockStatus>((r) => (late = r)));
    await comeBack();
    await act(async () => void fireEvent.click(toggle("Ao abrir o app")));
    await act(async () => late(OFF));
    expect(toggle("Ao abrir o app")).toBeChecked();
  });

  it("ao voltar para o app lê o status de novo", async () => {
    render(<LockCard />);
    expect(await card()).toHaveTextContent("Desligado");
    m.status.mockResolvedValue({ ...OFF, open: true });
    await comeBack();
    expect(await card()).toHaveTextContent("Ligado");
  });

  it("senha retirada com a folha aberta: fecha a folha e explica no cartão", async () => {
    render(<LockCard />);
    await openSheet();
    m.status.mockResolvedValue({ ...OFF, available: false });
    await comeBack();
    expect(screen.getByText("Crie uma senha no celular para usar")).toBeInTheDocument();
    // O vaul só desmonta no fim da animação, que o jsdom não roda: vale o estado.
    expect(document.querySelector("[data-vaul-drawer]")).toHaveAttribute("data-state", "closed");
  });
});
