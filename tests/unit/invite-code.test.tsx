import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_MESSAGES } from "@/lib/errors";

const requestInviteCode = vi.fn(async () => ({ ok: true, data: { sentTo: [] } }));
const confirmInvite = vi.fn(async (..._args: string[]): Promise<{ ok: boolean; code?: string }> => ({ ok: true }));
vi.mock("@/features/team/actions", () => ({ requestInviteCode, confirmInvite, declineInvite: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

const { InviteCode } = await import("@/app/convite/[token]/InviteCode");

const contacts = ["(11) •••••-1234", "b•••@gmail.com"];

describe("tela do código do convite", () => {
  beforeEach(() => vi.clearAllMocks());

  it("não envia nada ao montar e explica para onde vai o código", () => {
    render(<InviteCode token="t" contacts={contacts} />);
    expect(requestInviteCode).not.toHaveBeenCalled();
    expect(screen.getByText(/código de 6 dígitos para \(11\) •••••-1234 e b•••@gmail.com/)).toBeInTheDocument();
  });

  it("depois de Enviar código mostra o campo e deixa 'Mandar outro código' desabilitado", async () => {
    render(<InviteCode token="t" contacts={contacts} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByLabelText("Código de 6 dígitos")).toHaveAttribute("autocomplete", "one-time-code");
    expect(requestInviteCode).toHaveBeenCalledWith("t");
    expect(screen.getByRole("button", { name: /Mandar outro código em 0:5\d/ })).toBeDisabled();
  });

  it("código com 5 dígitos não chama confirmInvite", async () => {
    render(<InviteCode token="t" contacts={contacts} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    fireEvent.change(await screen.findByLabelText("Código de 6 dígitos"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na equipe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_MESSAGES.INVITE_CODE_REQUIRED);
    expect(confirmInvite).not.toHaveBeenCalled();
  });

  it("INVITE_CODE_WRONG mostra a mensagem e mantém o campo", async () => {
    confirmInvite.mockResolvedValueOnce({ ok: false, code: "INVITE_CODE_WRONG" });
    render(<InviteCode token="t" contacts={contacts} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    fireEvent.change(await screen.findByLabelText("Código de 6 dígitos"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na equipe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_MESSAGES.INVITE_CODE_WRONG);
    expect(confirmInvite).toHaveBeenCalledWith("t", "123456");
    expect(screen.getByLabelText("Código de 6 dígitos")).toBeInTheDocument();
  });

  it("INVITE_LOCKED troca a tela pelo aviso de travado", async () => {
    confirmInvite.mockResolvedValueOnce({ ok: false, code: "INVITE_LOCKED" });
    render(<InviteCode token="t" contacts={contacts} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    fireEvent.change(await screen.findByLabelText("Código de 6 dígitos"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na equipe" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ERROR_MESSAGES.INVITE_LOCKED));
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Código de 6 dígitos")).toBeNull();
  });

  it("em vidro: o 6º número já confere, e o código errado limpa o campo", async () => {
    confirmInvite.mockResolvedValueOnce({ ok: false, code: "INVITE_CODE_WRONG" });
    render(<InviteCode token="t" contacts={contacts} glass />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    // Espera as casas de vidro: o campo de hoje fica no lugar até elas carregarem
    await waitFor(() => expect(document.querySelector(".link-codigo input")).not.toBeNull());
    const campo = screen.getByLabelText("Código de 6 dígitos");
    fireEvent.change(campo, { target: { value: "12345" } });
    expect(confirmInvite).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "123456" } });
    await waitFor(() => expect(confirmInvite).toHaveBeenCalledWith("t", "123456"));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_MESSAGES.INVITE_CODE_WRONG);
    expect(campo).toHaveValue("");
  });
});
