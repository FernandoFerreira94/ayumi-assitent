import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InstallGuide, InstallSheet } from "@/features/install/InstallGuide";
import type { InstallState } from "@/features/install/useInstall";

// A folha usa vaul; jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

let current: InstallState | null = null;
// Chave desligada; a ligada está em app-store-ligada.test.tsx. Fixa aqui para ligar a chave não quebrar estes testes.
vi.mock("@/features/install/app-store.json", () => ({
  default: { live: false, url: "https://apps.apple.com/br/app/id6851317208" },
}));
vi.mock("@/features/install/useInstall", () => ({ useInstall: () => current }));

type Setup = Pick<InstallState, "platform" | "canPrompt">;
const state = ({ platform, canPrompt }: Setup): InstallState => ({ platform, canPrompt, prompt: async () => {} });
const renderSheet = (s: Setup) => render(<InstallSheet install={state(s)} open onOpenChange={() => {}} />);
const renderGuide = (s: Setup, props: { compact?: boolean } = {}) => {
  current = state(s);
  return render(<InstallGuide {...props} />);
};

const BADGE = "Disponível no Google Play";

beforeEach(() => {
  current = null;
});

describe("folha de instalar", () => {
  it("Android: a folha tem o selo e nenhum passo a passo", () => {
    renderSheet({ platform: "android", canPrompt: true });
    expect(screen.getByRole("dialog", { name: "Baixe o Bubbly" })).toBeTruthy();
    expect(screen.getByRole("link", { name: BADGE })).toBeTruthy();
    expect(screen.queryByText("Instalar agora")).toBeNull();
    expect(screen.queryByText(/Adicionar à tela inicial/)).toBeNull();
  });
  it("iPhone: passo a passo do Safari, sem selo", () => {
    renderSheet({ platform: "ios", canPrompt: false });
    expect(screen.getByText("Adicionar à Tela de Início")).toBeTruthy();
    expect(screen.queryByRole("link", { name: BADGE })).toBeNull();
  });
  it("computador: passos do iPhone e selo para Android", () => {
    renderSheet({ platform: "other", canPrompt: false });
    expect(screen.getByText("Adicionar à Tela de Início")).toBeTruthy();
    expect(screen.getByRole("link", { name: BADGE })).toBeTruthy();
  });
  it("computador com instalador do Chrome ainda oferece Instalar agora", () => {
    renderSheet({ platform: "other", canPrompt: true });
    expect(screen.getByText("Instalar agora")).toBeTruthy();
  });
});

describe("botão da login (compact)", () => {
  // O selo da login fica no fim da página (page.tsx); abaixo de "Criar conta" só o que já havia na main
  it("computador: só o botão dos passos, sem selo", () => {
    renderGuide({ platform: "other", canPrompt: false }, { compact: true });
    expect(screen.queryByRole("link", { name: BADGE })).toBeNull();
    expect(screen.getByRole("button", { name: "Como instalar o app no celular" })).toBeTruthy();
  });
  it("Android: nada", () => {
    const { container } = renderGuide({ platform: "android", canPrompt: false }, { compact: true });
    expect(container.innerHTML).toBe("");
  });
  it("iPhone: só o botão que abre o passo a passo", () => {
    renderGuide({ platform: "ios", canPrompt: false }, { compact: true });
    expect(screen.queryByRole("link", { name: BADGE })).toBeNull();
    expect(screen.getByRole("button", { name: "Como instalar o app no celular" })).toBeTruthy();
  });
});

describe("botão dos ajustes (sem compact)", () => {
  it("Android: o selo", () => {
    renderGuide({ platform: "android", canPrompt: false });
    expect(screen.getByRole("link", { name: BADGE })).toBeTruthy();
  });
  it("computador: selo e botão dos passos", () => {
    renderGuide({ platform: "other", canPrompt: false });
    expect(screen.getByRole("link", { name: BADGE })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Como instalar o app no celular" })).toBeTruthy();
  });
  it("iPhone: só o botão", () => {
    renderGuide({ platform: "ios", canPrompt: false });
    expect(screen.queryByRole("link", { name: BADGE })).toBeNull();
    expect(screen.getByRole("button", { name: "Como instalar o app no celular" })).toBeTruthy();
  });
});
