import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartaoDaConversa } from "@/features/conversa/cartoes";
import type { Msg } from "@/features/conversa/store";
import type { Cartao } from "@/features/conversa/tipos";

const m = vi.hoisted(() => ({ criar: vi.fn(), despesa: vi.fn(), cliente: vi.fn(), enviar: vi.fn(), marcar: vi.fn(), comentar: vi.fn(), ultimas: vi.fn(), memoria: { campos: {} } as Record<string, unknown> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/appointments/actions", () => ({ createAppointment: m.criar }));
vi.mock("@/features/finance/actions", () => ({ createExpense: m.despesa }));
vi.mock("@/features/clients/actions", () => ({ createClient: m.cliente }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: m.ultimas }));
vi.mock("@/components/nav/AppMenu", () => ({ initials: (s: string) => s.slice(0, 2) }));
vi.mock("@/features/conversa/store", () => ({ enviar: m.enviar, marcar: m.marcar, comentar: m.comentar, lerMemoria: () => m.memoria }));

const msg = (cartao: Cartao, p: Partial<Msg> = {}): Msg => ({ id: 7, em: new Date().toISOString(), eu: false, texto: "", cartao, ...p });
const AGENDAR: Cartao = { k: "agendar", clienteId: "c1", cliente: "Ana Lima", servicos: [{ id: "s1", nome: "Corte" }, { id: "s2", nome: "Barba" }], dia: "2031-03-12", hora: "14:00", centavos: 8000, minutos: 90, avisa: true, profissionalId: "p1", profissional: "Lia" };

describe("cartões da conversa", () => {
  beforeEach(() => {
    for (const f of [m.criar, m.despesa, m.cliente, m.enviar, m.marcar, m.comentar, m.ultimas]) f.mockReset();
    m.memoria = { campos: {} };
  });

  it("confirmar duas vezes grava uma, com os dados do cartão", async () => {
    let solta: (v: unknown) => void = () => {};
    m.criar.mockReturnValue(new Promise((r) => (solta = r)));
    render(<CartaoDaConversa m={msg(AGENDAR)} />);
    expect(screen.getByText(/80,00/)).toBeInTheDocument();
    const b = screen.getByRole("button", { name: "Confirmar" });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(m.criar).toHaveBeenCalledTimes(1);
    const fd = m.criar.mock.calls[0]![1] as FormData;
    expect([fd.get("clientId"), fd.getAll("serviceIds"), fd.get("date"), fd.get("time"), fd.get("professionalId")]).toEqual(["c1", ["s1", "s2"], "2031-03-12", "14:00", "p1"]);
    await act(async () => solta({ ok: true, data: { id: "a1", message: "sent" } }));
    expect(m.marcar).toHaveBeenCalledWith(7, "ok", "a1");
    expect(m.comentar.mock.calls[0]![0]).toContain("WhatsApp");
  });
  it("erro mostra o texto de sempre e o botão continua", async () => {
    m.criar.mockResolvedValue({ ok: false, code: "SLOT_TAKEN" });
    render(<CartaoDaConversa m={msg(AGENDAR)} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esse horário acabou de ser ocupado");
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
    expect(m.marcar).not.toHaveBeenCalled();
  });
  it("feito: Agendado, Desfazer e Ver; deixado de lado: sem botões", () => {
    const { rerender } = render(<CartaoDaConversa m={msg(AGENDAR, { feito: "ok", alvo: "a1" })} />);
    expect(screen.getByText("Agendado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/calendario?d=2031-03-12&a=a1");
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(m.ultimas).toHaveBeenCalled();
    rerender(<CartaoDaConversa m={msg(AGENDAR, { feito: "nao" })} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("horário livre e nome tocados viram a próxima fala", () => {
    const { rerender } = render(<CartaoDaConversa m={msg({ k: "livres", dia: "2031-03-12", itens: [{ hora: "15:00", manda: "às 15:00" }] })} />);
    fireEvent.click(screen.getByRole("button", { name: "15:00" }));
    expect(m.enviar).toHaveBeenCalledWith("às 15:00");
    rerender(<CartaoDaConversa m={msg({ k: "clientes", ao: "escolher", itens: [{ id: "c9", nome: "Ana Souza", detalhe: "Sem WhatsApp" }] })} />);
    fireEvent.click(screen.getByRole("button", { name: /Ana Souza/ }));
    expect(m.enviar).toHaveBeenLastCalledWith("Ana Souza", { id: "c9", nome: "Ana Souza" });
  });
  it("cliente cadastrado no meio de um agendamento continua o agendamento", async () => {
    m.memoria = { intencao: "agendar", falta: "cliente", campos: {} };
    m.cliente.mockResolvedValue({ ok: true, data: { id: "c3" } });
    render(<CartaoDaConversa m={msg({ k: "novo_cliente", nome: "Paula", telefone: "" })} />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Paula Nunes" } });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
    await waitFor(() => expect(m.enviar).toHaveBeenCalledWith("Paula Nunes", { id: "c3", nome: "Paula Nunes" }));
  });
  it("despesa vai em reais, com a categoria", async () => {
    m.despesa.mockResolvedValue({ ok: true, data: undefined });
    render(<CartaoDaConversa m={msg({ k: "despesa", centavos: 123405, descricao: "Conta de luz", dia: "2031-03-11", categoria: { id: "contas", nome: "Contas" } })} />);
    fireEvent.click(screen.getByRole("button", { name: "Lançar despesa" }));
    await waitFor(() => expect(m.marcar).toHaveBeenCalled());
    const fd = m.despesa.mock.calls[0]![1] as FormData;
    expect([fd.get("amount"), fd.get("category"), fd.get("note"), fd.get("spentOn")]).toEqual(["1234,05", "contas", "Conta de luz", "2031-03-11"]);
  });
});
