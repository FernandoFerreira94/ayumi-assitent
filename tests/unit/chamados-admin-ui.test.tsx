import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const answer = vi.hoisted(() => vi.fn());
vi.mock("@/features/chamados/admin-actions", () => ({ answerTicket: answer, retryTicketMessage: retry }));
const retry = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), problem: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

import type { AdminTicket, AdminTicketDetail } from "@/features/chamados/admin";
import { AdminTickets } from "@/features/chamados/ui/AdminTickets";
import { AdminTicketSheet } from "@/features/chamados/ui/AdminTicketSheet";

// As folhas são vaul; jsdom não tem captura de ponteiro, matchMedia nem scrollIntoView
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000);
const ticket = (o: Partial<AdminTicketDetail> = {}): AdminTicketDetail => ({
  number: 1042,
  title: "Lembrete não está saindo",
  status: "open",
  reason: "bug",
  salonName: "Estúdio da Bia",
  phone: "+5512992180001",
  waitingSince: hoursAgo(3),
  createdAt: hoursAgo(5),
  unsent: false,
  tenantId: "t",
  summary: "Lembrete de hoje não saiu.",
  messages: [{ id: "m1", author: "customer", body: "O lembrete não saiu", createdAt: hoursAgo(3), waStatus: "none" }],
  ...o,
});
const open = (o: Partial<AdminTicketDetail> = {}) =>
  render(<AdminTicketSheet ticket={ticket(o)} closeHref="/admin/suporte" />);
const BUTTONS = ["Resolver e avisar", "Responder", "Pedir informação"];
const button = (name: string) => screen.getByRole("button", { name });
const field = () => screen.getByLabelText("Sua mensagem no chamado #1042");

beforeEach(() => vi.clearAllMocks());

