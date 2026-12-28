import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ take: vi.fn(), give: vi.fn(), ask: vi.fn() }));
vi.mock("@/features/agenda-ia/conversation-actions", () => ({ takeOverAction: h.take, giveBackAction: h.give }));
vi.mock("@/features/agenda-ia/test-actions", () => ({ testAgentAction: h.ask }));

import { AgentBar } from "@/features/agenda-ia/ui/AgentBar";
import { TestSheet } from "@/features/agenda-ia/ui/TestSheet";

// O jsdom não tem captura de ponteiro, que a gaveta usa no toque
Element.prototype.setPointerCapture ??= () => {};

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset().mockResolvedValue({ ok: true });
});

describe("barra da conversa", () => {
  it("assume e devolve, e recarrega a conversa", async () => {
    const changed = vi.fn(async () => {});
    const { rerender } = render(<AgentBar clientId="c1" attending="ai" onChanged={changed} />);
    expect(screen.getByRole("status")).toHaveTextContent("IA atendendo");
    await userEvent.click(screen.getByRole("button", { name: "Assumir conversa" }));
    expect(h.take).toHaveBeenCalledWith("c1");
    rerender(<AgentBar clientId="c1" attending="human" onChanged={changed} />);
    expect(screen.getByRole("status")).toHaveTextContent("Você está atendendo");
    await userEvent.click(screen.getByRole("button", { name: "Devolver para a IA" }));
    expect(h.give).toHaveBeenCalledWith("c1");
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

describe("folha de teste", () => {
  const field = () => screen.getByRole("textbox", { name: "Mensagem de teste" });

  it("scrollIntoView que devolve Promise não derruba a folha", async () => {
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as never;
    h.ask.mockResolvedValue({ ok: true, data: { text: "Oi!", pending: null } });
    render(<TestSheet open onClose={() => {}} />);
    await userEvent.type(field(), "oi{Enter}");
    expect(await screen.findByText("Oi!")).toBeInTheDocument();
    Element.prototype.scrollIntoView = before;
  });

  it("mostra a faixa, conversa e devolve a proposta na mensagem seguinte", async () => {
    const pending = { kind: "book" };
    h.ask.mockResolvedValueOnce({ ok: true, data: { text: "Posso confirmar?", pending } }).mockResolvedValueOnce({ ok: true, data: { text: "Seria marcado.", pending: null } });
    render(<TestSheet open onClose={() => {}} />);
    expect(screen.getByText("Teste: nada é gravado nem enviado")).toBeInTheDocument();
    await userEvent.type(field(), "quinta às 10{Enter}");
    await screen.findByText("Posso confirmar?");
    await userEvent.type(field(), "sim{Enter}");
    await screen.findByText("Seria marcado.");
    expect(h.ask).toHaveBeenLastCalledWith({
      history: [
        { role: "in", text: "quinta às 10" },
        { role: "out", text: "Posso confirmar?" },
      ],
      text: "sim",
      pending,
    });
  });

  it("falha devolve o texto ao campo e explica", async () => {
    h.ask.mockResolvedValue({ ok: false, code: "RATE_LIMITED" });
    render(<TestSheet open onClose={() => {}} />);
    await userEvent.type(field(), "oi{Enter}");
    await screen.findByRole("alert");
    await waitFor(() => expect(field()).toHaveValue("oi"));
  });
});
