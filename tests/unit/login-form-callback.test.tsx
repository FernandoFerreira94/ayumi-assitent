import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** O link de confirmação de e-mail leva o plano junto: funciona até em outro navegador, sem o cookie da escolha. */

let query = "";
const signUp = vi.fn<(input: { callbackURL: string }) => Promise<{ error: null }>>(async () => ({ error: null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { signUp: { email: (input: { callbackURL: string }) => signUp(input) } },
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
afterEach(cleanup);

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
