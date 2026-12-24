import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientMessagesSheet } from "@/features/messaging/ClientMessagesSheet";
import { loadAppointmentMessagesAction, sendAppointmentMessageAction } from "@/features/messaging/actions";
import type { AppointmentMessages } from "@/features/messaging/appointment-messages";
import type { Delivery } from "@/features/messaging/delivery-state";

vi.mock("@/features/messaging/actions", () => ({
  loadAppointmentMessagesAction: vi.fn(),
  sendAppointmentMessageAction: vi.fn(),
  loadConversation: vi.fn(),
  sendClientMessage: vi.fn(),
  sendClientPhoto: vi.fn(),
}));

Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const data = (delivery: Delivery): AppointmentMessages => ({
  client: "Teste",
  whatsapp: "open",
  optedOut: false,
  pixKey: true,
  request: null,
  booking: { sentLabel: null, delivery: null, retryLabel: null, preview: null },
  confirm: {
    confirmed: false,
    sentLabel: "hoje às 23:04",
    delivery,
    autoLabel: null,
    preview: "texto",
    deposit: null,
  },
  balance: null,
});

const load = vi.mocked(loadAppointmentMessagesAction);
const send = vi.mocked(sendAppointmentMessageAction);
const passa = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function reenviar() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<ClientMessagesSheet id="a1" clientName="Teste" when="sex., 25 de dez." nested={false} />);
  await user.click(screen.getByRole("button", { name: /Mensagens ao cliente/ }));
  const confirmar = () => screen.getAllByRole("button", { name: "Reenviar" }).at(-1)!;
  await screen.findByText(/Entregue · hoje/);
  await user.click(screen.getByRole("button", { name: "Reenviar" }));
  await user.click(confirmar());
}

describe("Reenviar na folha Mensagens ao cliente", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    load.mockReset();
    send.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("atualiza o status sozinho depois que o WhatsApp confirma a entrega", async () => {
    // O WhatsApp confirma ~1 s depois do envio: a consulta feita na hora ainda vê "Enviando"
    load
      .mockResolvedValueOnce({ ok: true, data: data("delivered") })
      .mockResolvedValueOnce({ ok: true, data: data("pending") })
      .mockResolvedValue({ ok: true, data: data("delivered") });
    send.mockResolvedValue({ ok: true, data: undefined });
    await reenviar();
    expect(await screen.findByText(/Enviando · hoje/)).toBeInTheDocument();
    await passa(2000);
    expect(screen.getByText(/Entregue · hoje/)).toBeInTheDocument();
  });

  it("para de consultar se a entrega não chega (celular do cliente sem internet)", async () => {
    load.mockResolvedValueOnce({ ok: true, data: data("delivered") }).mockResolvedValue({ ok: true, data: data("pending") });
    send.mockResolvedValue({ ok: true, data: undefined });
    await reenviar();
    await passa(120_000);
    const feitas = load.mock.calls.length;
    await passa(120_000);
    expect(load.mock.calls.length).toBe(feitas);
    expect(feitas).toBeLessThanOrEqual(8);
  });

  it("deixa na tela a confirmação de que reenviou, depois que o botão volta ao normal", async () => {
    load.mockResolvedValue({ ok: true, data: data("delivered") });
    send.mockResolvedValue({ ok: true, data: undefined });
    await reenviar();
    await passa(5000);
    expect(screen.getByTestId("msg-resultado-confirm")).toHaveTextContent("Mensagem enviada de novo para Teste");
  });

  it("deixa na tela o motivo quando não envia", async () => {
    load.mockResolvedValue({ ok: true, data: data("delivered") });
    send.mockResolvedValue({ ok: false, code: "WHATSAPP_OFFLINE" });
    await reenviar();
    await passa(5000);
    expect(screen.getByTestId("msg-resultado-confirm")).toHaveTextContent(/WhatsApp/);
  });
});