describe("folha do chamado no Admin", () => {
  it("mostra o resumo e a conversa; os três envios ficam desligados sem texto", async () => {
    open();
    expect(screen.getByText("Lembrete de hoje não saiu.")).toBeInTheDocument();
    expect(screen.getByText("O lembrete não saiu")).toBeInTheDocument();
    for (const b of BUTTONS) expect(button(b)).toBeDisabled();
    await userEvent.type(field(), "   ");
    for (const b of BUTTONS) expect(button(b)).toBeDisabled();
    await userEvent.type(field(), "oi");
    for (const b of BUTTONS) expect(button(b)).toBeEnabled();
  });

  it.each([
    ["Resolver e avisar", "resolve"],
    ["Responder", "reply"],
    ["Pedir informação", "ask"],
  ])("%s envia como %s e limpa o campo", async (name, kind) => {
    answer.mockResolvedValue({ ok: true });
    open();
    await userEvent.type(field(), "Já voltou");
    await userEvent.click(button(name));
    expect(answer).toHaveBeenCalledWith({ number: 1042, kind, body: "Já voltou" });
    await waitFor(() => expect(field()).toHaveValue(""));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("se o envio falha, o texto fica", async () => {
    answer.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    open();
    await userEvent.type(field(), "Já voltou");
    await userEvent.click(button("Responder"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(field()).toHaveValue("Já voltou");
    // Sem "Tentar de novo" no aviso: ele reenviaria o texto antigo
    expect(toast.error).toHaveBeenCalledWith("UNKNOWN");
  });

  it("enquanto envia, o campo não aceita edição (o sucesso apagaria o que foi digitado depois)", async () => {
    let done!: (r: { ok: true }) => void;
    answer.mockReturnValue(new Promise((r) => (done = r)));
    open();
    await userEvent.type(field(), "Já voltou");
    await userEvent.click(button("Responder"));
    expect(field()).toHaveAttribute("readonly");
    done({ ok: true });
    await waitFor(() => expect(field()).not.toHaveAttribute("readonly"));
  });

  it("resolvido em outra aba: aviso do Admin e o texto continua à vista, com os envios desligados", async () => {
    answer.mockResolvedValue({ ok: false, code: "TICKET_CLOSED" });
    const { rerender } = open();
    await userEvent.type(field(), "Já voltou");
    await userEvent.click(button("Responder"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.problem).toHaveBeenCalledWith("Esse chamado já foi resolvido.", "A pessoa pode reabrir pelo app.");
    expect(toast.error).not.toHaveBeenCalled();
    rerender(<AdminTicketSheet ticket={ticket({ status: "resolved", waitingSince: null })} closeHref="/admin/suporte" />);
    expect(field()).toHaveValue("Já voltou");
    for (const b of BUTTONS) expect(button(b)).toBeDisabled();
  });

  it("Abrir no WhatsApp só com telefone", () => {
    const { unmount } = open();
    expect(screen.getByRole("link", { name: "Abrir no WhatsApp" })).toHaveAttribute("href", "https://wa.me/5512992180001");
    unmount();
    open({ phone: null });
    expect(screen.queryByRole("link", { name: "Abrir no WhatsApp" })).not.toBeInTheDocument();
  });

  it("resolvido é só leitura", () => {
    open({ status: "resolved", waitingSince: null });
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Responder" })).not.toBeInTheDocument();
  });
});

describe("situação do envio no WhatsApp", () => {
  const sent = (waStatus: AdminTicketDetail["messages"][number]["waStatus"]) => ({
    messages: [{ id: "m2", author: "team" as const, body: "Já voltou", createdAt: hoursAgo(1), waStatus }],
  });

  it.each([
    ["sent", "Enviado no WhatsApp"],
    ["pending", "Na fila do WhatsApp"],
    ["sending", "Na fila do WhatsApp"],
    ["failed", "Falhou no WhatsApp"],
    ["skipped", "A pessoa pediu para parar"],
  ] as const)("%s mostra o selo; só a falha oferece reenviar", (status, label) => {
    open(sent(status));
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar de novo" }) !== null).toBe(status === "failed");
  });

  it("na falha, pede para conferir o WhatsApp antes de reenviar", () => {
    open(sent("failed"));
    expect(screen.getByText("Pode ter saído: confira no WhatsApp antes de reenviar.")).toBeInTheDocument();
  });

  it("sem envio não há selo", () => {
    open(sent("none"));
    expect(screen.queryByText(/WhatsApp$/, { selector: "span" })).not.toBeInTheDocument();
  });

  it("Enviar de novo recoloca na fila e atualiza a tela", async () => {
    retry.mockResolvedValue({ ok: true });
    open(sent("failed"));
    await userEvent.click(button("Enviar de novo"));
    expect(retry).toHaveBeenCalledWith("m2");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Na fila para enviar");
  });

  it("se o reenvio falha, avisa o erro", async () => {
    retry.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    open(sent("failed"));
    await userEvent.click(button("Enviar de novo"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("UNKNOWN"));
  });
});

describe("fila do Admin", () => {
  const show = (tickets: AdminTicket[], tab: "voce" | "cliente" = "voce") =>
    render(<AdminTickets tab={tab} needsTeam={2} tickets={tickets} now={new Date()} />);

  it("abas e linha com título, espera, salão e motivo", () => {
    show([ticket()]);
    expect(screen.getByRole("link", { name: "Precisa de você 2" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Com o cliente" })).toHaveAttribute("href", "/admin/suporte?aba=cliente");
    const row = screen.getByRole("link", { name: /Lembrete não está saindo/ });
    expect(row).toHaveAttribute("href", "/admin/suporte?chamado=1042");
    expect(row).toHaveTextContent("há 3 h");
    expect(row).toHaveTextContent("#1042 · Estúdio da Bia · erro no app");
  });

  it("sem conta mostra o telefone; a aba fica no link", () => {
    show([ticket({ salonName: null, reason: null })], "cliente");
    const row = screen.getByRole("link", { name: /Lembrete/ });
    expect(row).toHaveTextContent("#1042 · (12) 99218-0001 · aberto pelo app");
    expect(row).toHaveAttribute("href", "/admin/suporte?aba=cliente&chamado=1042");
  });

  it.each(["voce", "cliente", "resolvidos"] as const)("aviso que não saiu aparece na linha (%s)", (tab) => {
    const { rerender } = render(<AdminTickets tab={tab} needsTeam={0} tickets={[ticket({ unsent: true })]} now={new Date()} />);
    expect(screen.getByRole("link", { name: /Lembrete/ })).toHaveTextContent("aviso não saiu");
    rerender(<AdminTickets tab={tab} needsTeam={0} tickets={[ticket()]} now={new Date()} />);
    expect(screen.queryByText("aviso não saiu")).not.toBeInTheDocument();
  });

  it("aba vazia diz o que falta", () => {
    show([]);
    expect(screen.getByText("Nenhum chamado esperando você.")).toBeInTheDocument();
  });
});
