import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { InsertBar, keepFocus, TemplateField, useTemplateField } from "@/features/reminders/TemplateField";
import { varsFor } from "@/features/reminders/template-insert";

afterEach(cleanup);

function Harness({ initial = "Oi !" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  const field = useTemplateField({ value, onChange: setValue, vars: varsFor("first") });
  return (
    <>
      <TemplateField field={field} label="Mensagem" />
      {field.writing ? <InsertBar field={field} /> : null}
      <button type="button" onClick={field.startInsert}>
        Inserir dado
      </button>
      <button type="button" onMouseDown={keepFocus}>
        Salvar
      </button>
    </>
  );
}

const area = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Mensagem" });
const bar = () => screen.queryByRole("toolbar", { name: "Inserir dado" });

describe("campo com a barra de dados", () => {
  it("a barra só aparece com o texto em foco", () => {
    render(<Harness />);
    expect(bar()).toBeNull();
    act(() => area().focus());
    expect(bar()).not.toBeNull();
  });

  it("tocar em Nome insere no cursor e mantém o foco", () => {
    render(<Harness />);
    act(() => area().focus());
    area().setSelectionRange(3, 3);
    fireEvent.click(screen.getByRole("button", { name: "Inserir nome do cliente" }));
    expect(area().value).toBe("Oi {nome}!");
    expect(document.activeElement).toBe(area());
    expect(area().selectionStart).toBe(9);
  });

  it("Salvar não tira o foco antes do clique", () => {
    render(<Harness />);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Salvar" }))).toBe(false);
  });

  it("Inserir dado põe o cursor no fim", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Inserir dado" }));
    expect(document.activeElement).toBe(area());
    expect(area().selectionStart).toBe(4);
  });
});
