import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const resched = vi.fn();
const offerSlots = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/appointments/actions", () => ({
  loadRescheduleOptions: (...a: unknown[]) => load(...a),
  rescheduleAppointment: (...a: unknown[]) => resched(...a),
  offerRescheduleSlots: (...a: unknown[]) => offerSlots(...a),
}));
vi.mock("@/features/appointments/sync-warning", () => ({ warnSync: vi.fn() }));
vi.mock("@/features/appointments/reschedule-notice", () => ({ showRescheduleNotice: vi.fn() }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => <canvas data-testid="vidro" /> }));
vi.mock("@/components/liquid-glass/glass-date-reel", () => ({
  GlassDateReel: ({ onValueChange }: { onValueChange: (v: string) => void }) => (
    <button type="button" onClick={() => onValueChange("15:30:00")}>
      girar
    </button>
  ),
}));

import { RescheduleOptions } from "@/features/appointments/RescheduleOptions";
import { setGlass } from "@/features/glass/useGlass";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const pref = { date: "2030-01-10", time: "12:00", period: null };
const exact = { date: "2030-01-10", time: "12:00", exact: true };
const other = { date: "2030-01-11", time: "11:45", exact: false };
const third = { date: "2030-01-12", time: "10:00", exact: false };
const reply = (d: object) => load.mockResolvedValue({ ok: true, data: { pref, durationMin: 60, options: [exact, other, third], ...d } });
const btn = (name: RegExp | string) => screen.getByRole("button", { name });
const no = (name: RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const show = (props: object = {}) =>
  render(<RescheduleOptions id="a1" clientName="Ana Souza" servico="Escova" current={{ date: "2030-01-09", time: "09:00" }} inSheet {...props} />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["performance"] });
  act(() => setGlass(true));
  reply({});
});
afterEach(() => {
  act(() => setGlass(false));
  vi.useRealTimers();
});

describe("pedido de remarcar em vidro", () => {
  it("aceita o horário pedido, que não aparece de novo entre os chips", async () => {
    resched.mockResolvedValue({ ok: true, data: { sync: { status: "off" }, moved: true, notice: null } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Aceitar Qui 10/01 às 12:00" }));
    const tela = await screen.findByRole("alertdialog", { name: "Remarcar para este horário?" });
    expect(tela).toHaveTextContent("qua 09/01, 09:00");
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    const seen = new Date("2030-01-09T09:00:00-03:00").toISOString();
    await waitFor(() =>
      expect(resched).toHaveBeenCalledWith("a1", "2030-01-10", "12:00", 60, false, undefined, false, undefined, seen),
    );
    no(/^Qui 10\/01\s*12:00$/);
  });

  it("marcar um chip troca o pedido e pergunta; desmarcar devolve o Aceitar", async () => {
    offerSlots.mockResolvedValue({ ok: true, data: { result: "sent" } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: /11:45/ }));
    no(/^Aceitar/);
    fireEvent.click(btn(/11:45/));
    expect(btn(/^Aceitar/)).toBeInTheDocument();
    fireEvent.click(btn(/11:45/));
    fireEvent.click(btn(/10:00/));
    fireEvent.click(btn("Perguntar ao cliente (2)"));
    await waitFor(() =>
      expect(offerSlots).toHaveBeenCalledWith({
        id: "a1",
        slots: [
          { date: "2030-01-11", time: "11:45" },
          { date: "2030-01-12", time: "10:00" },
        ],
      }),
    );
  });

  it("Outro: dia e roleta entram como chip marcado", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Outro" }));
    fireEvent.click(await screen.findByRole("button", { name: "girar" }));
    // Espera a roleta parar antes de adicionar
    fireEvent.click(btn("Adicionar"));
    expect(await screen.findByRole("button", { name: /15:30/ })).toHaveAttribute("aria-pressed", "true");
    expect(btn("Perguntar ao cliente (1)")).toBeInTheDocument();
  });

  it("Outro com o próprio horário pedido continua sendo aceitar", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /11:45/ }));
    fireEvent.click(btn("Outro"));
    fireEvent.click(btn("Adicionar"));
    expect(await screen.findByRole("button", { name: /^Aceitar/ })).toBeInTheDocument();
    no(/^Perguntar/);
  });

  it.each([
    ["horário pedido ocupado", { options: [other] }, {}],
    ["só o dia", { pref: { date: "2030-01-10", time: null, period: "manha" } }, {}],
    ["sem dia", { pref: null }, {}],
    ["pedido de cancelar", {}, { cancelAsked: true }],
  ])("%s: não mostra Aceitar", async (_n, data, props) => {
    reply(data);
    show(props);
    await screen.findByRole("button", { name: /11:45/ });
    no(/^Aceitar/);
  });

  it("falha ao buscar: tenta de novo na própria folha", async () => {
    load.mockResolvedValueOnce({ ok: false, code: "NETWORK" });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("button", { name: /^Aceitar/ })).toBeInTheDocument();
  });

  it("Manter recusa o pedido; na lista de Pendências o motor não carrega", async () => {
    const onKeep = vi.fn();
    show({ onKeep, inSheet: false });
    await screen.findByRole("button", { name: /^Aceitar/ });
    fireEvent.click(btn("Manter Qua 09/01 às 09:00"));
    expect(onKeep).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("vidro")).toBeNull();
  });
});
