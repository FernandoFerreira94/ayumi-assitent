import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setGlassPreview } from "@/features/glass/useGlass";

const push = vi.fn();
const search = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: vi.fn() }));
vi.mock("@/features/search/actions", () => ({ searchDataAction: search }));
vi.mock("@/components/brand/Mascot", () => ({
  Mascot: (p: { mood?: string; objeto?: string }) => <span data-testid="mascote" data-humor={p.mood} data-objeto={p.objeto} />,
}));

import { openNewAppointment } from "@/features/appointments/QuickBook";
import { openRecentActions } from "@/features/recent-actions/RecentActionsHost";
import { BuscaVidro } from "@/features/search/BuscaVidro";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Menos movimento: sem mola, o campo abre na hora
window.matchMedia = ((q: string) => ({
  matches: q.includes("reduced-motion"),
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;

const onClose = vi.fn();
const maria = { id: "c1", title: "Maria Souza", subtitle: "(11) 98765-4321", href: "/clientes?c=c1" };
const type = async (text: string) => {
  const box = screen.getByRole("combobox", { name: "Buscar no Bubbly" });
  fireEvent.change(box, { target: { value: text } });
  await act(() => new Promise((r) => setTimeout(r, 350)));
  return box;
};

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView ??= vi.fn();
  render(
    <BuscaVidro onClose={onClose} closeButton={<button>Fechar</button>}>
      <p>Mais usados</p>
    </BuscaVidro>,
  );
});

describe("lupa em vidro", () => {
  it("junta clientes e telas, pergunta ao servidor uma vez por texto e abre a ficha", async () => {
    search.mockResolvedValue({ ok: true, data: { clients: [maria], services: [] } });
    expect(screen.getByText("Mais usados")).toBeInTheDocument();
    await type("mari");
    expect(search).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Mais usados")).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Maria Souza/ }));
    expect(onClose).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/clientes?c=c1");
  });

  it("acha a tela pelo sinônimo e abre", async () => {
    search.mockResolvedValue({ ok: true, data: { clients: [], services: [] } });
    await type("zap");
    fireEvent.click(screen.getAllByRole("option", { name: /WhatsApp/ })[0]);
    expect(push).toHaveBeenCalledWith("/ajustes/whatsapp");
  });

  it.each([
    ["desfazer", /Últimas ações/, openRecentActions, openNewAppointment],
    ["novo agendamento", /Novo agendamento/, openNewAppointment, openRecentActions],
  ])("ação da busca %s abre a folha dela", async (text, name, opened, other) => {
    search.mockResolvedValue({ ok: true, data: { clients: [], services: [] } });
    await type(text);
    fireEvent.click(screen.getAllByRole("option", { name })[0]!);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("sem resultado oferece pedir ao suporte", async () => {
    search.mockResolvedValue({ ok: true, data: { clients: [], services: [] } });
    await type("nota fiscal");
    expect(screen.getByRole("link", { name: "Pedir ao suporte" })).toHaveAttribute("href", "/ajustes/suporte?texto=nota%20fiscal");
  });

  it.each([
    [true, "curioso", "lupa"],
    [false, "thinking", undefined],
  ])("sem resultado, o mascote procura (prévia: %s)", async (previa, humor, objeto) => {
    act(() => setGlassPreview(previa));
    search.mockResolvedValue({ ok: true, data: { clients: [], services: [] } });
    await type("nota fiscal");
    expect(screen.getByTestId("mascote").dataset.humor).toBe(humor);
    expect(screen.getByTestId("mascote").dataset.objeto).toBe(objeto);
    act(() => setGlassPreview(false));
  });

  it("servidor fora: diz que não deu, e não que não existe", async () => {
    search.mockRejectedValue(new Error("rede"));
    await type("maria");
    expect(screen.getByText(/Não deu para procurar clientes e serviços/)).toBeInTheDocument();
  });
});
