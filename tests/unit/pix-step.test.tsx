// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PixStep } from "@/app/s/[slug]/PixStep";
import { ERROR_MESSAGES } from "@/lib/errors";

const h = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: h }));

const NOW = new Date("2030-05-13T12:00:00-03:00");
const pix = { code: "000201PIXCOPIAECOLA", amountCents: 4500, until: new Date("2030-05-13T14:00:00-03:00").toISOString() };
const show = (over: Partial<Parameters<typeof PixStep>[0]> = {}) =>
  render(<PixStep pix={pix} when="Ter, 14/05 às 09:00" service="Unha em gel" salon="Studio da Maria" contactPhone="+5511987654321" full={false} {...over} />);
const writeText = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  writeText.mockReset().mockResolvedValue(undefined);
  h.success.mockReset();
  h.error.mockReset();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PixStep", () => {
  it("mostra o que pagar, até quando o horário fica guardado e copia o código", async () => {
    show();
    expect(screen.getByRole("heading", { name: "Falta o sinal" })).toBeInTheDocument();
    expect(screen.getByText("Unha em gel · Studio da Maria")).toBeInTheDocument();
    expect(screen.getByText(/R\$\s45,00/)).toBeInTheDocument();
    expect(screen.getByText(/Horário guardado para você até/)).toHaveTextContent("Horário guardado para você até 14:00.");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copiar código Pix" })));
    expect(writeText).toHaveBeenCalledWith(pix.code);
    expect(h.success).toHaveBeenCalledWith("Código Pix copiado");
    expect(screen.getByRole("button", { name: "Código copiado" })).toBeInTheDocument();
  });

  it("copiar falhou: avisa e mostra o código para segurar e copiar", async () => {
    writeText.mockRejectedValue(new Error("negado"));
    show();
    expect(screen.queryByText(pix.code)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copiar código Pix" })));
    expect(h.error).toHaveBeenCalledWith("CLIPBOARD");
    expect(ERROR_MESSAGES.CLIPBOARD).toContain("Segure o texto");
    expect(screen.getByText(pix.code)).toBeInTheDocument();
  });

  it("com o telefone do salão, o comprovante abre o WhatsApp", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Enviar comprovante" }));
    expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
  });

  it("sem telefone do salão, pede para responder a mensagem", () => {
    show({ contactPhone: null });
    expect(screen.queryByRole("button", { name: "Enviar comprovante" })).toBeNull();
    expect(screen.getByText("Responda com o comprovante a mensagem que mandamos no WhatsApp.")).toBeInTheDocument();
  });

  it("pagando tudo, fala em pagamento", () => {
    show({ full: true });
    expect(screen.getByRole("heading", { name: "Falta o pagamento" })).toBeInTheDocument();
  });

  it("prazo vencido: avisa e some o código", () => {
    show();
    act(() => void vi.advanceTimersByTime(2 * 3_600_000 + 1000));
    expect(screen.getByText("O prazo acabou. Agende de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar código Pix" })).toBeNull();
  });
});
