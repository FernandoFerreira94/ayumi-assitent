import { fireEvent, render, screen } from "@testing-library/react";
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { CampoHora } from "@/components/ui/CampoHora";
import { CampoLista } from "@/components/ui/CampoLista";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => null, followGlass: () => () => {} }));
HTMLElement.prototype.showPopover ??= () => {};
HTMLElement.prototype.hidePopover ??= () => {};

afterEach(() => act(() => setGlass(false)));

const PLANOS = [
  { value: 0, label: "Do serviço" },
  { value: 30, label: "30 min" },
] as const;

describe("CampoLista", () => {
  const Tela = ({ onChange }: { onChange: (v: number) => void }) => {
    const [v, setV] = useState<number>(0);
    return (
      <CampoLista<number>
        name="tempo"
        ariaLabel="Tempo"
        opcoes={PLANOS}
        value={v}
        onChange={(n) => (setV(n), onChange(n))}
      />
    );
  };

  it("sem a chave é o <select> e devolve o valor da opção, não o texto", () => {
    const muda = vi.fn();
    render(<Tela onChange={muda} />);
    const campo = screen.getByLabelText<HTMLSelectElement>("Tempo");
    expect(campo.tagName).toBe("SELECT");
    fireEvent.change(campo, { target: { value: "30" } });
    expect(muda).toHaveBeenCalledWith(30);
  });

  it("com a chave abre a lista de vidro, escolhe e manda o valor no formulário", () => {
    act(() => setGlass(true));
    const muda = vi.fn();
    const { container } = render(<Tela onChange={muda} />);
    expect(container.querySelector("select")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tempo: Do serviço" }));
    fireEvent.click(screen.getByRole("option", { name: "30 min", hidden: true }));
    expect(muda).toHaveBeenCalledWith(30);
    expect(container.querySelector<HTMLInputElement>('input[name="tempo"]')!.value).toBe("30");
    expect(screen.getByRole("button", { name: "Tempo: 30 min" })).toBeInTheDocument();
  });
});

describe("CampoBusca", () => {
  const Tela = () => {
    const [q, setQ] = useState("");
    return (
      <label>
        Buscar cliente
        <CampoBusca value={q} onChange={(e) => setQ(e.target.value)} className="w-full border" />
      </label>
    );
  };

  it("sem a chave é só o campo de hoje, com a mesma classe", () => {
    render(<Tela />);
    expect(screen.getByRole("searchbox")).toHaveClass("w-full", "border");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("com a chave o x só aparece com texto e limpa pela própria tela", () => {
    act(() => setGlass(true));
    render(<Tela />);
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });
});

describe("CampoHora", () => {
  it("sem a chave é o <select> com os horários da tela", () => {
    render(<CampoHora ariaLabel="Início" name="start" opcoes={["09:00", "09:15"]} defaultValue="09:15" />);
    expect(screen.getByLabelText<HTMLSelectElement>("Início")).toHaveValue("09:15");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("com a chave mostra o horário no botão e o formulário leva o mesmo valor", () => {
    act(() => setGlass(true));
    const { container } = render(<CampoHora ariaLabel="Início" name="start" opcoes={["09:00"]} defaultValue="09:15" />);
    expect(screen.getByRole("button", { name: /^Início: 09:15/ })).toBeInTheDocument();
    expect(container.querySelector<HTMLInputElement>('input[name="start"]')!.value).toBe("09:15");
  });
});
