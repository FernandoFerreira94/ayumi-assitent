import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerRegister } from "@/components/nav/ServiceWorkerRegister";
import { StoreGate } from "@/features/install/StoreGate";
import { BrowserOnly } from "@/features/install/BrowserOnly";
import { siteUrlToOverlay } from "@/features/native/site-links";

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const APP = `${ANDROID} BubblyApp/0.1`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
// A chave ligada, para o iPhone ter loja
vi.mock("@/features/install/app-store.json", () => ({
  default: { live: true, url: "https://apps.apple.com/br/app/id6851317208" },
}));
const setUa = (value: string) => Object.defineProperty(navigator, "userAgent", { value, configurable: true });

beforeEach(() => {
  sessionStorage.clear();
  window.matchMedia = ((media: string) => ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => vi.unstubAllEnvs());

// O service worker do Android refaz o pedido sem o "BubblyApp/": o servidor oferece a loja para quem já está no app
describe("app da loja quando o servidor pensa que é o Chrome", () => {
  const gate = (
    <StoreGate store="google" mascot="bolha">
      <p>formulário</p>
    </StoreGate>
  );
  it("no app, mostra o formulário", () => {
    setUa(APP);
    render(gate);
    expect(screen.getByText("formulário")).toBeTruthy();
    expect(screen.queryByText("Baixe o Bubbly")).toBeNull();
  });
  it("no Chrome, continua mostrando a loja", () => {
    setUa(ANDROID);
    render(gate);
    expect(screen.getByText("Baixe o Bubbly")).toBeTruthy();
  });
  it("o que leva ao site some só no app", () => {
    setUa(APP);
    const link = (
      <BrowserOnly inApp={false}>
        <a href="https://bubbly.app.br">Voltar ao site</a>
      </BrowserOnly>
    );
    const { unmount } = render(link);
    expect(screen.queryByText("Voltar ao site")).toBeNull();
    unmount();
    setUa(ANDROID);
    render(link);
    expect(screen.getByText("Voltar ao site")).toBeTruthy();
  });
});

describe("tela da loja no iPhone", () => {
  // A escolha de seguir pelo navegador também mora numa variável do módulo: cada caso começa com um módulo novo
  const load = async () => {
    vi.resetModules();
    return (await import("@/features/install/StoreGate")).StoreGate;
  };
  const gate = (Gate: typeof StoreGate, store: "apple" | null = "apple") => (
    <Gate store={store} mascot="bolha">
      <p>formulário</p>
    </Gate>
  );
  afterEach(() => Reflect.deleteProperty(navigator, "standalone"));

  it("mostra só o selo da Apple, e continuar abre o formulário", async () => {
    setUa(IPHONE);
    render(gate(await load()));
    expect(screen.getByText("Baixe o Bubbly")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Baixar na App Store" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Disponível no Google Play" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continuar pelo navegador" }));
    expect(screen.getByText("formulário")).toBeTruthy();
  });
  it("no app da loja, mostra o formulário", async () => {
    setUa(`${IPHONE} BubblyApp/0.1`);
    render(gate(await load()));
    expect(screen.getByText("formulário")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Baixar na App Store" })).toBeNull();
  });
  it("aberto pelo ícone (navigator.standalone), vai direto ao formulário", async () => {
    setUa(IPHONE);
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    render(gate(await load()));
    expect(screen.getByText("formulário")).toBeTruthy();
  });
  it.each([IPHONE, ANDROID])("sem oferta, a aba fica marcada e a tela não volta: %s", async (ua) => {
    setUa(ua);
    const Gate = await load();
    const { rerender } = render(gate(Gate, null));
    rerender(gate(Gate));
    expect(screen.getByText("formulário")).toBeTruthy();
    expect(screen.queryByText("Baixe o Bubbly")).toBeNull();
  });
});

describe("ServiceWorkerRegister", () => {
  const register = vi.fn(() => Promise.resolve());
  const unregister = vi.fn(() => Promise.resolve(true));
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    register.mockClear();
    unregister.mockClear();
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register, getRegistrations: () => Promise.resolve([{ unregister }]) },
      configurable: true,
    });
  });
  it("no app da loja não registra e remove o que já existia", async () => {
    setUa(APP);
    render(<ServiceWorkerRegister />);
    await waitFor(() => expect(unregister).toHaveBeenCalledTimes(1));
    expect(register).not.toHaveBeenCalled();
  });
  it("no navegador registra", () => {
    setUa(ANDROID);
    render(<ServiceWorkerRegister />);
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(unregister).not.toHaveBeenCalled();
  });
});

describe("siteUrlToOverlay (o que abre por cima do app)", () => {
  it("só páginas do site público", () => {
    expect(siteUrlToOverlay("https://bubbly.app.br/termos")).toBe("https://bubbly.app.br/termos");
    for (const href of ["https://app.bubbly.app.br/agenda", "https://wa.me/5512", "https://bubbly.app.br.evil.com/", "tel:1", ""])
      expect(siteUrlToOverlay(href)).toBeNull();
  });
});
