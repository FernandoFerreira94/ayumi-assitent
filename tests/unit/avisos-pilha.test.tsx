import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setGlass } from "@/features/glass/useGlass";

const dismiss = vi.fn();
const curtir = vi.fn();
const erro = vi.fn();
vi.mock("@/features/support/actions", () => ({
  dismissPlatformNotice: (id: string) => dismiss(id),
  likePlatformNotice: (...a: unknown[]) => curtir(...a),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: (...a: unknown[]) => erro(...a) } }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas />, followGlass: vi.fn() }));

const { NoticeList } = await import("@/features/support/ui/AvisosPilha");
const notices = [
  { id: "a", title: "Bloqueie vários dias", body: "Agora dá.", tone: "info" as const },
  { id: "b", title: "Manutenção no domingo", body: "Das 2h às 3h.", tone: "important" as const },
];
afterEach(() => {
  setGlass(false);
  dismiss.mockReset();
  curtir.mockReset();
  erro.mockReset();
});

describe("avisos no topo do Painel", () => {
  it("sem a chave, mostra os cartões de hoje", () => {
    render(<NoticeList notices={notices} news={12} />);
    expect(screen.queryByRole("button", { name: "Ver todos" })).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.getByRole("link", { name: /chamado #12/ })).toBeInTheDocument();
  });

  it("com um aviso só, não vira pilha", () => {
    setGlass(true);
    render(<NoticeList notices={[notices[0]]} news={null} />);
    expect(screen.queryByText(/Avisos/)).toBeNull();
  });

  it("fechada mostra só o importante; Ver todos abre", () => {
    setGlass(true);
    render(<NoticeList notices={notices} news={12} />);
    expect(screen.getByRole("heading", { name: "Avisos (3)" })).toBeInTheDocument();
    expect(screen.getByText(/Importante: Manutenção no domingo/)).toBeInTheDocument();
    expect(screen.queryByText("Bloqueie vários dias")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: /chamado #12/ })).toHaveAttribute("href", "/ajustes/suporte?chamado=12");
  });

  it("curtir só com a chave e fora dos importantes; se falhar, o coração volta", async () => {
    const { unmount } = render(<NoticeList notices={[notices[0]]} news={null} />);
    expect(screen.queryByRole("button", { name: /Curtir/ })).toBeNull();
    unmount();
    setGlass(true);
    curtir.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, code: "INTERNAL" });
    render(<NoticeList notices={notices} news={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    const heart = await screen.findByRole("button", { name: /Curtir/ });
    expect(heart).toHaveAccessibleName("Curtir aviso: Bloqueie vários dias");
    fireEvent.click(heart);
    expect(curtir).toHaveBeenLastCalledWith("a", true);
    expect(heart).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(heart);
    expect(curtir).toHaveBeenLastCalledWith("a", false);
    await waitFor(() => expect(erro).toHaveBeenCalled());
    expect(heart).toHaveAttribute("aria-pressed", "true");
  });

  it("fechar tira o aviso; se falhar, ele volta", async () => {
    setGlass(true);
    dismiss.mockResolvedValue({ ok: false, code: "INTERNAL" });
    render(<NoticeList notices={notices} news={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso: Manutenção no domingo" }));
    expect(screen.queryByText(/Manutenção/)).toBeNull();
    await waitFor(() => expect(screen.getByText(/Manutenção/)).toBeInTheDocument());
    expect(erro).toHaveBeenCalled();
  });
});
