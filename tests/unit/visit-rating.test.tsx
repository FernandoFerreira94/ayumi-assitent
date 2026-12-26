import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const gravar = vi.fn();
const erro = vi.fn();
vi.mock("@/app/s/[slug]/actions", () => ({ rateVisitAction: (...a: unknown[]) => gravar(...a) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: (...a: unknown[]) => erro(...a) } }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => <canvas /> }));

const { VisitRating } = await import("@/app/s/[slug]/VisitRating");
const visit = { date: "2030-05-10", service: "Limpeza" };
afterEach(() => {
  gravar.mockReset();
  erro.mockReset();
});

describe("nota do atendimento no link", () => {
  it("um toque grava e agradece", async () => {
    gravar.mockResolvedValue({ ok: true });
    render(<VisitRating slug="studio-ana" visit={visit} />);
    expect(screen.getByText("Toque em uma estrela")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("radio", { name: "4 de 5" }));
    expect(gravar).toHaveBeenCalledWith("studio-ana", "2030-05-10", 4);
    expect(screen.getByRole("status")).toHaveTextContent("Obrigado pela nota!");
    expect(screen.getByRole("radio", { name: "4 de 5" })).toBeChecked();
  });

  it("se não gravar, volta à nota que valia e avisa", async () => {
    gravar.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, code: "INTERNAL" });
    render(<VisitRating slug="studio-ana" visit={visit} />);
    fireEvent.click(await screen.findByRole("radio", { name: "3 de 5" }));
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("radio", { name: "5 de 5" }));
    await waitFor(() => expect(erro).toHaveBeenCalled());
    expect(screen.getByRole("radio", { name: "3 de 5" })).toBeChecked();
  });
});
