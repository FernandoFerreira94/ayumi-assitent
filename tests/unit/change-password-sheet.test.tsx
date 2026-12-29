import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const changePassword = vi.fn();
const requestPasswordReset = vi.fn();
const notify = { success: vi.fn(), error: vi.fn() };
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    changePassword: (...a: unknown[]) => changePassword(...a),
    requestPasswordReset: (...a: unknown[]) => requestPasswordReset(...a),
  },
}));
const currentPushEndpoint = vi.fn(async (): Promise<string | null> => null);
vi.mock("@/features/push/device", () => ({ currentPushEndpoint: () => currentPushEndpoint() }));
vi.mock("@/components/feedback/toast", () => ({ notify }));
vi.mock("@/features/google/actions", () => ({ createPassword: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ savePerson: vi.fn(), exportMyData: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/AdaptiveSheet", () => ({
  SidePanelClose: () => null,
  sheetClass: (_s: string, m: string) => m,
  useSheetSide: () => "bottom",
}));

const { ChangePasswordSheet } = await import("@/features/auth/ChangePasswordSheet");
const { ProfileRows } = await import("@/features/salon/ProfileRows");

// fireEvent em vez de userEvent: o Drawer (vaul) usa pointer capture, que o jsdom não tem.
const fill = (current: string, password: string, confirm = password) => {
  fireEvent.change(screen.getByLabelText("Senha atual"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Repita a senha"), { target: { value: confirm } });
};
const save = () => screen.getByRole("button", { name: "Trocar senha" });
const onOpenChange = vi.fn();
const open = () => render(<ChangePasswordSheet open onOpenChange={onOpenChange} email="a@b.com" />);

beforeEach(() => vi.clearAllMocks());

describe("linha Senha em Meu perfil", () => {
  it("quem tem senha vê Trocar e abre a folha de troca", () => {
    render(<ProfileRows email="a@b.com" hasPassword ownerName="" owner={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha" }));
    expect(screen.getByLabelText("Senha atual")).toBeInTheDocument();
  });

  it("quem só entra por Google ou Apple vê Criar", () => {
    render(<ProfileRows email="a@b.com" hasPassword={false} ownerName="" owner={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Criar senha" }));
    expect(screen.queryByLabelText("Senha atual")).toBeNull();
    expect(screen.getByText(/para entrar com e-mail e senha/)).toBeInTheDocument();
  });
});

describe("ChangePasswordSheet", () => {
  it("só libera com senha forte, repetida igual e diferente da atual", () => {
    open();
    fill("Senha-antiga-1", "fraca");
    expect(save()).toBeDisabled();
    fill("Senha-antiga-1", "Senha-nova-2", "Senha-nova-3");
    expect(save()).toBeDisabled();
    fill("Senha-antiga-1", "Senha-antiga-1");
    expect(save()).toBeDisabled();
    expect(screen.getByText("A senha nova precisa ser diferente da atual.")).toBeInTheDocument();
    fill("Senha-antiga-1", "Senha-nova-2");
    expect(save()).toBeEnabled();
  });

  it("troca, fecha e avisa", async () => {
    changePassword.mockResolvedValue({ data: {}, error: null });
    open();
    fill("Senha-antiga-1", "Senha-nova-2");
    fireEvent.click(save());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "Senha-antiga-1",
      newPassword: "Senha-nova-2",
      revokeOtherSessions: true,
    });
    expect(notify.success).toHaveBeenCalledWith("Senha trocada", "Os outros aparelhos saíram da conta.");
    expect(screen.getByLabelText("Senha atual")).toHaveValue("");
  });

  it("diz ao servidor qual aparelho manter nos avisos", async () => {
    currentPushEndpoint.mockResolvedValueOnce("https://push.test/este");
    changePassword.mockResolvedValue({ data: {}, error: null });
    open();
    fill("Senha-antiga-1", "Senha-nova-2");
    fireEvent.click(save());
    await waitFor(() => expect(changePassword).toHaveBeenCalled());
    expect(changePassword.mock.calls[0]![0]).toMatchObject({
      fetchOptions: { headers: { "x-push-endpoint": "https://push.test/este" } },
    });
  });

  it("senha atual errada: erro no campo e folha aberta", async () => {
    changePassword.mockResolvedValue({ data: null, error: { code: "INVALID_PASSWORD", status: 400 } });
    open();
    fill("Errada-123", "Senha-nova-2");
    fireEvent.click(save());
    expect(await screen.findByText("A senha atual não confere.")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha atual")).toHaveAttribute("aria-invalid", "true");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it.each([
    ["muitas tentativas", () => changePassword.mockResolvedValue({ error: { status: 429 } }), "LINK_RATE_LIMITED"],
    ["sem rede", () => changePassword.mockRejectedValue(new Error("offline")), "NETWORK"],
    ["outro erro", () => changePassword.mockResolvedValue({ error: { status: 500 } }), "UNKNOWN"],
  ])("%s", async (_name, arrange, code) => {
    arrange();
    open();
    fill("Senha-antiga-1", "Senha-nova-2");
    fireEvent.click(save());
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith(code));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Esqueci minha senha manda o link para o e-mail da conta", async () => {
    requestPasswordReset.mockResolvedValue({ error: null });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Esqueci minha senha" }));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Enviamos um link para o seu e-mail"));
    expect(requestPasswordReset).toHaveBeenCalledWith({ email: "a@b.com", redirectTo: "/redefinir-senha" });
  });
});
