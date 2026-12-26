import { fireEvent, render, screen } from "@testing-library/react";
import { act, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Girar } from "@/components/ui/Girar";
import { BotaoTopo, GrupoTopo } from "@/components/ui/GrupoTopo";
import { NIVEL_MAX, Nivel } from "@/components/ui/Nivel";
import { setGlass } from "@/features/glass/useGlass";
import { MessageTile } from "@/features/reminders/MessageTile";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => null, followGlass: () => () => {} }));

afterEach(() => act(() => setGlass(false)));
const ligaVidro = () => act(() => setGlass(true));

describe("GrupoTopo", () => {
  const Tela = () => (
    <GrupoTopo>
      <BotaoTopo aria-label="Buscar" />
      <BotaoTopo como="a" href="/x" aria-label="Avisos" />
    </GrupoTopo>
  );

  it("sem a chave os botões ficam soltos, cada um com o seu corpo", () => {
    render(<Tela />);
    expect(screen.getByRole("button", { name: "Buscar" })).toHaveClass("btn-glass", "size-11");
    expect(screen.getByRole("link", { name: "Avisos" })).toHaveClass("btn-glass", "size-11");
  });

  it("com a chave viram uma peça só, com o mesmo alvo de 44 px", () => {
    ligaVidro();
    const { container } = render(<Tela />);
    expect(container.querySelectorAll(".grupo-topo")).toHaveLength(1);
    const buscar = screen.getByRole("button", { name: "Buscar" });
    expect(buscar).toHaveClass("topo-item", "size-11");
    expect(buscar).not.toHaveClass("btn-glass");
    expect(screen.getByRole("link", { name: "Avisos" })).toHaveAttribute("href", "/x");
  });
});

describe("MessageTile", () => {
  const abre = vi.fn();
  const liga = vi.fn();
  const base: ComponentProps<typeof MessageTile> = {
    k: "first",
    on: true,
    busy: false,
    tint: "orange",
    quando: "24 h antes",
    previa: "Oi!",
    fixa: false,
    larga: false,
    onOpen: abre,
    onToggle: liga,
  };
  afterEach(() => vi.clearAllMocks());

  it("a bolinha liga e desliga; o nome abre o texto", () => {
    render(<MessageTile {...base} />);
    const chave = screen.getByRole("switch", { name: "1º aviso ativa" });
    expect(chave).toBeChecked();
    fireEvent.click(chave);
    expect(liga).toHaveBeenCalledWith(false);
    expect(abre).not.toHaveBeenCalled();
    const nome = screen.getByRole("button", { name: "Editar 1º aviso" });
    expect(nome).toHaveTextContent("Ligada · 24 h");
    fireEvent.click(nome);
    expect(abre).toHaveBeenCalledOnce();
  });

  it("desligada diz que o cliente não recebe, sem o horário", () => {
    render(<MessageTile {...base} on={false} />);
    expect(screen.getByRole("switch")).not.toBeChecked();
    const nome = screen.getByRole("button", { name: "Editar 1º aviso" });
    expect(nome).toHaveTextContent("O cliente não recebe");
    expect(nome).not.toHaveTextContent("24 h");
  });

  it("2º aviso não tem texto próprio: o bloco inteiro é a chave", () => {
    render(<MessageTile {...base} k="second" fixa />);
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "2º aviso ativa" }));
    expect(liga).toHaveBeenCalledWith(false);
  });
});

describe("Nivel e Girar", () => {
  const nivel = (max: number) => <Nivel label="Nível" icon="box" value={3} max={max} onChange={() => {}} />;

  it("sem a chave não aparecem", () => {
    const { container } = render(
      <>
        {nivel(10)}
        <Girar label="Girar: Comissão" value="40" onChange={() => {}} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("com estoque grande ou de uma unidade só o Level não entra", () => {
    ligaVidro();
    const { container } = render(
      <>
        {nivel(NIVEL_MAX + 1)}
        {nivel(1)}
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("Level vai até o que o sistema tem", async () => {
    ligaVidro();
    render(nivel(14));
    const s = await screen.findByRole("slider", { name: "Nível" });
    expect(s).toHaveAttribute("aria-valuemax", "14");
    expect(s).toHaveAttribute("aria-valuenow", "3");
  });

  it("Knob lê o texto do campo com vírgula e devolve texto", async () => {
    ligaVidro();
    const muda = vi.fn();
    render(<Girar label="Girar: Comissão" value="37,5" onChange={muda} />);
    const s = await screen.findByRole("slider", { name: "Girar: Comissão" });
    expect(s).toHaveAttribute("aria-valuetext", "37,5%");
    fireEvent.keyDown(s, { key: "ArrowUp" });
    expect(muda).toHaveBeenCalledWith(expect.stringMatching(/^\d+(\.\d+)?$/));
  });
});
