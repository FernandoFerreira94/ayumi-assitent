import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ signOut: vi.fn(), unlink: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: mocks.signOut } }));
vi.mock("@/features/native/siri", () => ({
  siriPlugin: () => ({ unlink: mocks.unlink }),
}));
vi.mock("@/features/siri/actions", () => ({ unlinkSiri: vi.fn() }));
vi.mock("@/features/widget/actions", () => ({ unlinkWidget: vi.fn() }));
vi.mock("@/features/push/enable", () => ({ disablePushOnSignOut: vi.fn() }));
vi.mock("@/features/team/actions", () => ({
  confirmInvite: vi.fn(async () => ({ ok: false, code: "INVITE_EMAIL" })),
  declineInvite: vi.fn(),
}));
vi.mock("@/features/salon/actions", () => ({ deleteAccount: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, refresh: vi.fn() }) }));
vi.mock("@/components/ui/TypeToConfirmSheet", () => ({
  TypeToConfirmSheet: ({ onConfirm }: { onConfirm: (t: string) => void }) => (
    <button onClick={() => onConfirm("EXCLUIR")}>confirmar exclusão</button>
  ),
}));

import { InviteConfirm } from "@/app/convite/[token]/InviteConfirm";
import { signOutAndReload } from "@/components/nav/SignOutButton";
import { setLeaving, syncWidget } from "@/features/native/widget-core";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";

/** Uma sincronia agora emitiria chave? Falso enquanto a conta está saindo. */
async function wouldLink() {
  const issue = vi.fn(async () => ({ ok: true as const, data: { token: "t" } }));
  await syncWidget({ status: async () => ({ owner: null }), link: vi.fn(), unlink: vi.fn() }, "o", "b", issue);
  return issue.mock.calls.length === 1;
}

async function otherAccount() {
  render(<InviteConfirm token="t" expected="bia@gmail.com" current="bia@outlook.com" />);
  fireEvent.click(screen.getByRole("button", { name: "Entrar na equipe" }));
  fireEvent.click(await screen.findByRole("button", { name: "Entrar com outra conta" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  setLeaving(false);
  mocks.unlink.mockResolvedValue({});
  mocks.signOut.mockResolvedValue({});
});

describe("saída da conta e a ligação do aparelho", () => {
  it("saiu: não volta a ligar até a página recarregar", async () => {
    await signOutAndReload();
    expect(await wouldLink()).toBe(false);
  });

  it.each([
    ["devolve erro", () => mocks.signOut.mockResolvedValue({ error: {} })],
    ["falha na rede", () => mocks.signOut.mockRejectedValue(new Error("rede"))],
  ])("a saída %s: volta a poder ligar", async (_, fail) => {
    fail();
    expect(await signOutAndReload()).toBe(false);
    expect(await wouldLink()).toBe(true);
  });

  it("conta excluída (sem recarregar): o próximo login liga de novo", async () => {
    render(<DeleteAccountSheet />);
    fireEvent.click(screen.getByRole("button", { name: "confirmar exclusão" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"));
    expect(mocks.unlink).toHaveBeenCalled();
    expect(await wouldLink()).toBe(true);
  });

  it("entrar com outra conta no convite desliga o aparelho antes de sair", async () => {
    await otherAccount();
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
    expect(mocks.unlink.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]!);
    expect(await wouldLink()).toBe(false);
  });

  it("entrar com outra conta sem rede: libera o botão e volta a poder ligar", async () => {
    mocks.signOut.mockRejectedValue(new Error("rede"));
    await otherAccount();
    await waitFor(() => expect(screen.getByRole("button", { name: "Entrar com outra conta" })).toBeEnabled());
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
    expect(await wouldLink()).toBe(true);
  });
});
