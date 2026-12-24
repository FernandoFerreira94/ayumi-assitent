import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DayBlockBanner } from "@/features/blocks/DayBlockBanner";

const block = (extra: { reason?: string | null; from?: string; to?: string; days?: number } = {}) => ({
  kind: "block" as const,
  id: "b",
  start: 0,
  end: 1440,
  reason: extra.reason === undefined ? "Viagem" : extra.reason,
  range: { from: extra.from ?? "2027-01-05", to: extra.to ?? "2027-01-14", days: extra.days ?? 10 },
});

describe("faixa de dia bloqueado", () => {
  it("mostra o motivo, o período e abre no toque", () => {
    const onOpen = vi.fn();
    render(<DayBlockBanner block={block()} onOpen={onOpen} />);
    expect(screen.getByText("Viagem · dia todo")).toBeInTheDocument();
    expect(screen.getByText("De 05/01 a 14/01 (10 dias)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("um dia só não repete o período; sem motivo diz Bloqueado", () => {
    render(<DayBlockBanner block={block({ reason: null, to: "2027-01-05", days: 1 })} onOpen={() => {}} />);
    expect(screen.getByText("Bloqueado · dia todo")).toBeInTheDocument();
    expect(screen.queryByText(/De 05\/01/)).not.toBeInTheDocument();
  });

  it("bloqueio de uma pessoa leva o nome dela", () => {
    render(<DayBlockBanner block={block()} who="Bia" onOpen={() => {}} />);
    expect(screen.getByRole("button")).toHaveTextContent("Bia");
  });
});
