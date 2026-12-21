import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SupportWhatsAppCard } from "@/features/suporte-ia/ui/SupportWhatsAppCard";

vi.mock("@/features/suporte-ia/admin-actions", () => ({
  disconnectSupportWhatsapp: vi.fn(),
  pairSupportWhatsapp: vi.fn(),
  setSupportAgent: vi.fn(),
  supportWhatsappStatus: vi.fn(),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

describe("cartão WhatsApp do suporte", () => {
  it("sem Evolution: explica o que falta e não oferece botão nem chave", () => {
    render(<SupportWhatsAppCard initial={{ missing: "evolution" }} />);
    expect(screen.getByText("Falta configurar a Evolution no servidor")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("sem BOLHA_INSTANCE: também sem botões", () => {
    render(<SupportWhatsAppCard initial={{ missing: "instance" }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("desconectado: oferece Conectar e a chave fica desligada e travada", () => {
    render(<SupportWhatsAppCard initial={{ state: "close", agentEnabled: false, phone: "+5512992184940" }} />);
    expect(screen.getByText("Desconectado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect((screen.getByRole("switch", { name: "IA de suporte" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Conecte o número para ligar.")).toBeTruthy();
  });

  it("conectado: chave liberada e botão Desconectar", () => {
    render(<SupportWhatsAppCard initial={{ state: "open", agentEnabled: true, phone: "+5512992184940" }} />);
    expect(screen.getByText("Conectado")).toBeTruthy();
    expect((screen.getByRole("switch", { name: "IA de suporte" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeTruthy();
  });
});
