import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const answer = vi.hoisted(() => vi.fn());
const retry = vi.hoisted(() => vi.fn());
const approve = vi.hoisted(() => vi.fn());
const reject = vi.hoisted(() => vi.fn());
vi.mock("@/features/chamados/admin-actions", () => ({
  answerTicket: answer,
  retryTicketMessage: retry,
  approveSuggestionAction: approve,
  rejectSuggestionAction: reject,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), problem: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

import type { AdminTicket, AdminTicketDetail } from "@/features/chamados/admin";
import type { Suggestion } from "@/features/chamados/agente/runs";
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
  suggestion: null,
  inApp: true,
  messages: [{ id: "m1", author: "customer", body: "O lembrete não saiu", createdAt: hoursAgo(3), waStatus: "none" }],
  ...o,
});
const open = (o: Partial<AdminTicketDetail> = {}) =>
  render(<AdminTicketSheet ticket={ticket(o)} closeHref="/admin/suporte" />);
const BUTTONS = ["Responder", "Pedir informação"];
const button = (name: string) => screen.getByRole("button", { name });
const field = () => screen.getByLabelText("Sua mensagem no chamado #1042");

beforeEach(() => vi.clearAllMocks());

describe("folha do chamado no Admin", () => {
  it("mostra o resumo e a conversa; os envios ficam desligados sem texto, mas concluir não", async () => {
    open();
    expect(screen.getByText("Lembrete de hoje não saiu.")).toBeInTheDocument();
    expect(screen.getByText("O lembrete não saiu")).toBeInTheDocument();
    for (const b of BUTTONS) expect(button(b)).toBeDisabled();
    expect(button("Concluir chamado")).toBeEnabled();
    await userEvent.type(field(), "   ");
    for (const b of BUTTONS) expect(button(b)).toBeDisabled();
    await userEvent.type(field(), "oi");
    for (const b of BUTTONS) expect(button(b)).toBeEnabled();
  });

  it.each([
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
    expect(toast.problem).toHaveBeenCalledWith("Esse chamado já foi concluído", "A pessoa pode reabrir pelo app.");
    expect(toast.error).not.toHaveBeenCalled();
    rerender(<AdminTicketSheet ticket={ticket({ status: "resolved", waitingSince: null })} closeHref="/admin/suporte" />);
    expect(field()).toHaveValue("Já voltou");
    for (const b of [...BUTTONS, "Concluir chamado"]) expect(button(b)).toBeDisabled();
  });

  it("Abrir no WhatsApp só com telefone e para quem não responde no sistema", () => {
    const { unmount } = open({ inApp: false });
    expect(screen.getByRole("link", { name: "Abrir no WhatsApp" })).toHaveAttribute("href", "https://wa.me/5512992180001");
    unmount();
    const inApp = open();
    expect(screen.queryByRole("link", { name: "Abrir no WhatsApp" })).not.toBeInTheDocument();
    inApp.unmount();
    open({ inApp: false, phone: null });
    expect(screen.queryByRole("link", { name: "Abrir no WhatsApp" })).not.toBeInTheDocument();
  });

  it.each([
    ["no sistema", {}, "Ela lê e responde no sistema. No WhatsApp vai só o aviso."],
    ["no sistema, sem telefone", { phone: null }, "Ela lê e responde no sistema."],
    ["sem acesso", { inApp: false }, "Sem acesso ao sistema: vai pelo WhatsApp."],
  ] as const)("ajuda sob o campo: %s", (_name, o, help) => {
    open(o);
    expect(screen.getByText(help)).toBeInTheDocument();
  });

  it("resolvido é só leitura", () => {
    open({ status: "resolved", waitingSince: null });
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Responder" })).not.toBeInTheDocument();
  });
});

