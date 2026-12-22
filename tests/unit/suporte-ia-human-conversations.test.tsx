import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HumanConversations } from "@/features/suporte-ia/ui/HumanConversations";

const release = vi.fn();
vi.mock("@/features/suporte-ia/admin-actions", () => ({
  releaseHumanConversation: (...a: unknown[]) => release(...a),
}));
const success = vi.fn();
const error = vi.fn();
vi.mock("@/components/feedback/toast", () => ({ notify: { success: (...a: unknown[]) => success(...a), error: (...a: unknown[]) => error(...a) } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const items = [{ phone: "+5511988887777", humanUntil: "2026-12-22T23:30:00.000Z" }];

describe("conversas com você", () => {
  beforeEach(() => {
    release.mockReset().mockResolvedValue({ ok: true });
    success.mockReset();
    error.mockReset();
  });

  it("lista vazia não renderiza nada", () => {
    const { container } = render(<HumanConversations items={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("mostra o horário em São Paulo e o aviso de que a Bubbly não responde", () => {
    render(<HumanConversations items={items} />);
    expect(screen.getByText("A Bubbly não responde estas conversas até o horário indicado.")).toBeTruthy();
    expect(screen.getByText(/Bubbly calada até .*20:30/)).toBeTruthy();
  });

  it("o link abre o WhatsApp só com dígitos", () => {
    render(<HumanConversations items={items} />);
    const a = screen.getByRole("link", { name: /Abrir no WhatsApp/ }) as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://wa.me/5511988887777");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noreferrer");
  });

  it("Devolver para a Bubbly chama a ação com o telefone", async () => {
    render(<HumanConversations items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Devolver para a Bubbly" }));
    await waitFor(() => expect(release).toHaveBeenCalledWith("+5511988887777"));
    await waitFor(() => expect(success).toHaveBeenCalledWith("A Bubbly voltou a responder esta conversa"));
  });

  it("conversa devolvida volta para a lista se o dono assumir de novo", async () => {
    const { rerender } = render(<HumanConversations items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Devolver para a Bubbly" }));
    await waitFor(() => expect(screen.queryByText("Conversas com você")).toBeNull());
    rerender(<HumanConversations items={[{ ...items[0], humanUntil: "2026-12-23T01:00:00.000Z" }]} />);
    expect(screen.getByText("Conversas com você")).toBeTruthy();
  });

  it("erro da ação mostra o erro com a opção de repetir", async () => {
    release.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<HumanConversations items={items} />);
    fireEvent.click(screen.getByRole("button", { name: "Devolver para a Bubbly" }));
    await waitFor(() => expect(error).toHaveBeenCalledWith("UNKNOWN", expect.any(Function)));
  });
});
