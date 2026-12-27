import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const openNewAppointment = vi.fn();
const openRecentActions = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
const media = vi.hoisted(() => ({ wide: true }));
vi.mock("@/lib/use-media", () => ({ useIsWide: () => media.wide }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: () => openNewAppointment() }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: () => openRecentActions() }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => <span data-testid="bolha" /> }));

import { SearchHost } from "@/features/search/SearchHost";
import { openSearch } from "@/features/search/open";

function openBox() {
  render(<SearchHost />);
  act(() => openSearch());
  return screen.getByLabelText("O que você procura?");
}

beforeEach(() => {
  push.mockClear();
  openNewAppointment.mockClear();
  openRecentActions.mockClear();
  localStorage.clear();
  media.wide = true;
  // jsdom não implementa <dialog>.showModal/close
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

describe("SearchHost", () => {
  it("abre pelo evento e mostra o resultado com o caminho", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "zap" } });
    expect(screen.getByRole("option", { name: /WhatsApp/ })).toBeInTheDocument();
    expect(screen.getByText("Ajustes › WhatsApp")).toBeInTheDocument();
  });

  it("Enter abre o primeiro resultado", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "zap" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/ajustes/whatsapp");
  });

  it("seta para baixo + Enter abre o segundo", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "agenda" } });
    const options = screen.getAllByRole("option");
    expect(options.length).toBeGreaterThan(1);
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("sem texto mostra os mais usados", () => {
    openBox();
    expect(screen.getByText("Mais usados")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Novo agendamento/ })).toBeInTheDocument();
  });

  it("mostra os últimos abertos, ignorando id que saiu do catálogo", () => {
    localStorage.setItem("bubbly:busca:recentes", JSON.stringify(["id-que-sumiu", "whatsapp"]));
    openBox();
    expect(screen.getByText("Últimos que você abriu")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /WhatsApp/ })).toBeInTheDocument();
  });

  it("sem resultado oferece pedir ao suporte com o texto na URL", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "nota fiscal" } });
    expect(screen.getByText(/Ainda não tem/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pedir ao suporte" })).toHaveAttribute(
      "href",
      "/ajustes/suporte?texto=nota%20fiscal",
    );
  });

  it("Novo agendamento chama a folha e não navega", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "novo agendamento" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(openNewAppointment).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("desfazer acha Últimas ações e abre a folha, sem abrir o agendar", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "desfazer" } });
    expect(screen.getByRole("option", { name: /Últimas ações/ })).toHaveTextContent("Ver e desfazer o que você fez");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(openRecentActions).toHaveBeenCalledTimes(1);
    expect(openNewAppointment).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("abrir de novo com a busca aberta não duplica", () => {
    openBox();
    act(() => openSearch());
    expect(screen.getAllByLabelText("O que você procura?")).toHaveLength(1);
  });

  it("consulta só de pontuação não quebra e mostra o vazio", () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: "  ?? " } });
    expect(screen.getByText("Mais usados")).toBeInTheDocument();
  });

  // Bug: no iPhone a folha era presa no topo e no fim da tela; com o teclado aberto o globals.css sobe a folha
  // pela altura do teclado e o campo de busca saía por cima da tela. Ancorada só no fim, ela encolhe e o campo fica à vista.
  it("no celular a folha fica ancorada no fim da tela, sem top fixo", () => {
    media.wide = false;
    render(<SearchHost />);
    act(() => openSearch());
    const sheet = document.querySelector("[data-vaul-drawer]");
    expect(sheet).not.toBeNull();
    expect(sheet!.className).toMatch(/\bbottom-0\b/);
    expect(sheet!.className).not.toMatch(/(^|\s)top-/);
  });
});
