import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn();
const conferir = vi.fn();
const desfazer = vi.fn();
const refresh = vi.fn();
const payCanNotify = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => refresh() }) }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn(), undoable: (...a: unknown[]) => desfazer(...a) } }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: (...a: unknown[]) => update(...a) }));
vi.mock("@/features/conferencia/actions", () => ({ conferirHorario: (...a: unknown[]) => conferir(...a) }));
vi.mock("@/features/consumption/ui/UsedProductsSection", () => ({ ConcludeWithProductsSheet: () => null }));
vi.mock("@/features/messaging/ClientMessagesSheet", () => ({ ClientMessagesSheet: () => null }));
vi.mock("@/features/fichas/ui/FichaHint", () => ({ FichaHint: () => null, askSaveDraft: vi.fn() }));
vi.mock("@/features/returns/ReturnPrompt", () => ({ cancelReturnPrompt: vi.fn(), openReturnPrompt: vi.fn() }));
vi.mock("@/features/fixed-slots/FixedSheets", () => ({ FixedActions: () => null }));
vi.mock("@/features/payments/ui/OnlineDepositStatus", () => ({ OnlineDepositStatus: () => null }));
vi.mock("@/features/payments/ui/ScheduledLinkRow", () => ({ ScheduledLinkRow: () => null }));
vi.mock("@/features/payments/ui/PixKeyLine", () => ({ PixKeyLineFor: () => null }));
vi.mock("@/features/appointments/PaymentSheet", () => ({ PaymentSheet: (p: { canNotify?: boolean }) => {
  payCanNotify(p.canNotify);
  return null;
} }));
vi.mock("@/features/appointments/RescheduleOptions", () => ({ RescheduleOptions: () => null }));
vi.mock("@/features/messaging/ChatSheet", () => ({ ChatGlyph: () => null, ChatSheet: () => <button type="button">WhatsApp</button> }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({ EditDetailsSheet: () => <button type="button">Editar</button> }));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => <button type="button">Remarcar</button> }));
vi.mock("@/features/appointment-history/AppointmentHistorySheet", () => ({ AppointmentHistorySheet: () => <button type="button">Histórico</button> }));

import { AppointmentCard } from "@/features/appointments/AppointmentCard";
import type { Horario } from "@/features/conferencia/server";
import { setGlass } from "@/features/glass/useGlass";

const base = {
  id: "a1", clientId: "c1", clientName: "Maria Souza", clientPhone: "+5511900000000", serviceId: "s1", serviceName: "Escova",
  date: "2090-01-10", start: "14:00", time: "14:00", minutes: 60, price: "R$ 90,00", status: "confirmed", inSheet: true,
};
const show = (props: object = {}) => render(<ul><AppointmentCard {...({ ...base, ...props } as unknown as React.ComponentProps<typeof AppointmentCard>)} /></ul>);
// `hidden`: no jsdom a folha fechada continua montada (espera a animação) e o resto segue escondido do leitor de tela
const grupo = () => screen.getByRole("group", { name: "Ações do atendimento", hidden: true });
const cancelar = () => within(grupo()).getByRole("button", { name: "Cancelar", hidden: true });

const horario: Horario = {
  id: "a1", clientId: "c1", clientName: "Ana Souza", service: "Escova", professionalId: null, professional: null,
  startsAt: "2090-01-10T17:00:00.000Z", endsAt: "2090-01-10T18:00:00.000Z", status: "confirmed", priceCents: 9000,
  paidCents: 0, temPacote: false, baixaCents: 0, awaitingOwner: false, hasPhone: true,
  optedOut: false, cancelNoticeOn: true,
};
const resumo = (extra: Partial<Horario> = {}) => ({ ok: true, data: { horario: { ...horario, ...extra }, wallet: null, selo: "selo-1" } });
const gravado = { ok: true, data: { sync: { status: "off" }, wallet: null, told: false } };
// A trava de 500 ms do botão final conta por performance.now
let agora = 0;
const passa = () => void (agora += 500);

