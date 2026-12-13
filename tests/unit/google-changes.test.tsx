import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const check = vi.fn();
const resolve = vi.fn();
const success = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/features/contacts/actions", () => ({
  checkGoogleContacts: () => check(),
  resolveGoogleChanges: (x: unknown) => resolve(x),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { success, warning: vi.fn() } }));

const { GoogleChanges, CHECK_KEY } = await import("@/features/contacts/GoogleChanges");

const w = (id: string, from: string, to: string) => ({
  clientId: id,
  client: from,
  googleId: `people/${id}`,
  name: { from, to },
  phone: null,
});

describe("GoogleChanges", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("mostra a contagem; Manter tira só aquele aviso sem recarregar a lista", async () => {
    check.mockResolvedValue({ ok: true, data: { warnings: [w("a", "Maria S.", "Maria Silva"), w("b", "Jô", "Joana")], autoUpdated: 0 } });
    resolve.mockResolvedValue({ ok: true, data: { done: 1 } });
    render(<GoogleChanges />);
    expect(await screen.findByText("2 contatos mudaram no Google")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Ver" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Manter" })[0]);
    expect(resolve).toHaveBeenCalledWith([{ clientId: "a", accept: false, name: "Maria Silva" }]);
    expect(await screen.findByText("1 contato mudou no Google")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("atualização automática avisa e recarrega; sem avisos não mostra a faixa", async () => {
    check.mockResolvedValue({ ok: true, data: { warnings: [], autoUpdated: 2 } });
    const { container } = render(<GoogleChanges />);
    await waitFor(() => expect(success).toHaveBeenCalledWith("2 contatos atualizados do Google"));
    expect(refresh).toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
  });

  it("não checa de novo antes de 10 minutos na mesma aba", async () => {
    sessionStorage.setItem(CHECK_KEY, String(Date.now() - 60_000));
    render(<GoogleChanges />);
    await new Promise((r) => setTimeout(r, 0));
    expect(check).not.toHaveBeenCalled();
  });
});
