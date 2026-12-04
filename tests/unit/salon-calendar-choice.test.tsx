import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, data: undefined })));
vi.mock("@/features/salon/actions", () => ({ saveFeatures: save }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const { SalonCalendarChoice } = await import("@/features/salon/SalonCalendarChoice");

/** Calendários da dona com equipe (prancha tela 8): Todo o estabelecimento (padrão) ou Só os meus. */
describe("SalonCalendarChoice", () => {
  it("padrão Todo o estabelecimento; Só os meus grava ownerCalendarAll falso", async () => {
    render(<SalonCalendarChoice all />);
    expect(screen.getByRole("radio", { name: /Todo o estabelecimento/ })).toBeChecked();
    expect(screen.getByText(/Bia · Mariana – Gel/)).toBeInTheDocument();
    expect(screen.getByText("Vale para os próximos atendimentos e os que forem alterados.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Só os meus/ }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ownerCalendarAll: false }));
    expect(screen.getByRole("radio", { name: /Só os meus/ })).toBeChecked();
  });
});
