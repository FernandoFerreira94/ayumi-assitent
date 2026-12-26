import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const confirmInvite = vi.fn(async () => ({ ok: false, code: "INVITE_EMAIL" }));
vi.mock("@/features/team/actions", () => ({ confirmInvite, declineInvite: vi.fn() }));
const signOut = vi.fn();
const resetLock = vi.fn();
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("@/features/native/lock", () => ({ resetLock }));

const { EmailMismatch, InviteConfirm } = await import("@/app/convite/[token]/InviteConfirm");

describe("convite para outro e-mail", () => {
  it("INVITE_EMAIL mostra os dois e-mails e as saídas", async () => {
    render(<InviteConfirm token="t" expected="bia@gmail.com" current="bia@outlook.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar na equipe" }));
    expect(await screen.findByText("E-mail diferente")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Você entrou com bia@outlook.com, mas o convite é para bia@gmail.com.",
    );
    expect(screen.getByRole("button", { name: "Entrar com outra conta" })).toBeInTheDocument();
    expect(screen.getByText("Pedir novo convite ao estabelecimento")).toBeInTheDocument();
  });
});

describe("entrar com outra conta", () => {
  const replace = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("location", { replace });
  });
  const leave = async (res: unknown) => {
    signOut.mockResolvedValue(res);
    render(<EmailMismatch token="t" expected="bia@gmail.com" current="bia@outlook.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com outra conta" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/convite/t"));
  };

  it("saiu: desliga o bloqueio antes de recarregar", async () => {
    await leave({ error: null });
    expect(resetLock).toHaveBeenCalledTimes(1);
    expect(resetLock.mock.invocationCallOrder[0]).toBeLessThan(replace.mock.invocationCallOrder[0]!);
  });

  it("servidor recusou: o bloqueio continua ligado", async () => {
    await leave({ error: {} });
    expect(resetLock).not.toHaveBeenCalled();
  });
});
