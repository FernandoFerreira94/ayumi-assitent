import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn(), undoable: vi.fn() } }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: (...a: unknown[]) => update(...a) }));
vi.mock("@/features/consumption/ui/UsedProductsSection", () => ({ ConcludeWithProductsSheet: () => null }));
vi.mock("@/features/messaging/ClientMessagesSheet", () => ({ ClientMessagesSheet: () => null }));
vi.mock("@/features/fichas/ui/FichaHint", () => ({ FichaHint: () => null, askSaveDraft: vi.fn() }));
vi.mock("@/features/returns/ReturnPrompt", () => ({ cancelReturnPrompt: vi.fn(), openReturnPrompt: vi.fn() }));
vi.mock("@/features/fixed-slots/FixedSheets", () => ({ FixedActions: () => null }));
vi.mock("@/features/payments/ui/OnlineDepositStatus", () => ({ OnlineDepositStatus: () => null }));
vi.mock("@/features/payments/ui/ScheduledLinkRow", () => ({ ScheduledLinkRow: () => null }));
vi.mock("@/features/payments/ui/PixKeyLine", () => ({ PixKeyLineFor: () => null }));
vi.mock("@/features/appointments/PaymentSheet", () => ({ PaymentSheet: () => null }));
vi.mock("@/features/appointments/RescheduleOptions", () => ({ RescheduleOptions: () => null }));
vi.mock("@/features/messaging/ChatSheet", () => ({ ChatGlyph: () => null, ChatSheet: () => <button type="button">WhatsApp</button> }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({ EditDetailsSheet: () => <button type="button">Editar</button> }));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => <button type="button">Remarcar</button> }));
vi.mock("@/features/appointment-history/AppointmentHistorySheet", () => ({ AppointmentHistorySheet: () => <button type="button">Histórico</button> }));

import { AppointmentCard } from "@/features/appointments/AppointmentCard";
import { setGlass } from "@/features/glass/useGlass";

const base = {
  id: "a1", clientId: "c1", clientName: "Maria Souza", clientPhone: "+5511900000000", serviceId: "s1", serviceName: "Escova",
  date: "2090-01-10", start: "14:00", time: "14:00", minutes: 60, price: "R$ 90,00", status: "confirmed", inSheet: true,
};
const show = (props: object = {}) => render(<ul><AppointmentCard {...({ ...base, ...props } as unknown as React.ComponentProps<typeof AppointmentCard>)} /></ul>);
const grupo = () => screen.getByRole("group", { name: "Ações do atendimento" });
const cancelar = () => within(grupo()).getByRole("button", { name: "Cancelar" });

beforeEach(() => {
  vi.clearAllMocks();
  update.mockResolvedValue({ ok: true, data: { sync: { status: "off" } } });
  act(() => setGlass(true));
});
afterEach(() => act(() => setGlass(false)));

describe("ações do atendimento em vidro", () => {
  it("cinco ações em um corpo só, sem o título", () => {
    show();
    expect(within(grupo()).getAllByRole("button").map((b) => b.textContent)).toEqual(["WhatsApp", "Editar", "Remarcar", "Faltou", "Cancelar"]);
    expect(screen.queryByText("Se não acontecer")).toBeNull();
    expect(grupo().hasAttribute("data-glass-host")).toBe(true);
    expect(within(grupo()).getByRole("button", { name: "Faltou" }).getAttribute("aria-describedby")).toBe("falta-a1");
    expect(document.getElementById("falta-a1")).toBeTruthy();
  });

  it("na lista, fora da folha, o motor não liga", () => {
    show({ inSheet: false });
    expect(grupo().hasAttribute("data-glass-host")).toBe(false);
  });

  it("cancelado fica só com o WhatsApp", () => {
    show({ status: "cancelled" });
    expect(screen.queryByRole("group", { name: "Ações do atendimento" })).toBeNull();
    expect(screen.getByRole("button", { name: "WhatsApp" })).toBeTruthy();
  });

  it("Cancelar abre a folhinha com foco no Voltar; Esc fecha só ela e devolve o foco", () => {
    const gaveta = vi.fn();
    document.addEventListener("keydown", gaveta, true);
    show();
    fireEvent.click(cancelar());
    const voltar = screen.getByRole("button", { name: "Voltar" });
    expect(document.activeElement).toBe(voltar);
    expect(cancelar().getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(voltar, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(gaveta).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(cancelar());
    document.removeEventListener("keydown", gaveta, true);
  });

  it("tocar fora fecha e não aciona o que está embaixo", () => {
    const fora = vi.fn();
    render(<button type="button" onClick={fora}>Outro</button>);
    show();
    fireEvent.click(cancelar());
    fireEvent.click(screen.getByRole("button", { name: "Outro" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(fora).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("cancelar pede para segurar: um toque só arma, o segundo cancela com o aviso marcado", async () => {
    show();
    fireEvent.click(cancelar());
    fireEvent.click(screen.getByRole("checkbox", { name: "Avisar o cliente no WhatsApp" }));
    fireEvent.click(await screen.findByRole("button", { name: /Segure para cancelar horário/ }));
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Toque de novo para cancelar/ }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0]).toEqual(expect.arrayContaining(["a1", "cancelled"]));
    expect(update.mock.calls[0]).toContain(true);
  });

  it("sem telefone, cancelar também pede para segurar", async () => {
    show({ clientPhone: null });
    fireEvent.click(cancelar());
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(await screen.findByRole("button", { name: /Segure para cancelar horário/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar horário" })).toBeNull();
  });

  it("sem a chave, como hoje", () => {
    act(() => setGlass(false));
    show();
    expect(screen.queryByRole("group", { name: "Ações do atendimento" })).toBeNull();
    expect(screen.getByText("Se não acontecer")).toBeTruthy();
  });
});
