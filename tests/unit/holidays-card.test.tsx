import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { open, off } = vi.hoisted(() => ({
  open: vi.fn(async (): Promise<{ ok: boolean; code?: string }> => ({ ok: true })),
  off: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/features/holidays/actions", () => ({ saveHolidayOpen: open, saveHolidaysOff: off }));
vi.mock("@/features/blocks/actions", () => ({ createBlock: vi.fn(), deleteBlock: vi.fn() }));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn(), undoable: vi.fn() } }));

import { BlockCard } from "@/features/blocks/BlockCard";
import { deleteBlock } from "@/features/blocks/actions";
import { HolidaysCard } from "@/features/holidays/HolidaysCard";
import { EntryHours } from "@/features/onboarding/EntryHours";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rows = [1, 2, 3, 4, 5, 6].map((n) => ({
  date: `2027-0${n}-10`,
  name: `Feriado ${n}`,
  scope: n === 1 ? ("municipal" as const) : ("nacional" as const),
  open: false,
  clients: n === 2 ? 2 : 0,
}));
const card = (extra = {}) =>
  render(<HolidaysCard on place={{ city: "Santos", state: "SP" }} holidays={rows} canEdit {...extra} />);

describe("cartão de feriados", () => {
  it("mostra quatro e depois o ano todo", () => {
    card();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText(/da cidade/)).toBeTruthy();
    expect(screen.getByText(/2 clientes marcados/)).toBeTruthy();
    fireEvent.click(screen.getByText("Ver o ano todo"));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });
  it("troca um dia e volta atrás se der erro", async () => {
    card();
    fireEvent.click(screen.getByRole("button", { name: "Feriado 1: Folga" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("2027-01-10", true));
    await screen.findByRole("button", { name: "Feriado 1: Aberto" });
    open.mockResolvedValueOnce({ ok: false, code: "UNKNOWN" });
    fireEvent.click(screen.getByRole("button", { name: "Feriado 2: Folga" }));
    await screen.findByRole("button", { name: "Feriado 2: Folga" });
  });
  it("sem cidade pede o endereço; sem permissão só lê; desligado some a lista", () => {
    card({ place: { city: null, state: null }, canEdit: false });
    expect(screen.getByRole("link").getAttribute("href")).toBe("/ajustes/estabelecimento#endereco");
    expect((screen.getByRole("button", { name: "Feriado 1: Folga" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    card({ on: false });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});

describe("primeiro acesso e agenda", () => {
  it("a caixa vem marcada e é salva junto", async () => {
    const saved = vi.fn();
    render(<EntryHours initial={[null, { opens: "09:00", closes: "18:00" }, null, null, null, null, null]} holidaysOff onSaved={saved} />);
    const box = screen.getByRole("checkbox", { name: /Folga nos feriados/ }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    fireEvent.click(screen.getByText("Salvar horários"));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(off).toHaveBeenCalledWith(false);
  });
  it("o bloqueio de feriado abre para atendimento, sem remover", async () => {
    render(
      <BlockCard id="1" date="2027-03-19" start="00:00" end="00:00" reason="São José"
        range={{ from: "2027-03-19", to: "2027-03-19", days: 1 }} holiday={{ date: "2027-03-19", canOpen: true }} />,
    );
    fireEvent.click(screen.getByText("Abrir para atendimento"));
    await waitFor(() => expect(open).toHaveBeenCalledWith("2027-03-19", true));
    expect(deleteBlock).not.toHaveBeenCalled();
  });
});
