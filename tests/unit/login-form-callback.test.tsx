import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** O link de confirmação de e-mail leva o plano junto: funciona até em outro navegador, sem o cookie da escolha. */

let query = "";
const signUp = vi.fn<(input: { callbackURL: string }) => Promise<{ error: null }>>(async () => ({ error: null }));
const replace = vi.fn();
const signIn = vi.fn<(input: { callbackURL: string }) => Promise<{ error: { code: string } }>>(async () => ({
  error: { code: "EMAIL_NOT_VERIFIED" },
}));
const resend = vi.fn<(input: { callbackURL: string }) => Promise<{ error: null }>>(async () => ({ error: null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signUp: { email: (input: { callbackURL: string }) => signUp(input) },
    signIn: { email: (input: { callbackURL: string }) => signIn(input) },
    sendVerificationEmail: (input: { callbackURL: string }) => resend(input),
  },
}));
vi.mock("@/features/auth/save-password", () => ({ offerToSavePassword: vi.fn() }));

import { LoginForm } from "@/app/login/LoginForm";

async function createAccount() {
  render(<LoginForm />);
  fireEvent.click(screen.getByRole("button", { name: "Continuar com e-mail" }));
  fireEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
  fireEvent.change(document.querySelector('input[name="name"]')!, { target: { value: "Bia Souza" } });
  fireEvent.change(document.querySelector('input[name="email"]')!, { target: { value: "bia@x.com" } });
  fireEvent.change(document.querySelector('input[name="new-password"]')!, { target: { value: "Senha-forte-123" } });
  fireEvent.submit(document.querySelector('input[name="new-password"]')!.closest("form")!);
  await waitFor(() => expect(signUp).toHaveBeenCalled());
  return signUp.mock.calls[0]![0].callbackURL;
}

beforeEach(() => {
  signUp.mockClear();
  window.matchMedia = ((media: string) => ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("retorno da confirmação de e-mail", () => {
  it("com plano na URL, leva plano, ia e período", async () => {
    query = "plano=individual&ia=0&periodo=m";
    expect(await createAccount()).toBe("/login?confirmado=1&plano=individual&ia=0&periodo=m");
  });

  it("sem plano, fica como antes", async () => {
    query = "";
    expect(await createAccount()).toBe("/login?confirmado=1");
  });

  it("plano desconhecido não entra no endereço", async () => {
    query = "plano=premium&next=https://mal.example";
    expect(await createAccount()).toBe("/login?confirmado=1");
  });
});

describe("entrar, reenviar e link vencido", () => {
  const PLAN = "plano=individual&ia=0&periodo=m";

  it("entrar e reenviar levam o plano no link", async () => {
    query = PLAN;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Continuar com e-mail" }));
    fireEvent.change(document.querySelector('input[name="email"]')!, { target: { value: "bia@x.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "Senha-forte-123" } });
    fireEvent.submit(document.querySelector('input[name="email"]')!.closest("form")!);
    await waitFor(() => expect(signIn).toHaveBeenCalled());
    expect(signIn.mock.calls[0]![0].callbackURL).toBe(`/login?confirmado=1&${PLAN}`);
    // O botão de reenviar libera depois da contagem de 60 s (um passo por segundo)
    for (let i = 0; i < 61; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    fireEvent.click(screen.getByRole("button", { name: /Reenviar/ }));
    await waitFor(() => expect(resend).toHaveBeenCalled());
    expect(resend.mock.calls[0]![0].callbackURL).toBe(`/login?confirmado=1&${PLAN}`);
  });

  it("link vencido limpa o erro do endereço sem perder o plano", () => {
    query = `confirmado=1&${PLAN}&error=TOKEN_EXPIRED`;
    render(<LoginForm />);
    expect(replace).toHaveBeenCalledWith(`/login?${PLAN}`);
  });
});

describe("uma tela só, com o mascote trocando de lugar", () => {
  const ir = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("entrada limpa: sem saudação à vista, e só Apple e Google como botões cheios", () => {
    query = "";
    render(<LoginForm apple />);
    expect(screen.getByRole("heading", { level: 1, name: "Entrar no Bubbly" })).toHaveClass("sr-only");
    expect(screen.queryByText(/eu sou/)).toBeNull();
    expect(document.querySelectorAll(".pal-social")).toHaveLength(2);
    for (const name of ["Criar conta", "Continuar com e-mail", "Esqueceu a senha?"]) {
      expect(screen.getByRole("button", { name })).not.toHaveClass("btn-glass");
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-11");
    }
  });

  it("Esqueceu a senha? abre direto o pedido do link", () => {
    query = "";
    render(<LoginForm />);
    ir("Esqueceu a senha?");
    expect(screen.getByLabelText("E-mail da conta")).toBeInTheDocument();
  });

  it("o e-mail digitado para entrar vai junto para Criar conta, com o mesmo mascote na tela", () => {
    query = "";
    render(<LoginForm />);
    const mascote = document.querySelector("[data-mascote]");
    ir("Continuar com e-mail");
    fireEvent.input(document.querySelector('input[name="email"]')!, { target: { value: "bia@x.com" } });
    ir("Criar conta");
    expect((document.querySelector("#signup-email") as HTMLInputElement).value).toBe("bia@x.com");
    expect(document.querySelector("[data-mascote]")).toBe(mascote);
  });

  it("voltou do provedor com erro: aviso e os dois botões na tela", () => {
    query = "error=ACCESS_DENIED";
    render(<LoginForm apple />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar com a Apple" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continuar com o Google" })).toBeEnabled();
  });
});
