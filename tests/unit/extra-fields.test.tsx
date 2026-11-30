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
  it("teclado decimal e Aplicar desabilitado com vazio ou zero", async () => {
    render(<Harness />);
    expect(valor().getAttribute("inputmode")).toBe("decimal");
    const aplicar = screen.getByRole("button", { name: "Aplicar" });
    expect(aplicar).toHaveProperty("disabled", true);
    await userEvent.type(valor(), "0");
    expect(aplicar).toHaveProperty("disabled", true);
    await userEvent.type(valor(), ",00");
    expect(valor().value).toBe("0,00");
    expect(aplicar).toHaveProperty("disabled", true);
  });

  it("letras não entram e para em 2 casas", async () => {
    render(<Harness />);
    await userEvent.type(valor(), "abc2x0,5a59");
    expect(valor().value).toBe("20,55");
    expect(screen.getByText("+ R$ 20,55 no total")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aplicar" })).toHaveProperty("disabled", false);
    expect(valor().getAttribute("aria-invalid")).toBeNull();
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
