import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const carregar = vi.hoisted(() => vi.fn());
vi.mock("@/features/duet/gaveta-dados", () => ({ carregarGaveta: carregar }));
vi.mock("@/features/dashboard/ProximosCorpo", () => ({ ProximosCorpo: () => <p>próximos de hoje</p> }));
vi.mock("@/features/appointments/PendenciasLista", () => ({
  PendenciasLista: () => (
    <>
      <button type="button">Concluir</button>
      <div data-keep-open="">
        <button type="button">Bia</button>
      </div>
    </>
  ),
}));
const falar = vi.hoisted(() => vi.fn());
vi.mock("@/features/duet/mascote", () => ({ falar }));
import Gaveta from "@/features/duet/Gaveta";

const dados = { ok: true, data: { pendencias: {}, proximos: {} } };
const alca = () => document.querySelector<HTMLButtonElement>(".duet-alca")!;
const gaveta = () => document.querySelector<HTMLDialogElement>("dialog")!;

beforeEach(() => {
  localStorage.clear();
  falar.mockClear();
  carregar.mockReset().mockResolvedValue(dados);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

describe("aba laranja", () => {
  it("mostra o número, 9+ acima de nove e fica sem ele quando não há pendência", () => {
    const { rerender } = render(<Gaveta pendencias={3} />);
    expect(alca()).toHaveTextContent("3");
    expect(alca()).toHaveAttribute("data-pend");
    rerender(<Gaveta pendencias={12} />);
    expect(alca()).toHaveTextContent("9+");
    rerender(<Gaveta pendencias={0} />);
    expect(alca()).toHaveTextContent("");
    expect(alca()).not.toHaveAttribute("data-pend");
  });

  it("só busca ao abrir; com pendência abre nela, e uma ação fecha a gaveta", async () => {
    render(<Gaveta pendencias={2} />);
    expect(carregar).not.toHaveBeenCalled();
    fireEvent.click(alca());
    expect(gaveta().open).toBe(true);
    expect(screen.getByLabelText("Carregando")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Bia" }));
    expect(gaveta().open).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    expect(gaveta().open).toBe(false);
  });

  it("sem pendência abre em Próximos", async () => {
    render(<Gaveta pendencias={0} />);
    fireEvent.click(alca());
    expect(await screen.findByText("próximos de hoje")).toBeInTheDocument();
  });

  it("erro deixa tentar de novo", async () => {
    carregar.mockResolvedValueOnce({ ok: false, code: "UNKNOWN" });
    render(<Gaveta pendencias={2} />);
    fireEvent.click(alca());
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("button", { name: "Concluir" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("arrastar para cima ou para baixo muda de lugar, guarda no aparelho e não abre", async () => {
    render(<Gaveta pendencias={2} />);
    fireEvent.pointerDown(alca(), { clientX: 380, clientY: 300 });
    fireEvent.pointerMove(alca(), { clientX: 380, clientY: 360 });
    fireEvent.pointerUp(alca(), { clientX: 380, clientY: 360 });
    fireEvent.click(alca());
    expect(gaveta().open).toBe(false);
    await waitFor(() => expect(localStorage.getItem("bubbly-duet-aba")).toBe("60"));
  });

  it("resolver a última faz a Bubbly comemorar", () => {
    const { rerender } = render(<Gaveta pendencias={1} />);
    act(() => rerender(<Gaveta pendencias={0} />));
    expect(falar).toHaveBeenCalledWith(expect.objectContaining({ texto: "Tudo em dia!" }));
  });
});
