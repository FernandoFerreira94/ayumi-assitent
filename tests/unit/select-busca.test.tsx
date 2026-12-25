import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));

import { SelectBusca } from "@/components/ui/SelectBusca";
import { setGlass } from "@/features/glass/useGlass";

const options = [
  { id: "a", label: "Pé e mão", hint: "R$ 80,00" },
  { id: "b", label: "Unha em gel", hint: "R$ 120,00" },
  { id: "c", label: "Banho de café" },
];
const onChange = vi.fn();
const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
const show = () =>
  render(
    <form onSubmit={onSubmit} data-testid="f">
      <SelectBusca name="serviceId" label="Serviço" options={options} defaultId="a" onChange={onChange} />
      <button>Salvar</button>
    </form>,
  );
const campo = () => screen.getByRole("button", { name: /^Serviço/ });
const busca = () => screen.getByRole("combobox", { name: "Buscar serviço" });
const nomes = () => screen.getAllByRole("option").map((o) => o.textContent);
const valor = () => new FormData(screen.getByTestId<HTMLFormElement>("f")).get("serviceId");

describe("lista com busca", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    act(() => setGlass(true));
  });
  afterEach(() => act(() => setGlass(false)));

  it("abre com o escolhido marcado e filtra sem diferença de acento", () => {
    show();
    expect(campo().textContent).toContain("Pé e mão · R$ 80,00");
    expect(valor()).toBe("a");
    fireEvent.click(campo());
    expect(nomes()).toHaveLength(3);
    expect(screen.getByRole("option", { selected: true }).textContent).toContain("Pé e mão");
    fireEvent.change(busca(), { target: { value: "GEL" } });
    expect(nomes()).toEqual(["Unha em gelR$ 120,00"]);
    fireEvent.change(busca(), { target: { value: "cafe" } });
    expect(nomes()).toEqual(["Banho de café"]);
    fireEvent.change(busca(), { target: { value: "zzz" } });
    expect(screen.getByText("Nada encontrado para “zzz”.")).toBeTruthy();
  });

  it("tocar escolhe, fecha e vai no formulário", () => {
    show();
    fireEvent.click(campo());
    fireEvent.click(screen.getByRole("option", { name: /Unha em gel/ }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(valor()).toBe("b");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(campo());
  });

  it("seta e Enter escolhem sem enviar o formulário", () => {
    show();
    fireEvent.click(campo());
    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    fireEvent.keyDown(busca(), { key: "Enter" });
    expect(valor()).toBe("b");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Esc fecha só a lista", () => {
    const gaveta = vi.fn();
    document.addEventListener("keydown", gaveta, true);
    show();
    fireEvent.click(campo());
    fireEvent.keyDown(busca(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(gaveta).not.toHaveBeenCalled();
    document.removeEventListener("keydown", gaveta, true);
  });
});
