import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { canApplyExtra, ExtraFields } from "@/features/appointments/ExtraFields";

function Harness() {
  const [label, setLabel] = useState("");
  const [raw, setRaw] = useState("");
  return (
    <>
      <ExtraFields label={label} raw={raw} onLabel={setLabel} onRaw={setRaw} />
      <button type="button" disabled={!canApplyExtra(raw)}>
        Aplicar
      </button>
    </>
  );
}

const valor = () => screen.getByRole("textbox", { name: "Valor adicional em reais" }) as HTMLInputElement;

describe("ExtraFields (folha Valor adicional do agendar)", () => {
  it("teclado numérico e Aplicar desabilitado com vazio ou zero", async () => {
    render(<Harness />);
    expect(valor().getAttribute("inputmode")).toBe("numeric");
    const aplicar = screen.getByRole("button", { name: "Aplicar" });
    expect(aplicar).toHaveProperty("disabled", true);
    await userEvent.type(valor(), "000");
    expect(valor().value).toBe("");
    expect(aplicar).toHaveProperty("disabled", true);
  });

  it("máscara de reais enche pela direita e letras não entram", async () => {
    render(<Harness />);
    await userEvent.type(valor(), "abc2x0a55");
    expect(valor().value).toBe("20,55");
    expect(screen.getByText("+ R$ 20,55 no total")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aplicar" })).toHaveProperty("disabled", false);
    expect(valor().getAttribute("aria-invalid")).toBeNull();
  });

  it("milhar com ponto", async () => {
    render(<Harness />);
    await userEvent.type(valor(), "123456");
    expect(valor().value).toBe("1.234,56");
    expect(screen.getByText("+ R$ 1.234,56 no total")).toBeTruthy();
  });

  it("descrição é opcional e tem limite", async () => {
    render(<Harness />);
    const desc = screen.getByRole("textbox", { name: /Descrição/ }) as HTMLInputElement;
    await userEvent.type(valor(), "20");
    expect(screen.getByRole("button", { name: "Aplicar" })).toHaveProperty("disabled", false);
    await userEvent.type(desc, "Hidratação");
    expect(desc.value).toBe("Hidratação");
    expect(desc.maxLength).toBe(60);
  });
});
