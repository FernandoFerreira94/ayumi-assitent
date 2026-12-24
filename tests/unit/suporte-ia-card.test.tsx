import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupportWhatsAppCard } from "@/features/suporte-ia/ui/SupportWhatsAppCard";

const setAgent = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/features/chamados/admin-actions", () => ({ setTicketAgentAction: setAgent }));
vi.mock("@/features/suporte-ia/admin-actions", () => ({
  disconnectSupportWhatsapp: vi.fn(),
  pairSupportWhatsapp: vi.fn(),
  setSupportAgent: vi.fn(),
  supportWhatsappStatus: vi.fn(),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

describe("cartão WhatsApp do suporte", () => {
  it("sem Evolution: explica o que falta e não oferece botão nem chave", () => {
    render(<SupportWhatsAppCard initial={{ missing: "evolution", ticketAgentOn: false }} />);
    expect(screen.getByText("Falta configurar a Evolution no servidor")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("switch", { name: "IA de suporte" })).toBeNull();
  });

  it("desconectado: oferece Conectar e a chave fica desligada e travada", () => {
    render(<SupportWhatsAppCard initial={{ state: "close", agentEnabled: false, phone: "+5512992184940", ticketAgentOn: false }} />);
    expect(screen.getByText("Desconectado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect((screen.getByRole("switch", { name: "IA de suporte" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Conecte o número para ligar.")).toBeTruthy();
  });

  it("conectado: chave liberada e botão Desconectar", () => {
    render(<SupportWhatsAppCard initial={{ state: "open", agentEnabled: true, phone: "+5512992184940", ticketAgentOn: false }} />);
    expect(screen.getByText("Conectado")).toBeTruthy();
    expect((screen.getByRole("switch", { name: "IA de suporte" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeTruthy();
  });
});

describe("interruptor do agente dos chamados", () => {
  beforeEach(() => vi.clearAllMocks());
  const agent = () => screen.getByRole("switch", { name: "Agente dos chamados" }) as HTMLButtonElement;
  const off = { state: "close", agentEnabled: false, phone: "+5512992184940", ticketAgentOn: false } as const;

  it("aparece com a explicação e funciona com a IA de suporte desligada", async () => {
    setAgent.mockResolvedValue({ ok: true });
    render(<SupportWhatsAppCard initial={off} />);
    expect(screen.getByText("Investiga os chamados novos e sugere a resposta. Nada sai sem o seu toque.")).toBeTruthy();
    expect(agent().disabled).toBe(false);
    expect(setAgent).not.toHaveBeenCalled();
    await userEvent.click(agent());
    expect(setAgent).toHaveBeenCalledWith(true);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Agente dos chamados ligado"));
    expect(agent().getAttribute("aria-checked")).toBe("true");
  });

  it("se não salvar, volta ao que estava e avisa", async () => {
    setAgent.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<SupportWhatsAppCard initial={{ ...off, ticketAgentOn: true }} />);
    await userEvent.click(agent());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("UNKNOWN"));
    expect(agent().getAttribute("aria-checked")).toBe("true");
  });

  it("sem rede também volta", async () => {
    setAgent.mockRejectedValue(new Error("offline"));
    render(<SupportWhatsAppCard initial={off} />);
    await userEvent.click(agent());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NETWORK"));
    expect(agent().getAttribute("aria-checked")).toBe("false");
  });

  it("existe mesmo sem a Evolution", () => {
    render(<SupportWhatsAppCard initial={{ missing: "evolution", ticketAgentOn: true }} />);
    expect(agent().getAttribute("aria-checked")).toBe("true");
  });
});
