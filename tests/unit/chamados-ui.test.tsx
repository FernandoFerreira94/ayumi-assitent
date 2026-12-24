import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/features/chamados/core", () => ({ unreadTickets: unread }));
vi.mock("@/db/client", () => ({ withTenant: (_t: string, fn: (tx: object) => unknown) => fn({}) }));
vi.mock("@/features/support/core", () => ({ liveNoticesFor: async () => [] }));
vi.mock("@/features/launch/feedback-core", () => ({ needsFeedback: async () => false }));
vi.mock("@/features/launch/FeedbackDialog", () => ({ FeedbackDialog: () => null }));
vi.mock("@/features/support/ui/NoticeCard", () => ({ NoticeCard: () => null }));

import { TicketList } from "@/features/chamados/ui/TicketList";
import type { TicketDetail } from "@/features/chamados/core";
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
    expect(screen.queryByRole("button", { name: "Ver resolvidos" })).not.toBeInTheDocument();
  });

  it("resolvidos ficam atrás de Ver resolvidos", async () => {
    show({ tickets: [ticket(), resolved(2, { number: 1001, title: "Antigo" })] });
    expect(screen.getByRole("link", { name: /Lembrete não está saindo/ })).toHaveAttribute(
      "href",
      "/ajustes/suporte?chamado=1042",
    );
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver resolvidos" }));
    expect(screen.getByRole("link", { name: /Antigo/ })).toBeInTheDocument();
  });

  it("resolvido com novidade já aparece, sem tocar em Ver resolvidos", async () => {
    show({ tickets: [resolved(1, { unread: 1 }), resolved(5, { number: 1001, title: "Antigo" })] });
    expect(screen.getByRole("link", { name: /Lembrete/ })).toHaveTextContent("Novidade");
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver resolvidos" }));
    expect(screen.getByRole("link", { name: /Antigo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver resolvidos" })).not.toBeInTheDocument();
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

  it("resolvido há menos de 7 dias: confirma ou abre o campo para pedir mais ajuda", async () => {
    actions.confirmTicketAction.mockResolvedValueOnce({ ok: true });
    show({ open: resolved(6) });
    expect(screen.queryByLabelText("Mensagem no chamado #1042")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ainda preciso de ajuda" }));
    expect(screen.getByLabelText("Mensagem no chamado #1042")).toBeInTheDocument();
  });

  it("Deu certo confirma o chamado", async () => {
    actions.confirmTicketAction.mockResolvedValueOnce({ ok: true });
    show({ open: resolved(1) });
    await userEvent.click(screen.getByRole("button", { name: "Deu certo" }));
    expect(actions.confirmTicketAction).toHaveBeenCalledWith(1042);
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
    ["há mais de 7 dias", resolved(8)],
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
    expect(unread).toHaveBeenCalledWith({}, { userId: "u", role: "reception" });
  });

  it("sem novidade não aparece", async () => {
    await card(0, null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
