import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const del = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => null, followGlass: vi.fn() }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null, GlassSwap: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/liquid-glass/glass-menu", () => ({
  GlassMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  GlassMenuTrigger: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  GlassMenuContent: ({ children }: { children: React.ReactNode }) => <div role="menu">{children}</div>,
  GlassMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
    <button type="button" role="menuitem" onClick={onClick}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/clients/actions", () => ({
  deleteClient: (...a: unknown[]) => del(...a),
  updateClient: vi.fn(),
  loadClientCard: vi.fn().mockResolvedValue({ ok: false, code: "NETWORK" }),
  loadClientHistory: vi.fn().mockResolvedValue({ ok: false, code: "NETWORK" }),
}));
vi.mock("@/features/clients/birthday-actions", () => ({ grantBirthdayGift: vi.fn() }));
vi.mock("@/features/waitlist/actions", () => ({ addToWaitlistAction: vi.fn(), removeFromWaitlistAction: vi.fn() }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/returns/ReturnPrompt", () => ({ openReturnPrompt: vi.fn() }));
vi.mock("@/features/fichas/ui/FichaBlock", () => ({ FichaBlock: () => null }));
vi.mock("@/features/fixed-slots/ClientFixedCard", () => ({ ClientFixedCard: () => null }));
vi.mock("@/features/wallet/ClientWallet", () => ({ ClientPackages: () => null, ClientWallet: () => null }));
vi.mock("@/features/messaging/ChatSheet", () => ({ ChatGlyph: () => null, ChatSheet: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button> }));

import { ClientCardContent, DeleteSheet, type Client } from "@/features/clients/ClientRow";
import { setGlass } from "@/features/glass/useGlass";

const client = { id: "c1", name: "Maria Souza", phone: "(12) 90000-0000", email: null } as Client;
const edit = vi.fn();
const remove = vi.fn();
const ficha = () =>
  render(<ClientCardContent client={client} card={{ data: null, failed: true, retry: vi.fn() }} nested={false} onLeave={vi.fn()} onEdit={edit} onDelete={remove} />);

let fill: { onfinish: (() => void) | null; cancel: () => void; updatePlaybackRate: () => void };
beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.animate = vi.fn(() => (fill = { onfinish: null, cancel: vi.fn(), updatePlaybackRate: vi.fn() })) as unknown as typeof Element.prototype.animate;
  act(() => setGlass(true));
});
afterEach(() => act(() => setGlass(false)));

describe("ficha do cliente em vidro", () => {
  it("Histórico, Editar e Excluir ficam no Mais", async () => {
    ficha();
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Histórico", "Editar", "Excluir"]);
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    expect(edit).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("menuitem", { name: "Histórico" }));
    expect(await screen.findByRole("dialog", { name: "Histórico de Maria" })).toBeTruthy();
  });

  it("sem a chave, os botões de hoje", () => {
    act(() => setGlass(false));
    ficha();
    for (const name of ["Histórico", "Editar", "Excluir"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.queryByText("Mais")).toBeNull();
  });
});

describe("segurar para excluir", () => {
  const abrir = async () => {
    render(<DeleteSheet client={client} open onOpenChange={vi.fn()} />);
    return screen.findByRole("button", { name: "Segure para excluir" });
  };

  it("um toque só avisa; o segundo exclui", async () => {
    del.mockResolvedValue({ ok: true });
    const b = await abrir();
    fireEvent.pointerDown(b, { button: 0 });
    fireEvent.pointerUp(b);
    expect(del).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Toque de novo para excluir" })).toBeTruthy();
    fireEvent.pointerDown(b, { button: 0 });
    fireEvent.pointerUp(b);
    await waitFor(() => expect(del).toHaveBeenCalledWith("c1"));
  });

  it("segurar até encher exclui, e o erro deixa tentar de novo", async () => {
    del.mockResolvedValue({ ok: false, code: "NETWORK" });
    const b = await abrir();
    fireEvent.pointerDown(b, { button: 0 });
    act(() => fill.onfinish?.());
    await waitFor(() => expect(del).toHaveBeenCalledOnce());
    expect(await screen.findByRole("button", { name: "Segure para excluir" })).toHaveProperty("disabled", false);
  });
});
