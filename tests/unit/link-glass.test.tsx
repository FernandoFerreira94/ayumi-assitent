// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Choice, CodeField, LinkButton, LinkGlassProvider, Steps } from "@/features/public-booking/LinkGlass";

afterEach(() => cleanup());

const options = [
  { value: "09:00", label: "09:00" },
  { value: "09:30", label: "09:30" },
  { value: "10:00", label: "10:00" },
];

describe("peças do link sem a chave do vidro", () => {
  it("escolha continua em botões aria-pressed, sem nada de vidro", () => {
    const onPick = vi.fn();
    const { container } = render(<Choice label="Horários livres" value="09:30" options={options} onPick={onPick} />);
    expect(screen.getByRole("button", { name: "09:30" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "10:00" }));
    expect(onPick).toHaveBeenCalledWith("10:00");
    expect(container.querySelector("[data-glass-host], canvas")).toBeNull();
  });

  it("botão mantém a classe de hoje e as etapas não aparecem", () => {
    const { container } = render(
      <>
        <LinkButton className="btn-tint" glass="w-full">
          Continuar
        </LinkButton>
        <Steps current={1} />
      </>,
    );
    expect(screen.getByRole("button", { name: "Continuar" })).toHaveClass("btn-tint", { exact: true });
    expect(container.children).toHaveLength(1);
  });

  it("código não confere sozinho no último número", () => {
    const onComplete = vi.fn();
    const onChange = vi.fn();
    render(<CodeField value="" onChange={onChange} onComplete={onComplete} disabled={false} className="" />);
    fireEvent.change(screen.getByLabelText(/Código que chegou/), { target: { value: "12a3456" } });
    expect(onChange).toHaveBeenCalledWith("123456");
    expect(onComplete).not.toHaveBeenCalled();
  });
});

it("com o vidro ainda carregando, o código completo já confere", () => {
  const onComplete = vi.fn();
  render(
    <LinkGlassProvider value={true}>
      <CodeField value="" onChange={vi.fn()} onComplete={onComplete} disabled={false} className="" />
    </LinkGlassProvider>,
  );
  const field = screen.getByLabelText(/Código que chegou/);
  fireEvent.change(field, { target: { value: "12345" } });
  expect(onComplete).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "123456" } });
  expect(onComplete).toHaveBeenCalledWith("123456");
});

describe("escolha com o vidro", () => {
  const glass = (value: string | null, onPick = vi.fn()) => {
    render(
      <LinkGlassProvider value={true}>
        <Choice label="Horários livres" value={value} options={options} onPick={onPick} />
      </LinkGlassProvider>,
    );
    return onPick;
  };

  it("é um grupo de rádio: um só no Tab e as setas dão a volta", () => {
    const onPick = glass("10:00");
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
    radios[2].focus();
    fireEvent.keyDown(radios[2], { key: "ArrowRight" });
    expect(onPick).toHaveBeenCalledWith("09:00");
    expect(radios[0]).toHaveFocus();
  });

  it("sem nada escolhido, o Tab entra na primeira opção", () => {
    glass(null);
    expect(screen.getAllByRole("radio").map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });
});
