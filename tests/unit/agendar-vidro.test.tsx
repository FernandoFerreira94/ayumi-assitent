import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

let glass = true;
vi.mock("@/features/glass/useGlass", () => ({ useGlass: () => glass, useGlassPreview: () => false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
const sweep = vi.fn((_: Element | null, change: () => void) => (change(), Promise.resolve(true)));
vi.mock("@/components/ui/ondaVerde", () => ({ sweepTo: (...a: [Element | null, () => void]) => sweep(...a) }));
const create = vi.fn();
vi.mock("@/features/appointments/actions", () => ({
  createAppointment: (...a: unknown[]) => create(...a),
  loadBookingOptions: vi.fn(),
}));
vi.mock("@/features/whatsapp/actions", () => ({ whatsappStatus: () => Promise.resolve({ ok: true, data: { state: "close" } }) }));
vi.mock("@/features/clients/NewClientSheet", () => ({ NewClientSheet: () => null }));
// Só o que o botão de vidro usa dos passos: o formulário e o aviso do rodapé
vi.mock("@/features/appointments/BookingSteps", async () => {
  const { useEffect } = await import("react");
  return {
    BookingSteps: (p: {
      formDomId: string;
      ownSubmit?: boolean;
      fieldErr: { code: string } | null;
      onSubmit: (fd: FormData) => void;
      onFooter?: (f: { ready: boolean; disabled: boolean }) => void;
    }) => {
      const { onFooter } = p;
      useEffect(() => onFooter?.({ ready: true, disabled: false }), [onFooter]);
      return (
        <form
          id={p.formDomId}
          onSubmit={(e) => {
            e.preventDefault();
            p.onSubmit(new FormData(e.currentTarget));
          }}
        >
          <input name="clientId" defaultValue="c1" />
          <input name="serviceIds" defaultValue="s1" />
          <input name="date" defaultValue="2099-12-11" />
          <input name="time" defaultValue="10:00" />
          {p.fieldErr ? <p>erro {p.fieldErr.code}</p> : null}
          {p.ownSubmit === false ? null : <button type="submit">Agendar de hoje</button>}
        </form>
      );
    },
  };
});

import { NewAppointmentSheet } from "@/features/appointments/NewAppointmentSheet";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

const saved = (over = {}) => ({
  ok: true,
  data: { id: "a1", sync: null, packageLink: null, session: null, credit: 0, promotion: null, message: "sent", ...over },
});

async function abrir() {
  render(
    <NewAppointmentSheet
      date="2099-12-11"
      clients={[{ id: "c1", label: "Maria", hint: "" }]}
      services={[{ id: "s1", label: "Escova", priceCents: 8000, durationMin: 60 }] as never}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
  if (glass) await waitFor(() => expect(screen.queryByText("Agendar de hoje")).toBeNull(), { timeout: 8000 });
}
/** O botão do rodapé da folha (o gatilho fica escondido atrás dela). */
const botao = () => document.querySelector<HTMLButtonElement>(".agendar-vidro")!;

beforeEach(() => {
  glass = true;
  vi.clearAllMocks();
});

it("salvou: a onda sai do mesmo botão, que vira Ver na agenda", async () => {
  create.mockResolvedValue(saved());
  await abrir();
  const antes = botao();
  expect(antes.textContent).toContain("Confirmar agendamento");
  fireEvent.click(antes);
  expect(screen.getByText("Agendando…")).toBeTruthy();
  expect(botao()).toBe(antes);
  await screen.findByText("Agendado!", {}, { timeout: 4000 });
  expect(sweep).toHaveBeenCalledTimes(1);
  expect(sweep.mock.calls[0][0]).toBe(antes);
  expect(antes.textContent).toContain("Ver na agenda");
  fireEvent.click(antes);
  await waitFor(() => expect(document.querySelector(".booking-ov")).toBeNull());
  expect(create).toHaveBeenCalledTimes(1);
});

it("salvou sem lembrete: também tem onda e mostra Reconectar WhatsApp", async () => {
  create.mockResolvedValue(saved({ message: "off" }));
  await abrir();
  fireEvent.click(botao());
  await screen.findByText("Agendado, sem lembrete", {}, { timeout: 4000 });
  expect(sweep).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Reconectar WhatsApp")).toBeTruthy();
});

it("horário ocupado: sem onda, e o botão leva a escolher outro horário", async () => {
  create.mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
  await abrir();
  fireEvent.click(botao());
  await screen.findByText("Não deu para agendar", {}, { timeout: 4000 });
  expect(sweep).not.toHaveBeenCalled();
  await waitFor(() => expect(botao().textContent).toContain("Escolher outro horário"));
  fireEvent.click(botao());
  await screen.findByText("erro SLOT_TAKEN");
  await waitFor(() => expect(botao().dataset.state).toBe("idle"));
  expect(botao().textContent).not.toContain("Escolher outro horário");
});

it("sem conexão: Tentar de novo repete o mesmo agendamento", async () => {
  create.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce(saved());
  await abrir();
  fireEvent.click(botao());
  await waitFor(() => expect(botao().textContent).toContain("Tentar de novo"), { timeout: 4000 });
  await act(async () => void fireEvent.click(botao()));
  await screen.findByText("Agendado!", {}, { timeout: 4000 });
  expect(create).toHaveBeenCalledTimes(2);
});

it("campo errado: volta ao formulário com o botão pronto para outro toque", async () => {
  create.mockResolvedValueOnce({ ok: false, code: "VALIDATION", field: "time" }).mockResolvedValueOnce(saved());
  await abrir();
  fireEvent.click(botao());
  await screen.findByText("erro VALIDATION", {}, { timeout: 4000 });
  await waitFor(() => expect(botao().dataset.state).toBe("idle"));
  fireEvent.click(botao());
  await screen.findByText("Agendado!", {}, { timeout: 4000 });
});

it("sem a chave: o botão e a tela de hoje", async () => {
  glass = false;
  create.mockResolvedValue(saved());
  await abrir();
  expect(botao()).toBeNull();
  fireEvent.click(screen.getByText("Agendar de hoje"));
  await screen.findByRole("button", { name: "Ver na agenda" }, { timeout: 4000 });
  expect(sweep).not.toHaveBeenCalled();
});
