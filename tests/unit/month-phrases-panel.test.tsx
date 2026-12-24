import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoticeMonth } from "@/features/owner-notices/months";

const actions = vi.hoisted(() => ({
  approveMonthAction: vi.fn(async () => ({ ok: true, data: undefined })),
  savePhraseAction: vi.fn(async () => ({ ok: true, data: undefined })),
  regenerateMonthAction: vi.fn(async (): Promise<unknown> => ({ ok: true, data: undefined })),
}));
vi.mock("@/features/owner-notices/month-actions", () => actions);
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { MonthPhrasesPanel } = await import("@/features/admin/ui/MonthPhrasesPanel");

const draft: NoticeMonth = {
  month: "2027-01",
  status: "draft",
  running: false,
  generations: 1,
  approvedAt: null,
  phrases: { banks: { opener: ["Que o dia seja leve."] }, greetings: {} },
};
const show = (data: NoticeMonth | null, extra: { canGenerateFirst?: boolean } = {}) =>
  render(
    <MonthPhrasesPanel
      month="2027-01"
      data={data}
      dates={[{ date: "2027-01-01", name: "Ano Novo" }]}
      canGenerateFirst={false}
      emptyText="As frases de janeiro são geradas a partir do dia 20."
      {...extra}
    />,
  );

describe("MonthPhrasesPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sem frases mostra quando serão geradas, sem botão de aprovar", () => {
    show(null);
    expect(screen.getByText("As frases de janeiro são geradas a partir do dia 20.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Aprovar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
  });

  it("a partir do dia 20 deixa gerar o primeiro mês à mão", async () => {
    show(null, { canGenerateFirst: true });
    fireEvent.click(screen.getByRole("button", { name: "Gerar as frases de janeiro" }));
    await waitFor(() => expect(actions.regenerateMonthAction).toHaveBeenCalledWith({ month: "2027-01" }));
  });

  it("rascunho espera o dono, avisa o grupo curto e aprova", async () => {
    show(draft);
    expect(screen.getByText("Esperando você")).toBeInTheDocument();
    expect(screen.getAllByText("Com poucas frases, este grupo usa as fixas.").length).toBeGreaterThan(0);
    expect(screen.getByText("Ano Novo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar o mês" }));
    await waitFor(() => expect(actions.approveMonthAction).toHaveBeenCalledWith({ month: "2027-01" }));
  });

  it("aprovado não oferece aprovar", () => {
    show({ ...draft, status: "approved", approvedAt: new Date("2026-12-21T12:00:00Z") });
    expect(screen.getByText("Aprovado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar o mês" })).not.toBeInTheDocument();
  });

  it("frase recusada mostra o motivo junto do campo e não salva", () => {
    show(draft);
    fireEvent.click(screen.getByRole("button", { name: "Editar: Que o dia seja leve." }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ganhe R$ hoje" } });
    expect(screen.getByText("Não pode falar de dinheiro.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar frase" })).toBeDisabled();
  });

  it("salva mandando o texto que estava na tela como esperado", async () => {
    show(draft);
    fireEvent.click(screen.getByRole("button", { name: "Editar: Que o dia seja leve." }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bom trabalho hoje!" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar frase" }));
    await waitFor(() =>
      expect(actions.savePhraseAction).toHaveBeenCalledWith({
        month: "2027-01",
        group: "opener",
        index: 0,
        expected: "Que o dia seja leve.",
        text: "Bom trabalho hoje!",
      }),
    );
  });

  it("gerar de novo avisa o que muda e, se falhar, a tela diz", async () => {
    actions.regenerateMonthAction.mockResolvedValueOnce({ ok: false, code: "NOTICE_GENERATE_FAILED" });
    show(draft);
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo" }));
    expect(screen.getByText(/Restam 2 gerações/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sim, trocar as frases" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A IA não respondeu agora.");
  });

  it("gerando há pouco não oferece nada; na terceira geração não dá para gerar de novo", () => {
    const { unmount } = show({ ...draft, status: "generating", running: true });
    expect(screen.getByText("Gerando")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar|Aprovar/ })).not.toBeInTheDocument();
    unmount();
    show({ ...draft, generations: 3 });
    expect(screen.queryByRole("button", { name: "Gerar de novo" })).not.toBeInTheDocument();
    expect(screen.getByText("As 3 gerações deste mês já foram usadas.")).toBeInTheDocument();
  });
});