beforeEach(() => {
  vi.clearAllMocks();
  agora = 0;
  vi.spyOn(performance, "now").mockImplementation(() => agora);
  // Sem animação: a folha que fecha não deixa a cópia de despedida na tela do jsdom
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener() {}, removeEventListener() {} }));
  update.mockResolvedValue(gravado);
  conferir.mockResolvedValue(resumo());
  act(() => setGlass(true));
});
afterEach(() => {
  act(() => setGlass(false));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const tela = () => screen.getByRole("alertdialog");
const aberta = () => document.querySelector('[role="alertdialog"][data-state="open"]');
const botao = (name: string | RegExp) => within(tela()).getByRole("button", { name });
// No vidro o cancelar é de segurar: o nome muda e a peça é baixada à parte
const CANCELA = /Segure para cancelar horário|Toque de novo para cancelar|^Cancelar horário$|^Cancelando…$/;
const ultimoBotao = (name: string) => botao(name === "Cancelar horário" ? CANCELA : name);
/** Dois toques no botão de segurar (quem não consegue segurar); nos outros, um. */
function toca(name: string) {
  const el = ultimoBotao(name);
  fireEvent.click(el);
  if (/Segure|Toque de novo/.test(el.textContent ?? "")) fireEvent.click(el);
}
/** Toca no botão do cartão e espera o resumo chegar. */
async function abre(el: HTMLElement, nome: string) {
  fireEvent.click(el);
  await waitFor(() => expect(ultimoBotao(nome)).toBeEnabled());
}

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

  it("sem a chave, como hoje", () => {
    act(() => setGlass(false));
    show();
    expect(screen.queryByRole("group", { name: "Ações do atendimento" })).toBeNull();
    expect(screen.getByText("Se não acontecer")).toBeTruthy();
  });
});

