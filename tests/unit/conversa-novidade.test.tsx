import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Novidade } from "@/features/conversa/linha";
import type { Aviso } from "@/features/notifications/core";
import type { AvisoDetail } from "@/features/notifications/detail";

const m = vi.hoisted(() => ({ carregar: vi.fn(), abertura: vi.fn(), status: vi.fn(), lida: vi.fn(), detalhe: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/conversa" }));
vi.mock("@/features/conversa/novidades", () => ({ carregarNovidades: m.carregar }));
vi.mock("@/features/conversa/actions", () => ({ conversar: vi.fn(), abertura: m.abertura }));
vi.mock("@/features/conversa/cartoes", () => ({ CartaoDaConversa: () => null }));
vi.mock("@/features/duet/Campo", () => ({ Campo: () => null }));
vi.mock("@/features/notifications/actions", () => ({ markClientAvisoRead: m.lida, loadAvisoDetail: m.detalhe }));
vi.mock("@/features/public-booking/actions", () => ({ refusePublicBookingAction: vi.fn() }));
vi.mock("@/features/public-booking/ApproveSheet", () => ({ ApproveSheet: () => null }));
vi.mock("@/features/waitlist/OfferSheet", () => ({ OfferSheet: () => null }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: m.status, rescheduleAppointment: vi.fn(), loadRescheduleOptions: vi.fn() }));
vi.mock("@/features/messaging/actions", () => ({ sendAppointmentMessageAction: vi.fn() }));
vi.mock("@/features/native/lock", () => ({ confirmIdentity: vi.fn() }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({ EditDetailsSheet: () => null }));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => null }));
vi.mock("@/features/messaging/ConversationHost", () => ({ CONVERSATION_CLOSED: "fechou", openConversation: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const aviso = (id: string, title: string, nome: string): Aviso => ({ id: id as Aviso["id"], title, hint: "Ontem às 10:00", href: "/", icon: "message", tone: "warning", appointmentId: id, client: { id: nome, name: nome } });
const nova = (id: string, title: string, nome: string, em: string): Novidade => ({ chave: `${id}|${title}`, aviso: aviso(id, title, nome), em });
const det = (p: Partial<AvisoDetail> = {}): AvisoDetail => ({
  appointment: { id: "a1", clientId: "c", clientName: "Ana Lima", hasPhone: true, serviceId: "s", serviceName: "Corte", date: "2031-03-11", start: "08:00", minutes: 60, status: "confirmed", statusText: "Confirmado", statusTone: "ok", dueCents: 9000 },
  toldAt: null, message: null, asked: null, durationMin: 60, readOnly: false, ...p,
});
const TIT = "Fechar o horário de Ana";

/** Abre a conversa como quem acabou de abrir o app. */
const abre = async () => {
  vi.resetModules();
  const { Conversa } = await import("@/features/conversa/Conversa");
  const store = await import("@/features/conversa/store");
  const r = render(<Conversa dono="t:u" role="owner" />);
  await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
  return { ...r, store };
};
const passa = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("novidades na conversa", () => {
  // A primeira carga da tela é a demorada: fora do tempo do teste
  beforeAll(async () => void (await import("@/features/conversa/Conversa")), 30_000);
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date("2031-03-12T09:00:00-03:00") });
    window.scrollTo = vi.fn() as never;
    for (const f of Object.values(m)) f.mockReset();
    m.abertura.mockResolvedValue({ ok: true, data: { falas: ["Bom dia!"], cara: { mood: "happy" }, sugestoes: [], memoria: { campos: {} } } });
    m.carregar.mockResolvedValue({ ok: true, data: { dono: "t:u", itens: [nova("close-a1", TIT, "Ana Lima", "2031-03-11T21:40:00.000Z"), nova("noreply-a2", "Bia não respondeu", "Bia Reis", "2031-03-12T10:05:00.000Z")] } });
    m.detalhe.mockResolvedValue({ ok: true, data: det() });
    m.status.mockResolvedValue({ ok: true, data: { sync: "off", wallet: null, told: false } });
    return () => vi.useRealTimers();
  });

  it("dá bom dia, conta o que chegou e separa com Novo, cada uma com dia e hora", async () => {
    const { container } = await abre();
    const t = container.textContent!;
    expect(t).toContain("Chegaram 2 novidades.");
    expect(t.indexOf("Bom dia!")).toBeLessThan(t.indexOf("Chegaram 2"));
    expect(t.indexOf("Chegaram 2")).toBeLessThan(t.indexOf("Novo · 2"));
    expect(screen.getByText("Ontem, 18h40")).toBeInTheDocument();
    expect(screen.getByText("Hoje, 7h05")).toBeInTheDocument();
    expect(screen.queryByText("Foi atendido")).toBeNull();
  });

  it("aberto mostra os dados, a sugestão e as ações; resolver fica na história com Desfazer", async () => {
    await abre();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(TIT) }));
    await passa();
    expect(screen.getByText("Já passou. Foi atendido ou faltou?")).toBeInTheDocument();
    expect(screen.getByText(/90,00 a receber/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Faltou" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Foi atendido" }));
    await passa();
    expect(m.status).toHaveBeenCalledWith("a1", "done", false);
    expect(screen.getByText("Atendimento concluído")).toBeInTheDocument();
    // O sino usa a mesma lista
    expect(localStorage.getItem("mimo:avisos-lidos")).toContain("close-a1");
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await passa();
    expect(m.status).toHaveBeenLastCalledWith("a1", "confirmed", false);
    expect(screen.getByRole("button", { name: new RegExp(TIT) })).toBeInTheDocument();
    expect(localStorage.getItem("mimo:avisos-lidos")).not.toContain("close-a1");
  });

  it("um aberto por vez", async () => {
    await abre();
    const [a, b] = [screen.getByRole("button", { name: new RegExp(TIT) }), screen.getByRole("button", { name: /Bia não respondeu/ })];
    fireEvent.click(a);
    fireEvent.click(b);
    expect([a.getAttribute("aria-expanded"), b.getAttribute("aria-expanded")]).toEqual(["false", "true"]);
  });

  it("conta só para consulta: vê os dados, sem ações", async () => {
    m.detalhe.mockResolvedValue({ ok: true, data: det({ readOnly: true }) });
    await abre();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(TIT) }));
    await passa();
    expect(screen.getByText("Corte")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Foi atendido" })).toBeNull();
  });

  it("o corte fica parado com o app aberto e anda na próxima entrada", async () => {
    const um = await abre();
    expect(um.store.lerNovas()).toBe(0);
    expect(screen.getByText("Novo · 2")).toBeInTheDocument();
    um.unmount();
    vi.setSystemTime(new Date("2031-03-12T11:00:00-03:00"));
    const itens = [...(await m.carregar()).data.itens, nova("noreply-a3", "Caio não respondeu", "Caio Dias", "2031-03-12T13:30:00.000Z")];
    m.carregar.mockResolvedValue({ ok: true, data: { dono: "t:u", itens } });
    const dois = await abre();
    expect(dois.container.textContent).toContain("Chegou 1 novidade desde hoje às 09:00.");
    expect(screen.getByText("Novo")).toBeInTheDocument();
    const t = dois.container.textContent!;
    expect(t.indexOf("Bia não respondeu")).toBeLessThan(t.indexOf("Caio não respondeu"));
  });

  it("o que já foi visto no sino não entra como novidade", async () => {
    localStorage.setItem("mimo:avisos-lidos", JSON.stringify([`close-a1|${TIT}`]));
    await abre();
    expect(screen.queryByText(TIT)).toBeNull();
    expect(screen.getByText("Novo")).toBeInTheDocument();
  });

  it("sem internet, a conversa abre e fica o que já estava", async () => {
    (await abre()).unmount();
    m.carregar.mockRejectedValue(new Error("offline"));
    await abre();
    expect(screen.getByText(TIT)).toBeInTheDocument();
  });
});
