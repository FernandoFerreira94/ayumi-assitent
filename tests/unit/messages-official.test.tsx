// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BirthdayOfferCard } from "@/features/clients/BirthdayOfferCard";

const saveAuto = vi.fn().mockResolvedValue({ ok: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/use-media", () => ({ useIsWide: () => false }));
vi.mock("@/features/clients/birthday-actions", () => ({
  saveBirthdayAutoSend: (...a: unknown[]) => saveAuto(...a),
  saveBirthdayOffer: vi.fn(),
  saveProfileLink: vi.fn(),
}));
vi.mock("@/features/clients/ContactFields", () => ({ fieldClass: "" }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  saveAuto.mockClear();
});

const show = (cost: { monthLabel: string; count: number } | null, autoSend = false) =>
  render(<BirthdayOfferCard pct={null} days={30} autoSend={autoSend} profileLink={false} cost={cost} />);
const toggle = () => fireEvent.click(screen.getByRole("switch", { name: "Parabéns automático" }));

describe("aniversário no WhatsApp oficial", () => {
  it("ligar mostra o custo e a conta do mês antes de salvar", () => {
    show({ monthLabel: "janeiro", count: 12 });
    toggle();
    screen.getByText(/R\$\s0,32 por cliente/);
    expect(document.body.textContent).toMatch(/Você tem 12 aniversariantes em janeiro, cerca de R\$\s3,84\./);
    expect(saveAuto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ligar aniversário" }));
    expect(saveAuto).toHaveBeenCalledTimes(1);
  });
  it("sem aniversariantes some a linha; deixar desligado não salva", () => {
    show({ monthLabel: "janeiro", count: 0 });
    toggle();
    expect(screen.queryByText(/Você tem/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deixar desligado" }));
    expect(saveAuto).not.toHaveBeenCalled();
  });
  it("desligar e QR code não perguntam", () => {
    show({ monthLabel: "janeiro", count: 1 }, true);
    toggle();
    expect(saveAuto).toHaveBeenCalledWith({ on: false });
    cleanup();
    show(null);
    toggle();
    expect(saveAuto).toHaveBeenLastCalledWith({ on: true });
  });
});
