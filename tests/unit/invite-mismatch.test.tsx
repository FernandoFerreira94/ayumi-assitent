import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const confirmInvite = vi.fn(async () => ({ ok: false, code: "INVITE_EMAIL" }));
vi.mock("@/features/team/actions", () => ({ confirmInvite, declineInvite: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

const { InviteConfirm } = await import("@/app/convite/[token]/InviteConfirm");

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
