// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApproveSheet } from "@/features/public-booking/ApproveSheet";

const h = vi.hoisted(() => ({ glass: true, approve: vi.fn(), payout: { kind: "mercadopago" } as { kind: string } }));
vi.mock("@/features/glass/useGlass", () => ({ useGlass: () => h.glass }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null }));
vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => null }));
vi.mock("@/features/payments/ui/PayoutChip", () => ({ usePayout: () => h.payout, PayoutChip: () => <p>Recebe pelo Mercado Pago</p> }));
vi.mock("@/features/public-booking/actions", () => ({
  approveInfoAction: async () => ({ client: "Ana Souza", service: "Unha em gel", whenLabel: "sábado 14:00", dayLabel: "Sáb, 26/12 às 14:00", priceCents: 15000, suggestedDepositCents: 4500 }),
  approvePublicBookingAction: h.approve,
}));

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => cleanup());
const open = () => render(<ApproveSheet appointmentId="a1" open onOpenChange={() => {}} onApproved={() => {}} onRefuse={() => {}} />);

describe("Aprovar em vidro", () => {
  it("cobra o sinal com o valor sugerido", async () => {
    h.approve.mockResolvedValue({ ok: true, data: { messaged: true } });
    open();
    expect(await screen.findByRole("heading", { name: "Ana Souza quer marcar" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Não" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Sinal" }));
    expect(screen.getByLabelText("Valor do sinal em reais")).toHaveValue("R$ 45,00");
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e cobrar" }));
    await waitFor(() => expect(h.approve).toHaveBeenCalledWith("a1", { kind: "deposit", cents: 4500 }));
  });

  it("sem forma de receber, sinal e tudo ficam travados", async () => {
    h.payout = { kind: "none" };
    open();
    await screen.findByRole("heading", { name: "Ana Souza quer marcar" });
    expect(screen.getByRole("radio", { name: "Sinal" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Tudo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aprovar" })).toBeEnabled();
  });
});
