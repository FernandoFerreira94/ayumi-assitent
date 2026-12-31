import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const social = vi.fn(() => new Promise<never>(() => {}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signIn: { social } } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as typeof window.matchMedia;

const { LoginForm } = await import("@/app/login/LoginForm");

const appleButton = () => screen.queryByRole("button", { name: "Continuar com a Apple" });

describe("botão Continuar com a Apple", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sem a Apple configurada não aparece", () => {
    render(<LoginForm />);
    expect(screen.getByRole("button", { name: "Continuar com o Google" })).toBeInTheDocument();
    expect(appleButton()).not.toBeInTheDocument();
  });

  it("toca e vai para a Apple; o do Google só fica desabilitado", () => {
    render(<LoginForm apple />);
    fireEvent.click(appleButton()!);
    expect(social).toHaveBeenCalledWith({ provider: "apple", callbackURL: "/entrar", errorCallbackURL: "/login" });
    expect(screen.getByRole("button", { name: "Abrindo a Apple…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continuar com o Google" })).toBeDisabled();
  });
});

describe("login vindo do convite", () => {
  it("abre em Criar conta, com o nome do estabelecimento e o e-mail do convite", () => {
    render(<LoginForm invite={{ salon: "Espaço Norte", email: "bia@exemplo.com" }} />);
    expect(screen.getByRole("heading", { name: "Entre na equipe de Espaço Norte" })).toBeTruthy();
    expect((document.getElementById("signup-email") as HTMLInputElement).defaultValue).toBe("bia@exemplo.com");
  });
});