describe("concluir chamado", () => {
  const note = () => screen.getByLabelText("Nota de conclusão");
  const noteHelp = "A nota fica no chamado e a pessoa consegue ler.";

  it("troca o formulário pela nota, com o foco nela; Concluir só com texto", async () => {
    open();
    await userEvent.click(button("Concluir chamado"));
    expect(screen.getByRole("heading", { name: "Concluir chamado #1042" })).toBeInTheDocument();
    expect(note()).toHaveFocus();
    expect(screen.getByText(noteHelp)).toBeInTheDocument();
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).not.toBeInTheDocument();
    for (const b of [...BUTTONS, "Concluir chamado"]) expect(screen.queryByRole("button", { name: b })).not.toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(button("Concluir")).toBeDisabled();
    await userEvent.type(note(), "  ");
    expect(button("Concluir")).toBeDisabled();
    await userEvent.type(note(), "ok");
    expect(button("Concluir")).toBeEnabled();
    for (const b of ["Concluir", "Voltar"]) expect(button(b).className).toMatch(/\bmin-h-1[12]\b/);
  });

  it("Voltar traz o texto da resposta e devolve o foco ao botão", async () => {
    open();
    await userEvent.type(field(), "Já voltou");
    await userEvent.click(button("Concluir chamado"));
    await userEvent.click(button("Voltar"));
    expect(field()).toHaveValue("Já voltou");
    expect(button("Concluir chamado")).toHaveFocus();
    expect(answer).not.toHaveBeenCalled();
  });

  it("Concluir envia a nota como resolve", async () => {
    answer.mockResolvedValue({ ok: true });
    open();
    await userEvent.click(button("Concluir chamado"));
    await userEvent.type(note(), "Reconectamos o WhatsApp.");
    await userEvent.click(button("Concluir"));
    expect(answer).toHaveBeenCalledWith({ number: 1042, kind: "resolve", body: "Reconectamos o WhatsApp." });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Chamado concluído"));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("se falha, a nota fica no campo", async () => {
    answer.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    open();
    await userEvent.click(button("Concluir chamado"));
    await userEvent.type(note(), "Reconectamos.");
    await userEvent.click(button("Concluir"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("UNKNOWN"));
    expect(note()).toHaveValue("Reconectamos.");
  });

  it("concluído em outra aba: a nota continua à vista, sem enviar de novo", async () => {
    answer.mockResolvedValue({ ok: false, code: "TICKET_CLOSED" });
    const { rerender } = open();
    await userEvent.click(button("Concluir chamado"));
    await userEvent.type(note(), "Reconectamos.");
    await userEvent.click(button("Concluir"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    rerender(<AdminTicketSheet ticket={ticket({ status: "resolved", waitingSince: null })} closeHref="/admin/suporte" />);
    expect(note()).toHaveValue("Reconectamos.");
    expect(button("Concluir")).toBeDisabled();
  });

  it("disponível também com uma sugestão pronta na tela", async () => {
    open({
      suggestion: {
        id: "run-1",
        status: "done",
        stale: false,
        runs: 1,
        result: "resolvido",
        cause: "O WhatsApp caiu.",
        lines: [],
        failingSalons: 0,
        fix: null,
        draft: "Reconecte o WhatsApp.",
        decision: "waiting",
      },
    });
    expect(button("Responder de outro jeito")).toBeInTheDocument();
    expect(button("Concluir chamado")).toBeEnabled();
    await userEvent.click(button("Concluir chamado"));
    expect(note()).toHaveFocus();
    await userEvent.click(button("Voltar"));
    expect(button("Concluir chamado")).toHaveFocus();
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).not.toBeInTheDocument();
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

  it("Concluídos vazia", () => {
    render(<AdminTickets tab="resolvidos" needsTeam={0} tickets={[]} now={new Date()} />);
    expect(screen.getByText("Nenhum chamado concluído ainda.")).toBeInTheDocument();
  });

  it("aba vazia diz o que falta", () => {
    show([]);
    expect(screen.getByText("Nenhum chamado esperando você.")).toBeInTheDocument();
  });
});

describe("sugestão da Bubbly", () => {
  const suggestion = (o: Partial<Suggestion> = {}): Suggestion => ({
    id: "run-1",
    status: "done",
    stale: false,
    runs: 1,
    result: "resolvido",
    cause: "O WhatsApp do estabelecimento caiu.",
    lines: ["WhatsApp do salão: desconectado.", "Google Agenda: não conectada."],
    failingSalons: 0,
    fix: null,
    draft: "Reconecte o WhatsApp em Ajustes.",
    decision: "waiting",
    ...o,
  });
  const show = (o: Partial<Suggestion> = {}, t: Partial<AdminTicketDetail> = {}) =>
    open({ ...t, suggestion: suggestion(o) });
  const sheet = (s: Suggestion | null, t: Partial<AdminTicketDetail> = {}) => (
    <AdminTicketSheet ticket={ticket({ ...t, suggestion: s })} closeHref="/admin/suporte" />
  );
  const draft = () => screen.getByLabelText("Resposta sugerida");
  const noActions = () => {
    for (const name of ["Aprovar e enviar", "Enviar com a minha edição", "Descartar"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "Responder de outro jeito" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).toBeInTheDocument();
  };

  it("sem investigação não há cartão", () => {
    open();
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
  });

  it("investigando", () => {
    show({ status: "running", result: null, decision: null, draft: null });
    expect(screen.getByText("A Bubbly está investigando…")).toBeInTheDocument();
    noActions();
  });

  it("falhou", () => {
    show({ status: "failed", result: null, decision: null, draft: null });
    expect(screen.getByText("Não consegui investigar. Responda por aqui.")).toBeInTheDocument();
    noActions();
  });

  it("vencida com menos de 3 investigações: pode vir outra", () => {
    show({ stale: true, runs: 2 });
    expect(screen.getByText("A pessoa escreveu de novo. Uma nova sugestão pode aparecer aqui.")).toBeInTheDocument();
    noActions();
  });

  it.each([
    ["com 3 investigações", { stale: true, runs: 3 }, {}],
    ["com o chamado fora de aberto", { stale: true, runs: 1 }, { status: "in_progress" as const }],
  ])("vencida %s: responda por aqui", (_name, s, t) => {
    show(s, t);
    expect(screen.getByText("A pessoa escreveu de novo. Responda por aqui.")).toBeInTheDocument();
    noActions();
  });

  it("assunto só da equipe: causa e conferências, sem botões", () => {
    show({ result: "so_equipe", draft: null });
    expect(screen.getByText("O WhatsApp do estabelecimento caiu.")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp do salão: desconectado.")).toBeVisible();
    expect(screen.getByText("Este assunto é com você.")).toBeInTheDocument();
    noActions();
  });

  it("pronta: causa, conferências, campo e os dois botões; o envio manual fica recolhido", async () => {
    show();
    expect(screen.getByText("Sugestão da Bubbly")).toBeInTheDocument();
    expect(screen.getByText("O WhatsApp do estabelecimento caiu.")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp do salão: desconectado.")).toBeInTheDocument();
    expect(draft()).toHaveValue("Reconecte o WhatsApp em Ajustes.");
    expect(button("Aprovar e enviar")).toBeEnabled();
    expect(button("Descartar")).toBeEnabled();
    expect(screen.getByText('O envio termina com "Deu certo por aí?".')).toBeInTheDocument();
    expect(screen.queryByLabelText("Sua mensagem no chamado #1042")).not.toBeInTheDocument();
    await userEvent.click(button("Responder de outro jeito"));
    expect(field()).toBeInTheDocument();
  });

  it("decidida não aparece", () => {
    show({ decision: "approved" });
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
    expect(field()).toBeInTheDocument();
  });

  it("chamado resolvido não oferece a sugestão", () => {
    show({}, { status: "resolved", waitingSince: null });
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
  });

  it.each([
    ["reenviar_confirmacoes", "Vai mandar de novo as confirmações que falharam"],
    ["link_senha", "Vai mandar à dona o link para criar uma senha nova"],
  ] as const)("conserto %s", (fix, text) => {
    show({ fix });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each([
    ["defeito", 3, true],
    ["defeito", 2, false],
    ["resolvido", 5, false],
  ] as const)("%s com %i salões com falha", (result, failingSalons, shown) => {
    show({ result, failingSalons });
    const line = screen.queryByText(`Outros ${failingSalons} salões também tiveram falhas nas últimas 24 h`);
    expect(line !== null).toBe(shown);
  });

  it.each(["defeito", "falta_dado"] as const)("%s não promete o 'Deu certo por aí?'", (result) => {
    show({ result });
    expect(screen.queryByText(/Deu certo por aí/)).not.toBeInTheDocument();
  });

  it("sem resposta sugerida: o campo é dele, vazio, e o botão é só Enviar", async () => {
    approve.mockResolvedValue({ ok: true });
    show({ result: "nada_errado", draft: null });
    expect(screen.queryByLabelText("Resposta sugerida")).not.toBeInTheDocument();
    const own = screen.getByLabelText("Sua resposta");
    expect(own).toHaveValue("");
    expect(button("Enviar")).toBeDisabled();
    await userEvent.type(own, "Está tudo certo por aqui.");
    expect(screen.queryByRole("button", { name: "Enviar com a minha edição" })).not.toBeInTheDocument();
    await userEvent.click(button("Enviar"));
    expect(approve).toHaveBeenCalledWith({ runId: "run-1", body: "Está tudo certo por aqui." });
  });

  const EDITED = "Reconecte o WhatsApp em Ajustes. Obrigada!";
  const next = () => suggestion({ id: "run-2", runs: 2, cause: "O lembrete está desligado.", draft: "Ligue o lembrete." });
  const kept = () => screen.queryByLabelText("O que você escreveu");

  it("investigação nova: o campo traz a resposta dela e a edição antiga fica à parte", async () => {
    approve.mockResolvedValue({ ok: true });
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    rerender(sheet(next()));
    expect(draft()).toHaveValue("Ligue o lembrete.");
    expect(kept()).toHaveValue(EDITED);
    // Mexer na resposta nova não apaga a antiga
    await userEvent.type(draft(), "!");
    expect(kept()).toHaveValue(EDITED);
    await userEvent.clear(draft());
    await userEvent.type(draft(), "Ligue o lembrete.");
    expect(kept()).toHaveValue(EDITED);
    await userEvent.click(button("Aprovar e enviar"));
    expect(approve).toHaveBeenCalledWith({ runId: "run-2", body: "Ligue o lembrete." });
  });

  it("respondido por fora depois de editar: o cartão some", async () => {
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    rerender(sheet(suggestion({ decision: "manual" }), { status: "in_progress" }));
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
  });

  it("conserto recusado e depois resposta por fora: o cartão some", async () => {
    approve.mockResolvedValue({ ok: false, code: "FIX_UNAVAILABLE" });
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    await userEvent.click(button("Enviar com a minha edição"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    rerender(sheet(suggestion({ decision: "manual" }), { status: "in_progress" }));
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
  });

  it("decidida em outro lugar, descoberta pela recusa: o texto fica para copiar", async () => {
    approve.mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    await userEvent.click(button("Enviar com a minha edição"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    rerender(sheet(suggestion({ decision: "rejected" })));
    expect(kept()).toHaveValue(EDITED);
  });

  it("o campo cresce com o texto mesmo sem field-sizing (iOS antigo)", () => {
    const { rerender } = show({ draft: "a".repeat(900) });
    expect(Number(draft().getAttribute("rows"))).toBeGreaterThanOrEqual(30);
    rerender(sheet(suggestion({ id: "run-2", draft: "a\nb\nc\nd\ne\nf" })));
    expect(draft()).toHaveAttribute("rows", "6");
    rerender(sheet(suggestion({ id: "run-3", draft: "Oi" })));
    expect(draft()).toHaveAttribute("rows", "4");
  });

  it("aprovar como está envia o texto, atualiza e fecha o cartão", async () => {
    approve.mockResolvedValue({ ok: true });
    show();
    await userEvent.click(button("Aprovar e enviar"));
    expect(approve).toHaveBeenCalledWith({ runId: "run-1", body: "Reconecte o WhatsApp em Ajustes." });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Resposta enviada");
    // Antes de a tela nova chegar, não dá para enviar de novo
    expect(screen.queryByRole("button", { name: "Aprovar e enviar" })).not.toBeInTheDocument();
  });

  it("editado: o botão muda e envia a edição", async () => {
    approve.mockResolvedValue({ ok: true });
    show();
    await userEvent.type(draft(), " Obrigada!");
    expect(screen.queryByRole("button", { name: "Aprovar e enviar" })).not.toBeInTheDocument();
    await userEvent.click(button("Enviar com a minha edição"));
    expect(approve).toHaveBeenCalledWith({ runId: "run-1", body: "Reconecte o WhatsApp em Ajustes. Obrigada!" });
  });

  it("descartar", async () => {
    reject.mockResolvedValue({ ok: true });
    show();
    await userEvent.click(button("Descartar"));
    expect(reject).toHaveBeenCalledWith("run-1");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Sugestão descartada");
    expect(screen.queryByText("Sugestão da Bubbly")).not.toBeInTheDocument();
  });

  it("durante o envio os dois botões ficam desativados e o campo não muda", async () => {
    let done!: (r: { ok: true }) => void;
    approve.mockReturnValue(new Promise((r) => (done = r)));
    show();
    await userEvent.click(button("Aprovar e enviar"));
    expect(button("Aprovar e enviar")).toBeDisabled();
    expect(button("Descartar")).toBeDisabled();
    expect(draft()).toHaveAttribute("readonly");
    await userEvent.click(button("Aprovar e enviar"));
    expect(approve).toHaveBeenCalledTimes(1);
    done({ ok: true });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it.each(["SUGGESTION_STALE", "FIX_UNAVAILABLE", "NOT_FOUND"])(
    "recusa %s: mostra o erro, atualiza a tela e mantém o texto editado",
    async (code) => {
      approve.mockResolvedValue({ ok: false, code });
      show();
      await userEvent.type(draft(), " Obrigada!");
      await userEvent.click(button("Enviar com a minha edição"));
      await waitFor(() => expect(router.refresh).toHaveBeenCalled());
      expect(toast.error).toHaveBeenCalledWith(code);
      expect(draft()).toHaveValue("Reconecte o WhatsApp em Ajustes. Obrigada!");
    },
  );

  it("recusa TICKET_CLOSED usa o aviso do Admin e o texto fica à vista depois de atualizar", async () => {
    approve.mockResolvedValue({ ok: false, code: "TICKET_CLOSED" });
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    await userEvent.click(button("Enviar com a minha edição"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.problem).toHaveBeenCalledWith("Esse chamado já foi concluído", "A pessoa pode reabrir pelo app.");
    rerender(sheet(suggestion(), { status: "resolved", waitingSince: null }));
    expect(screen.getByLabelText("O que você escreveu")).toHaveValue("Reconecte o WhatsApp em Ajustes. Obrigada!");
    expect(screen.queryByRole("button", { name: "Enviar com a minha edição" })).not.toBeInTheDocument();
  });

  it("venceu depois da recusa: o texto editado continua, sem botões", async () => {
    approve.mockResolvedValue({ ok: false, code: "SUGGESTION_STALE" });
    const { rerender } = show();
    await userEvent.type(draft(), " Obrigada!");
    await userEvent.click(button("Enviar com a minha edição"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    rerender(sheet(suggestion({ stale: true })));
    expect(screen.getByLabelText("O que você escreveu")).toHaveValue("Reconecte o WhatsApp em Ajustes. Obrigada!");
    expect(screen.queryByRole("button", { name: "Enviar com a minha edição" })).not.toBeInTheDocument();
  });

  it("falha de rede no descarte avisa e não atualiza", async () => {
    reject.mockRejectedValue(new Error("offline"));
    show();
    await userEvent.click(button("Descartar"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("NETWORK"));
    expect(router.refresh).not.toHaveBeenCalled();
    expect(button("Descartar")).toBeEnabled();
  });

  it("o que já foi escrito no envio manual não some quando chega uma sugestão", async () => {
    const { rerender } = open();
    await userEvent.type(field(), "Já voltou");
    rerender(sheet(suggestion()));
    expect(field()).toHaveValue("Já voltou");
  });

  it("alvos de toque com pelo menos 44 px", () => {
    show();
    for (const name of ["Aprovar e enviar", "Descartar", "Responder de outro jeito"]) {
      expect(button(name).className).toMatch(/\bmin-h-1[12]\b/);
    }
    expect(screen.getByText("O que foi conferido").className).toMatch(/\bmin-h-11\b/);
  });
});
