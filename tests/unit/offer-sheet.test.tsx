import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OfferSheet } from "@/features/waitlist/OfferSheet";
import { offerDraftAction, offerWaitlistSlotAction } from "@/features/waitlist/actions";
import { notify } from "@/components/feedback/toast";

vi.mock("@/features/waitlist/actions", () => ({ offerDraftAction: vi.fn(), offerWaitlistSlotAction: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const draft = (over = {}) => ({
  ok: true as const,
  data: {
    clientName: "Ana Souza",
    service: "Corte Cabelo",
    serviceIds: ["s1"],
    totalCents: 10000,
    depositDefaultOn: true,
    suggestedDepositCents: 3000,
    preview: "Oi, Ana! Abriu um horário na sexta. Quer esse horário?",
    ...over,
  },
});
const entries = [
  { id: "e1", clientName: "Ana Souza", days: 6 },
  { id: "e2", clientName: "Bia Lima", days: 2 },
];

function abrir(props: Partial<React.ComponentProps<typeof OfferSheet>> = {}) {
  const onSent = vi.fn();
  render(<OfferSheet open onOpenChange={() => {}} entries={entries} date="2030-05-17" time="09:00" onSent={onSent} {...props} />);
  return onSent;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(offerDraftAction).mockResolvedValue(draft());
  vi.mocked(offerWaitlistSlotAction).mockResolvedValue({ ok: true, data: { offerId: "o1" } });
});

describe("OfferSheet", () => {
  it("mostra a prévia do rascunho e o 1º da fila marcado", async () => {
    abrir();
    expect(await screen.findByText(/Oi, Ana! Abriu um horário/)).toBeTruthy();
    expect(offerDraftAction).toHaveBeenCalledWith({ entryId: "e1", date: "2030-05-17", time: "09:00" });
    expect(screen.getByText("1º da fila")).toBeTruthy();
    expect(screen.getByText("na lista há 6 dias")).toBeTruthy();
  });

  it("desligar a chave esconde o valor e envia sem sinal", async () => {
    const onSent = abrir();
    await screen.findByText(/Oi, Ana!/);
    const valor = screen.getByRole("textbox", { name: "Valor do sinal" }) as HTMLInputElement;
    expect(valor.value).toBe("30,00");
    await userEvent.click(screen.getByRole("switch", { name: "Pedir sinal ao confirmar" }));
    expect(screen.queryByRole("textbox", { name: "Valor do sinal" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Enviar pelo WhatsApp" }));
    await waitFor(() =>
      expect(offerWaitlistSlotAction).toHaveBeenCalledWith({ entryId: "e1", date: "2030-05-17", time: "09:00", depositCents: null }),
    );
    expect(notify.success).toHaveBeenCalledWith("Oferta enviada para Ana");
    expect(onSent).toHaveBeenCalled();
  });

  it("com a chave ligada envia o valor editado em centavos", async () => {
    abrir();
    await screen.findByText(/Oi, Ana!/);
    const valor = screen.getByRole("textbox", { name: "Valor do sinal" });
    await userEvent.clear(valor);
    await userEvent.type(valor, "4500");
    await userEvent.click(screen.getByRole("button", { name: "Enviar pelo WhatsApp" }));
    await waitFor(() => expect(offerWaitlistSlotAction).toHaveBeenCalledWith(expect.objectContaining({ depositCents: 4500 })));
  });

  it("erro do servidor aparece na folha e não fecha", async () => {
    vi.mocked(offerWaitlistSlotAction).mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    const onSent = abrir();
    await screen.findByText(/Oi, Ana!/);
    await userEvent.click(screen.getByRole("button", { name: "Enviar pelo WhatsApp" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("escolher outra pessoa da fila recarrega o rascunho", async () => {
    abrir();
    await screen.findByText(/Oi, Ana!/);
    vi.mocked(offerDraftAction).mockResolvedValue(draft({ clientName: "Bia Lima", preview: "Oi, Bia! Abriu um horário." }));
    await userEvent.click(screen.getByRole("radio", { name: /Bia Lima/ }));
    expect(await screen.findByText(/Oi, Bia!/)).toBeTruthy();
    expect(offerDraftAction).toHaveBeenLastCalledWith({ entryId: "e2", date: "2030-05-17", time: "09:00" });
  });

  it("com oferta aberta abre em leitura e oferece a outra pessoa", async () => {
    abrir({ offer: { stage: "offered", at: new Date(Date.now() - 3 * 60_000).toISOString() } });
    expect(await screen.findByText(/Oferta enviada há 3 min/)).toBeTruthy();
    expect(offerDraftAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Oferecer a outra pessoa" }));
    expect(await screen.findByText(/Oi, Ana!/)).toBeTruthy();
    expect(offerDraftAction).toHaveBeenCalledWith(expect.objectContaining({ entryId: "e2" }));
  });

  it("'Abrir no meu WhatsApp' devolve a pessoa escolhida", async () => {
    const onOpenWhatsApp = vi.fn();
    abrir({ onOpenWhatsApp });
    await screen.findByText(/Oi, Ana!/);
    await userEvent.click(screen.getByRole("button", { name: "Abrir no meu WhatsApp" }));
    expect(onOpenWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ id: "e1" }));
  });

  it("depois de enviar, reabrir com oferta aberta mostra leitura e não a pessoa armada", async () => {
    const props = { open: true, onOpenChange: () => {}, entries, date: "2030-05-17", time: "09:00", onSent: vi.fn() };
    const { rerender } = render(<OfferSheet {...props} offer={null} />);
    await screen.findByText(/Oi, Ana!/);
    await waitFor(() => expect((screen.getByRole("button", { name: "Enviar pelo WhatsApp" }) as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(screen.getByRole("button", { name: "Enviar pelo WhatsApp" }));
    await waitFor(() => expect(props.onSent).toHaveBeenCalled());
    rerender(<OfferSheet {...props} offer={{ stage: "offered", at: new Date().toISOString() }} />);
    expect(await screen.findByText(/Oferta enviada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enviar pelo WhatsApp" })).toBeNull();
  });

  it("recusada mostra o texto da etapa", async () => {
    abrir({ offer: { stage: "declined", at: new Date().toISOString() } });
    expect(await screen.findByText(/Recusou este horário/)).toBeTruthy();
  });

  it("falha ao carregar o rascunho oferece tentar de novo", async () => {
    vi.mocked(offerDraftAction).mockResolvedValueOnce({ ok: false, code: "NETWORK" } as never);
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Oi, Ana!/)).toBeTruthy();
  });
});