describe("conferir antes de confirmar no cartão", () => {
  const faltou = () => screen.getByRole("button", { name: "Faltou" });
  const passado = { date: "2020-01-10", status: "confirmed", past: true };

  it.each([
    ["Cancelar", {}, () => cancelar(), "cancelled", "Cancelar este horário?", "Cancelar horário"],
    ["Faltou", passado, () => faltou(), "no_show", "Marcar que Maria faltou?", "Marcar falta"],
    ["Confirmar", { status: "pending_confirmation" }, () => screen.getByRole("button", { name: "Confirmar" }), "confirmed", "Confirmar este horário?", "Confirmar horário"],
  ] as const)("%s não grava no primeiro toque e grava com o selo no último", async (_n, props, el, para, titulo, final) => {
    show(props);
    await abre(el(), final);
    expect(screen.getByRole("alertdialog", { name: titulo })).toBeTruthy();
    expect(conferir).toHaveBeenCalledWith("a1", para);
    expect(update).not.toHaveBeenCalled();
    toca(final);
    expect(update).not.toHaveBeenCalled();
    passa();
    // Toque duplo no mesmo botão: o segundo cai nele já ocupado
    const ultimo = ultimoBotao(final);
    toca(final);
    fireEvent.click(ultimo);
    await waitFor(() => expect(aberta()).toBeNull());
    expect(update.mock.calls).toEqual([["a1", para, false, "selo-1"]]);
  });

  it("com o vidro, o último botão do cancelar é de segurar: um toque só arma", async () => {
    show();
    await abre(cancelar(), "Cancelar horário");
    await waitFor(() => expect(ultimoBotao("Cancelar horário")).toHaveTextContent("Segure para cancelar horário"));
    passa();
    fireEvent.click(ultimoBotao("Cancelar horário"));
    expect(ultimoBotao("Cancelar horário")).toHaveTextContent("Toque de novo para cancelar");
    expect(update).not.toHaveBeenCalled();
  });

  it("sem a chave, os botões de sempre também conferem", async () => {
    act(() => setGlass(false));
    show();
    await abre(screen.getByRole("button", { name: "Cancelar" }), "Cancelar horário");
    expect(update).not.toHaveBeenCalled();
  });

  it("Voltar não grava e devolve o foco ao botão que abriu", async () => {
    show();
    await abre(cancelar(), "Cancelar horário");
    fireEvent.click(botao("Voltar"));
    await waitFor(() => expect(document.activeElement).toBe(cancelar()));
    expect(aberta()).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("confirmar cancelar com a caixa marcada avisa", async () => {
    show();
    await abre(cancelar(), "Cancelar horário");
    fireEvent.click(screen.getByRole("checkbox", { name: "Avisar Maria no WhatsApp" }));
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(update).toHaveBeenCalledWith("a1", "cancelled", true, "selo-1"));
  });

  it("o Desfazer chega só depois de a conferência fechar e não abre outra", async () => {
    let abertaAoAssentar: Element | null | undefined;
    const onSettled = vi.fn(() => void (abertaAoAssentar = aberta()));
    show({ onSettled });
    await abre(cancelar(), "Cancelar horário");
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(desfazer).toHaveBeenCalled());
    expect(onSettled).toHaveBeenCalledOnce();
    expect(abertaAoAssentar).toBeNull();
    act(() => (desfazer.mock.calls[0][1] as () => void)());
    await waitFor(() => expect(update).toHaveBeenLastCalledWith("a1", "confirmed", false));
    expect(aberta()).toBeNull();
    expect(conferir).toHaveBeenCalledOnce();
  });

  it("o Desfazer volta ao status que o resumo conferiu, não ao do cartão", async () => {
    conferir.mockResolvedValue(resumo({ status: "done" }));
    show({ status: "confirmed" });
    await abre(cancelar(), "Cancelar horário");
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(desfazer).toHaveBeenCalled());
    act(() => (desfazer.mock.calls[0][1] as () => void)());
    await waitFor(() => expect(update).toHaveBeenLastCalledWith("a1", "done", false));
  });

  it("depois de CHANGED, Voltar busca o cartão novo; antes disso a tela fica como está", async () => {
    update.mockResolvedValueOnce({ ok: false, code: "CHANGED" });
    show();
    await abre(cancelar(), "Cancelar horário");
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(conferir).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(ultimoBotao("Cancelar horário")).toBeEnabled());
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(botao("Voltar"));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("Voltar sem mudança não recarrega a página", async () => {
    show();
    await abre(cancelar(), "Cancelar horário");
    fireEvent.click(botao("Voltar"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["sem telefone", { hasPhone: false }],
    ["horário passado", { startsAt: "2020-01-10T17:00:00.000Z" }],
    ["aviso desligado", { cancelNoticeOn: false }],
  ])("%s: sem caixa", async (_n, extra) => {
    conferir.mockResolvedValue(resumo(extra));
    show();
    await abre(cancelar(), "Cancelar horário");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("CHANGED: continua aberta, mostra o aviso e lê de novo", async () => {
    update.mockResolvedValueOnce({ ok: false, code: "CHANGED" });
    show();
    await abre(cancelar(), "Cancelar horário");
    let chega!: (r: unknown) => void;
    conferir.mockReturnValueOnce(new Promise((r) => (chega = r)));
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(conferir).toHaveBeenCalledTimes(2));
    // Carregando: o botão final espera os dados novos
    await waitFor(() => expect(within(tela()).getByRole("status", { name: "Carregando o resumo" })).toBeTruthy());
    expect(ultimoBotao("Cancelar horário")).toBeDisabled();
    await act(async () => chega({ ...resumo(), data: { ...resumo().data, selo: "selo-2" } }));
    expect(within(tela()).getByRole("alert")).toHaveTextContent("Esse horário mudou");
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(update).toHaveBeenLastCalledWith("a1", "cancelled", false, "selo-2"));
  });

  it.each([
    ["devolve falha", () => Promise.resolve({ ok: false, code: "UNKNOWN" }), "Algo deu errado"],
    ["sem internet", () => Promise.reject(new TypeError("Failed to fetch")), "Sem conexão"],
    ["falta cedo", () => Promise.resolve({ ok: false, code: "NO_SHOW_TOO_EARLY" }), "Só dá para marcar falta"],
    ["vaga ocupada", () => Promise.resolve({ ok: false, code: "SLOT_TAKEN" }), "acabou de ser ocupado"],
  ])("leitura falha (%s): Tentar de novo, nada gravado", async (_n, falha, texto) => {
    conferir.mockImplementationOnce(falha);
    show();
    fireEvent.click(cancelar());
    const tentar = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(within(tela()).getByRole("alert")).toHaveTextContent(texto);
    fireEvent.click(tentar);
    await waitFor(() => expect(ultimoBotao("Cancelar horário")).toBeEnabled());
    expect(update).not.toHaveBeenCalled();
  });

  it("sem internet ao confirmar: aviso, botão volta e nada gira para sempre", async () => {
    update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    show();
    await abre(cancelar(), "Cancelar horário");
    passa();
    toca("Cancelar horário");
    await waitFor(() => expect(within(tela()).getByRole("alert")).toHaveTextContent("Sem conexão"));
    expect(ultimoBotao("Cancelar horário")).toBeEnabled();
    expect(botao("Voltar")).toBeEnabled();
  });

  it("resposta que chega depois de fechar é ignorada", async () => {
    let chega!: (r: unknown) => void;
    conferir.mockReturnValueOnce(new Promise((r) => (chega = r)));
    show();
    fireEvent.click(cancelar());
    fireEvent.click(botao("Voltar"));
    await act(async () => chega(resumo({ clientName: "Velha" })));
    conferir.mockReturnValueOnce(new Promise(() => {}));
    fireEvent.click(cancelar());
    expect(screen.queryByText("Velha")).toBeNull();
    expect(ultimoBotao("Cancelar horário")).toBeDisabled();
  });

  it("Concluir e Reabrir não abrem conferência", async () => {
    show(passado);
    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("a1", "done", false));
    act(() => setGlass(false));
    show({ status: "done" });
    fireEvent.click(screen.getByRole("button", { name: "Reabrir horário" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("a1", "confirmed", false));
    expect(conferir).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("aviso do sinal no cartão", () => {
  const payment = { state: "deposit_requested", label: "Sinal pedido", paidCents: 0, remainingCents: 9000, requestedCents: 3000 };

  it.each([
    ["aceita mensagens", false, true],
    ["pediu SAIR", true, false],
  ])("%s", (_n, optedOut, canNotify) => {
    show({ payment, optedOut });
    expect(payCanNotify).toHaveBeenLastCalledWith(canNotify);
  });
});
