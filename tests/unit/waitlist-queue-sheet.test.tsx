import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WaitlistCard } from "@/features/waitlist/WaitlistCard";
import { offerTag } from "@/features/waitlist/queue-tag";
import { removeFromWaitlistAction } from "@/features/waitlist/actions";
import { notify } from "@/components/feedback/toast";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/features/waitlist/actions", () => ({ removeFromWaitlistAction: vi.fn(), addToWaitlistAction: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const item = (over = {}) => ({
  id: "e1",
  clientId: "c1",
  clientName: "Ana Souza",
  services: "Corte Cabelo",
  preference: "qualquer dia e horário",
  source: "owner" as const,
  createdAt: new Date("2030-05-01"),
  offer: null,
  ...over,
});
const props = { clients: [{ id: "c1", label: "Ana Souza" }], serviceChoices: [{ id: "s1", name: "Corte Cabelo" }] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(removeFromWaitlistAction).mockResolvedValue({ ok: true, data: undefined });
});

describe("etiquetas da oferta", () => {
  it("mapeia a etapa para o texto e o tom", () => {
    expect(offerTag(null)).toEqual({ label: "Esperando", tone: "p" });
    expect(offerTag({ stage: "offered", at: new Date() })).toEqual({ label: "Oferta enviada", tone: "w" });
    expect(offerTag({ stage: "declined", at: new Date() }).label).toBe("Respondendo");
    expect(offerTag({ stage: "ask_day", at: new Date() }).label).toBe("Respondendo");
    expect(offerTag({ stage: "changed", at: new Date() }).label).toBe("Mudou o dia");
    expect(offerTag({ stage: "taken", at: new Date() }).label).toBe("Esperando");
    expect(offerTag({ stage: "kept", at: new Date() }).label).toBe("Esperando");
  });
});

describe("WaitlistCard", () => {
  it("fila vazia não mostra o card", () => {
    const { container } = render(<WaitlistCard items={[]} {...props} />);
    expect(container.textContent).toBe("");
  });

  it("resume pessoas e ofertas esperando resposta", () => {
    const items = [
      item(),
      item({ id: "e2", clientName: "Bia", offer: { stage: "offered", at: new Date() } }),
      item({ id: "e3", clientName: "Cris", offer: { stage: "ask_day", at: new Date() } }),
    ];
    render(<WaitlistCard items={items} {...props} />);
    expect(screen.getByText("3 pessoas · 2 ofertas esperando resposta")).toBeTruthy();
  });

  it("Tirar chama a ação, avisa e atualiza a tela", async () => {
    render(<WaitlistCard items={[item({ offer: { stage: "offered", at: new Date() } })]} {...props} />);
    await userEvent.click(screen.getByRole("button", { name: /Lista de espera/ }));
    expect(await screen.findByText("Oferta enviada")).toBeTruthy();
    expect(screen.getByText("Corte Cabelo · qualquer dia e horário")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Tirar Ana Souza da lista" }));
    await waitFor(() => expect(removeFromWaitlistAction).toHaveBeenCalledWith("e1"));
    await waitFor(() => expect(notify.success).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });

  it("entrada pelo link mostra a origem e o nome abre a ficha", async () => {
    render(<WaitlistCard items={[item({ source: "public" })]} {...props} />);
    await userEvent.click(screen.getByRole("button", { name: /Lista de espera/ }));
    expect(await screen.findByText("Corte Cabelo · qualquer dia e horário · pelo link")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ana Souza" }).getAttribute("href")).toBe("/clientes?q=Ana%20Souza");
  });
});
