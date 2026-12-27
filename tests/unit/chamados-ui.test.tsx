import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/ajustes/suporte" }));
const actions = vi.hoisted(() => ({
  openTicketAction: vi.fn(),
  writeTicketAction: vi.fn(),
  confirmTicketAction: vi.fn(),
  markTicketReadAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/features/chamados/actions", () => actions);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
const unread = vi.hoisted(() => vi.fn());
const waiting = vi.hoisted(() => vi.fn(async (): Promise<{ number: number; title: string } | null> => null));
vi.mock("@/features/chamados/core", () => ({ unreadTickets: unread, waitingTicket: waiting }));
vi.mock("@/db/client", () => ({ withTenant: (_t: string, fn: (tx: object) => unknown) => fn({}) }));
const notices = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []));
vi.mock("@/features/support/core", () => ({ liveNoticesFor: notices }));
vi.mock("@/features/launch/feedback-core", () => ({ needsFeedback: async () => false }));
vi.mock("@/features/launch/FeedbackDialog", () => ({ FeedbackDialog: () => null }));
vi.mock("@/features/support/ui/NoticeCard", () => ({ NoticeCard: ({ title }: { title: string }) => <p>{title}</p> }));
vi.mock("@/features/support/ui/CurtirAviso", () => ({ CurtirAviso: () => null }));
vi.mock("@/features/support/actions", () => ({ dismissPlatformNotice: vi.fn() }));

import { TicketList } from "@/features/chamados/ui/TicketList";
import type { TicketDetail } from "@/features/chamados/core";
import { setGlass } from "@/features/glass/useGlass";
import { PlatformNotices } from "@/features/support/ui/PlatformNotices";

// As folhas são vaul; jsdom não tem captura de ponteiro, matchMedia nem scrollIntoView
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const ticket = (o: Partial<TicketDetail> = {}): TicketDetail => ({
  number: 1042,
  title: "Lembrete não está saindo",
  status: "in_progress",
  unread: 0,
  createdAt: daysAgo(10),
  resolvedAt: null,
  confirmedAt: null,
  checking: false,
  note: null,
  messages: [{ id: "m1", author: "customer", body: "O lembrete não saiu", createdAt: daysAgo(10) }],
  ...o,
});
const resolved = (days: number, o: Partial<TicketDetail> = {}) =>
  ticket({ status: "resolved", resolvedAt: daysAgo(days), ...o });
const show = (p: Partial<Parameters<typeof TicketList>[0]> = {}) =>
  render(<TicketList tickets={[]} open={null} initialText="" {...p} />);

beforeEach(() => vi.clearAllMocks());

describe("lista de chamados", () => {
  it("sem chamado, só o botão: a lista não aparece", () => {
    show();
    expect(screen.getByRole("button", { name: "Abrir chamado" })).toBeInTheDocument();
    expect(screen.queryByText("Seus chamados")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver concluídos" })).not.toBeInTheDocument();
  });

  it("concluídos ficam atrás de Ver concluídos", async () => {
    show({ tickets: [ticket(), resolved(2, { number: 1001, title: "Antigo" })] });
    expect(screen.getByRole("link", { name: /Lembrete não está saindo/ })).toHaveAttribute(
      "href",
      "/ajustes/suporte?chamado=1042",
    );
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver concluídos" }));
    expect(screen.getByRole("link", { name: /Antigo/ })).toBeInTheDocument();
  });

  it("resolvido com novidade já aparece, sem tocar em Ver concluídos", async () => {
    show({ tickets: [resolved(1, { unread: 1 }), resolved(5, { number: 1001, title: "Antigo" })] });
    expect(screen.getByRole("link", { name: /Lembrete/ })).toHaveTextContent("Novidade");
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver concluídos" }));
    expect(screen.getByRole("link", { name: /Antigo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver concluídos" })).not.toBeInTheDocument();
  });

  it("marca o chamado com novidade e diz quando falta resposta", () => {
    show({ tickets: [ticket({ unread: 1 }), ticket({ number: 1038, title: "Trocar e-mail", status: "waiting" })] });
    expect(screen.getByRole("link", { name: /Lembrete/ })).toHaveTextContent("Novidade");
    const other = screen.getByRole("link", { name: /Trocar e-mail/ });
    expect(other).not.toHaveTextContent("Novidade");
    expect(other).toHaveTextContent("Esperando você");
    expect(other).toHaveTextContent("Falta uma resposta sua para a gente seguir.");
  });

  it("chamado em check pede para contar se deu certo, sem dizer que falta resposta", () => {
    show({ tickets: [ticket({ status: "waiting", checking: true })] });
    const link = screen.getByRole("link", { name: /Lembrete/ });
    expect(link).toHaveTextContent("Conta pra gente se deu certo");
    expect(link).not.toHaveTextContent("Falta uma resposta sua");
  });

  it("?texto= abre a folha nova já preenchida e, ao enviar, vai para o chamado criado", async () => {
    actions.openTicketAction.mockResolvedValueOnce({ ok: true, data: { number: 1050 } });
    show({ initialText: "Procurei por nota e não achei. " });
    const field = screen.getByLabelText("Conte o que aconteceu ou o que você precisa");
    expect(field).toHaveValue("Procurei por nota e não achei. ");
    await userEvent.click(screen.getByRole("button", { name: "Enviar chamado" }));
    expect(actions.openTicketAction).toHaveBeenCalledWith("Procurei por nota e não achei.");
    expect(router.replace).toHaveBeenCalledWith("/ajustes/suporte?chamado=1050", { scroll: false });
    expect(toast.success.mock.calls[0]![0]).toBe("Chamado #1050 aberto");
  });
});

describe("folha do chamado", () => {
  it("em aberto: conversa, campo para escrever e nada de Deu certo", () => {
    show({ tickets: [ticket()], open: ticket() });
    expect(screen.getByText("O lembrete não saiu")).toBeInTheDocument();
    expect(screen.getByLabelText("Mensagem no chamado #1042")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deu certo" })).not.toBeInTheDocument();
  });

  it("concluído há menos de 7 dias: só Ainda preciso de ajuda, que abre o campo", async () => {
    show({ open: resolved(6) });
    expect(screen.queryByRole("button", { name: "Deu certo" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mensagem no chamado #1042")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ainda preciso de ajuda" }));
    expect(screen.getByLabelText("Mensagem no chamado #1042")).toBeInTheDocument();
  });

  it("concluído: situação, título e a nota acima da conversa", () => {
    show({ open: resolved(1, { note: "Já voltou a sair" }) });
    expect(screen.getByText("Chamado #1042 · Concluído")).toBeInTheDocument();
    const title = screen.getByRole("heading", { name: "Chamado concluído" });
    const note = screen.getByText("Já voltou a sair");
    const chat = screen.getByText("O lembrete não saiu");
    expect(title.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(note.compareDocumentPosition(chat)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("concluído sem nota (encerrado sozinho): sem o quadro", () => {
    show({ open: resolved(1) });
    expect(screen.queryByRole("heading", { name: "Chamado concluído" })).not.toBeInTheDocument();
  });

  it("esperando o 'deu certo': os dois botões, sem a frase de falta resposta", async () => {
    actions.confirmTicketAction.mockResolvedValueOnce({ ok: true });
    show({ open: ticket({ status: "waiting", checking: true }) });
    expect(screen.queryByText("Falta uma resposta sua para a gente seguir.")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mensagem no chamado #1042")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Deu certo" }));
    expect(actions.confirmTicketAction).toHaveBeenCalledWith(1042);
    await userEvent.click(screen.getByRole("button", { name: "Ainda preciso de ajuda" }));
    expect(screen.getByLabelText("Mensagem no chamado #1042")).toBeInTheDocument();
  });

  it("esperando uma informação: campo para escrever e a frase, sem Deu certo", () => {
    show({ open: ticket({ status: "waiting" }) });
    expect(screen.getByText("Falta uma resposta sua para a gente seguir.")).toBeInTheDocument();
    expect(screen.getByLabelText("Mensagem no chamado #1042")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deu certo" })).not.toBeInTheDocument();
  });

  it.each([
    ["há mais de 7 dias", resolved(8, { note: "Feito" })],
    ["já confirmado", resolved(1, { confirmedAt: daysAgo(0) })],
  ])("resolvido %s: só leitura, com Abrir chamado", async (_name, open) => {
    show({ open });
    expect(screen.queryByRole("button", { name: "Deu certo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ainda preciso de ajuda" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mensagem no chamado #1042")).not.toBeInTheDocument();
    // A folha é modal: o botão de trás fica escondido, sobra o dela
    await userEvent.click(screen.getByRole("button", { name: "Abrir chamado" }));
    expect(screen.getByLabelText("Conte o que aconteceu ou o que você precisa")).toBeInTheDocument();
  });

  it("com novidade, marca como lido ao abrir", () => {
    show({ open: ticket({ unread: 2 }) });
    expect(actions.markTicketReadAction).toHaveBeenCalledWith(1042);
  });
});

describe("cartão do Painel", () => {
  const card = async (count: number, latest: number | null) => {
    unread.mockResolvedValueOnce({ count, latest });
    render(<>{await PlatformNotices({ tenantId: "t", userId: "u", role: "reception" })}</>);
  };

  it("leva ao chamado com novidade, pelo recorte do papel", async () => {
    await card(1, 1042);
    expect(screen.getByRole("link", { name: /Novidade no chamado #1042/ })).toHaveAttribute(
      "href",
      "/ajustes/suporte?chamado=1042",
    );
    expect(unread).toHaveBeenCalledWith({}, { userId: "u", role: "reception" }, undefined);
  });

  it("sem novidade não aparece", async () => {
    await card(0, null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe.each([
  ["sem vidro", false],
  ["com vidro", true],
])("alerta de resposta no Painel, %s", (_name, glass) => {
  const important = { id: "a1", title: "Manutenção hoje", body: "Das 23h às 23h30.", tone: "important", liked: false };
  const panel = async (latest: number | null, list: unknown[] = []) => {
    setGlass(glass);
    // Como a consulta: o chamado excluído não entra
    unread.mockImplementationOnce(async (_tx, _viewer, except) =>
      latest && latest !== except ? { count: 1, latest } : { count: 0, latest: null },
    );
    waiting.mockResolvedValueOnce({ number: 1042, title: "Lembrete não está saindo" });
    notices.mockResolvedValueOnce(list);
    render(<>{await PlatformNotices({ tenantId: "t", userId: "u", role: "professional" })}</>);
  };
  afterEach(() => setGlass(false));

  it("mostra o chamado com Responder, sem fechar, antes dos avisos importantes", async () => {
    await panel(null, [important]);
    const title = screen.getByText("A equipe espera sua resposta");
    expect(screen.getByText("Chamado #1042: Lembrete não está saindo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Responder" })).toHaveAttribute("href", "/ajustes/suporte?chamado=1042");
    expect(waiting).toHaveBeenCalledWith({}, { userId: "u", role: "professional" });
    expect(screen.queryByRole("button", { name: /Fechar aviso: (A equipe|Lembrete)/ })).not.toBeInTheDocument();
    // Fechada, a pilha em vidro mostra só o primeiro cartão: é o alerta
    if (!glass) expect(title.compareDocumentPosition(screen.getByText(/Manutenção hoje/))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    else expect(screen.queryByText(/Manutenção hoje/)).not.toBeInTheDocument();
  });

  it("novidade do mesmo chamado não vira segundo cartão", async () => {
    await panel(1042);
    expect(screen.queryByText(/Novidade no chamado/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("novidade de outro chamado vira um cartão à parte", async () => {
    await panel(1038);
    // O chamado do alerta sai da conta: senão a novidade dele esconderia a dos outros
    expect(unread).toHaveBeenCalledWith({}, { userId: "u", role: "professional" }, 1042);
    if (glass) await userEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(screen.getByRole("link", { name: /Novidade no chamado #1038/ })).toBeInTheDocument();
  });
});
