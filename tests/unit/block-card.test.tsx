import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/blocks/actions", () => ({
  createBlock: vi.fn(async () => ({ ok: true, data: { id: "novo" } })),
  deleteBlock: vi.fn(async () => ({ ok: true, data: undefined })),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { undoable: vi.fn(), success: vi.fn(), error: vi.fn() } }));

const { BlockCard } = await import("@/features/blocks/BlockCard");
const { createBlock } = await import("@/features/blocks/actions");
const { notify } = await import("@/components/feedback/toast");

const range = { from: "2027-01-05", to: "2027-01-14", days: 10 };
const card = (extra: Partial<Parameters<typeof BlockCard>[0]> = {}) =>
  render(<BlockCard id="b" date="2027-01-08" start="00:00" end="24:00" reason="Viagem" range={range} {...extra} />);

/** Remove e toca no Desfazer do toast; devolve o que foi mandado para o `createBlock`. */
async function removeAndUndo() {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Remover/ })));
  const undo = vi.mocked(notify.undoable).mock.calls[0]![1];
  await act(async () => undo());
  return Object.fromEntries(vi.mocked(createBlock).mock.calls[0]![1]);
}

describe("cartão do bloqueio de dias", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mostra o período, quem ainda está marcado e remove tudo de uma vez", () => {
    card({ clashes: 3 });
    expect(screen.getByText("De ter, 05/01 a qui, 14/01 · 10 dias")).toBeInTheDocument();
    expect(screen.getByText("3 clientes ainda marcados nesses dias.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover os 10 dias" })).toBeInTheDocument();
  });

  it("um dia: Remover o dia, sem linha de clientes quando não há", () => {
    card({ range: { from: "2027-01-05", to: "2027-01-05", days: 1 }, clashes: 0 });
    expect(screen.getByRole("button", { name: "Remover o dia" })).toBeInTheDocument();
    expect(screen.queryByText(/ainda marcad/)).not.toBeInTheDocument();
  });

  it("um cliente no singular", () => {
    card({ clashes: 1 });
    expect(screen.getByText("1 cliente ainda marcado nesses dias.")).toBeInTheDocument();
  });

  it("Desfazer devolve o período inteiro à mesma pessoa, mesmo com clientes marcados", async () => {
    card({ professionalId: "p2", clashes: 3 });
    expect(await removeAndUndo()).toEqual({
      mode: "days",
      date: "2027-01-05",
      endDate: "2027-01-14",
      force: "1",
      reason: "Viagem",
      professionalId: "p2",
    });
  });

  it("Desfazer de um bloqueio de horário também devolve à mesma pessoa", async () => {
    card({ range: null, start: "12:00", end: "13:00", professionalId: "p2" });
    expect(await removeAndUndo()).toEqual({
      date: "2027-01-08",
      start: "12:00",
      end: "13:00",
      reason: "Viagem",
      professionalId: "p2",
    });
  });
});
