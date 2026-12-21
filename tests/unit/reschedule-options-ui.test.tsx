import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const resched = vi.fn();
const error = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: (c: string) => error(c), success: vi.fn() } }));
vi.mock("@/features/appointments/actions", () => ({
  loadRescheduleOptions: (...a: unknown[]) => load(...a),
  rescheduleAppointment: (...a: unknown[]) => resched(...a),
}));
vi.mock("@/features/appointments/sync-warning", () => ({ warnSync: vi.fn() }));
vi.mock("@/features/appointments/reschedule-notice", () => ({ showRescheduleNotice: vi.fn() }));

import { RescheduleOptions } from "@/features/appointments/RescheduleOptions";

// ReservedAsk (folha adaptável) lê matchMedia; jsdom não tem
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const loaded = {
  ok: true,
  data: {
    pref: null,
    durationMin: 60,
    options: [
      { date: "2030-01-10", time: "10:00", exact: false },
      { date: "2030-01-10", time: "11:00", exact: false },
    ],
  },
};
const slot = (t: string) => screen.getByRole("button", { name: new RegExp(`Remarcar para .* às ${t}`) });

beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue(loaded);
});

describe("RescheduleOptions", () => {
  it("marca o horário tocado como Selecionado e desmarca ao voltar", async () => {
    render(<RescheduleOptions id="a1" clientName="Ana Souza" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("11:00"));
    expect(slot("11:00")).toHaveAttribute("aria-pressed", "true");
    expect(slot("10:00")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByText("Selecionado")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByText("Selecionado")).toBeNull();
    expect(slot("11:00")).toHaveAttribute("aria-pressed", "false");
  });

  it("em erro avisa, recarrega a lista e limpa a seleção", async () => {
    resched.mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
    render(<RescheduleOptions id="a1" clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    fireEvent.click(screen.getByRole("button", { name: /^Remarcar$/ }));
    await waitFor(() => expect(error).toHaveBeenCalledWith("SLOT_TAKEN"));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await screen.findByText("11:00");
    expect(screen.queryByText("Selecionado")).toBeNull();
    for (const b of screen.getAllByRole("button", { name: /Remarcar para/ }))
      expect(b).not.toHaveAttribute("aria-pressed", "true");
  });

  it("dois toques seguidos em Remarcar chamam a ação uma vez", async () => {
    let done!: (v: unknown) => void;
    resched.mockReturnValue(new Promise((r) => (done = r)));
    render(<RescheduleOptions id="a1" clientName="Ana" />);
    await screen.findByText("10:00");
    fireEvent.click(slot("10:00"));
    const yes = screen.getByRole("button", { name: /^Remarcar$/ });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(resched).toHaveBeenCalledTimes(1);
    done({ ok: true, data: { sync: { status: "off" }, moved: true, notice: null } });
    await waitFor(() => expect(screen.queryByText("Selecionado")).toBeNull());
  });

  it("pedido de cancelar: diz que pediu para cancelar e mantém os horários sugeridos", async () => {
    render(<RescheduleOptions id="a1" clientName="Ana Souza" cancelAsked />);
    await screen.findByText("10:00");
    expect(screen.getByText("Pediu para cancelar.")).toBeInTheDocument();
    expect(screen.queryByText(/Pediu para remarcar/)).toBeNull();
    expect(slot("11:00")).toBeInTheDocument();
  });
});
