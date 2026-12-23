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

const appleButton = () => screen.queryByRole("button", { name: "Entrar com a Apple" });

describe("botão Entrar com a Apple", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sem a Apple configurada não aparece", () => {
    render(<LoginForm />);
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeInTheDocument();
    expect(appleButton()).not.toBeInTheDocument();
  });

  it("toca e vai para a Apple; o do Google só fica desabilitado", () => {
    render(<LoginForm apple />);
    fireEvent.click(appleButton()!);
    expect(social).toHaveBeenCalledWith({ provider: "apple", callbackURL: "/entrar", errorCallbackURL: "/login" });
    expect(screen.getByRole("button", { name: "Abrindo a Apple…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeDisabled();
  });
});
