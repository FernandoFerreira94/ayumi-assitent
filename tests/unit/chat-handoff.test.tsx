// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatSheet } from "@/features/messaging/ChatSheet";

const load = vi.fn();
const send = vi.fn();
vi.mock("@/features/messaging/actions", () => ({
  loadConversation: (...a: unknown[]) => load(...a),
  sendClientMessage: (...a: unknown[]) => send(...a),
  sendClientPhoto: vi.fn(),
}));
vi.mock("@/features/agenda-ia/conversation-actions", () => ({ takeOverAction: vi.fn(), giveBackAction: vi.fn() }));
vi.mock("@/features/messaging/send", () => ({ MAX_MESSAGE: 1000 }));

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);

const conversation = (handoff: unknown) => ({ ok: true, data: { messages: [], handoff, attending: null } });

describe("ChatSheet: virada das 24h", () => {
  it("o envio recusado pela janela devolve o texto e troca para o app", async () => {
    load
      .mockResolvedValueOnce(conversation(null))
      .mockResolvedValue(conversation({ phoneDigits: "5511912345678", everWrote: true }));
    send.mockResolvedValue({ ok: false, code: "WINDOW_CLOSED" });
    render(<ChatSheet clientId="c1" clientName="Marina Souza" phone="(11) 91234-5678" open />);
    const field = await screen.findByRole("textbox", { name: "Mensagem para Marina Souza" });
    fireEvent.change(field, { target: { value: "Abriu um horário" } });
    fireEvent.submit(field.closest("form")!);
    const link = await screen.findByRole("link", { name: "Abrir no WhatsApp", hidden: true });
    expect(link.getAttribute("href")).toContain(encodeURIComponent("Abriu um horário"));
    await waitFor(() => expect(screen.queryByText(/Não enviada/)).toBeNull());
    expect(screen.queryByRole("button", { name: "Anexar foto", hidden: true })).toBeNull();
  });
});
