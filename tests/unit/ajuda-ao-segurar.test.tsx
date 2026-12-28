import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AjudaAoSegurar } from "@/features/ajuda-acoes/AjudaAoSegurar";

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const faz = vi.fn();
function monta(botao: React.ReactNode) {
  faz.mockClear();
  render(
    <>
      {botao}
      <AjudaAoSegurar />
    </>,
  );
}
const excluir = (
  <button type="button" onClick={faz}>
    Excluir cliente
  </button>
);
const aperta = (el: Element, extra: object = {}) =>
  fireEvent.pointerDown(el, { button: 0, pointerId: 1, clientX: 10, clientY: 10, ...extra });
const passa = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const aberto = () => screen.queryByRole("dialog");
const botao = () => screen.getByRole("button", { name: "Excluir cliente" });

describe("segurar explica a ação", () => {
  it("abre só depois de meio segundo", () => {
    monta(excluir);
    aperta(botao());
    passa(499);
    expect(aberto()).toBeNull();
    passa(1);
    expect(aberto()).toHaveTextContent("Não dá para desfazer.");
  });

  it("soltar não executa; o toque seguinte executa", () => {
    monta(excluir);
    const el = botao();
    aperta(el);
    passa(500);
    fireEvent.pointerUp(el, { pointerId: 1 });
    fireEvent.click(el);
    expect(faz).not.toHaveBeenCalled();
    expect(aberto()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(aberto()).toBeNull();
    aperta(el);
    fireEvent.pointerUp(el, { pointerId: 1 });
    fireEvent.click(el);
    expect(faz).toHaveBeenCalledTimes(1);
  });

  it("toque curto executa e não abre", () => {
    monta(excluir);
    aperta(botao());
    fireEvent.pointerUp(botao(), { pointerId: 1 });
    fireEvent.click(botao());
    passa(1000);
    expect(faz).toHaveBeenCalledTimes(1);
    expect(aberto()).toBeNull();
  });

  it("salvar formulário não vira explicação: toque demorado salva", () => {
    const envia = vi.fn((e: React.FormEvent) => e.preventDefault());
    monta(
      <form onSubmit={envia}>
        <button type="submit">
          <span>Salvar</span>
        </button>
      </form>,
    );
    const el = screen.getByRole("button", { name: "Salvar" });
    aperta(el.firstElementChild!);
    passa(1000);
    fireEvent.pointerUp(el, { pointerId: 1 });
    fireEvent.click(el);
    expect(aberto()).toBeNull();
    expect(envia).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["mover o dedo", (el: Element) => fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 21 })],
    ["rolar (pointercancel)", (el: Element) => fireEvent.pointerCancel(el, { pointerId: 1 })],
    ["segundo dedo", (el: Element) => aperta(el, { pointerId: 2 })],
  ])("%s cancela", (_, faca) => {
    monta(excluir);
    aperta(botao());
    faca(botao());
    passa(1000);
    expect(aberto()).toBeNull();
  });

  it.each([
    ["segurar para excluir", <button key="a" type="button" className="segurar-excluir">Excluir cliente</button>],
    ["chave", <button key="b" type="button" role="switch" aria-checked="false">Excluir cliente</button>],
    ["marcado como sem ajuda", <button key="c" type="button" data-ajuda="">Excluir cliente</button>],
  ])("não abre: %s", (_, el) => {
    monta(el);
    aperta(document.querySelector("button")!);
    passa(1000);
    expect(aberto()).toBeNull();
  });

  it("data-ajuda vale mais que o nome", () => {
    monta(
      <button type="button" data-ajuda="cancelar-horario">
        Excluir cliente
      </button>,
    );
    aperta(botao());
    passa(500);
    expect(aberto()).toHaveTextContent("Cancela o atendimento");
  });

  it("Shift+F10 abre; Esc e toque no diálogo não chegam à folha de baixo", () => {
    monta(excluir);
    fireEvent.keyDown(botao(), { key: "F10", shiftKey: true });
    expect(aberto()).not.toBeNull();
    const deBaixo = vi.fn();
    document.addEventListener("pointerdown", deBaixo);
    document.addEventListener("keydown", deBaixo);
    fireEvent.pointerDown(aberto()!);
    fireEvent.keyDown(aberto()!, { key: "Escape" });
    document.removeEventListener("pointerdown", deBaixo);
    document.removeEventListener("keydown", deBaixo);
    expect(deBaixo).not.toHaveBeenCalled();
    expect(aberto()).toBeNull();
  });
});
