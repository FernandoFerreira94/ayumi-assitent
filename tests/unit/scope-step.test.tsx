import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ScopeStep, scopeReady } from "@/features/wallet/ScopeStep";
import type { Scope } from "@/features/wallet/offer-scope";

const pros = [
  { id: "ana", name: "Ana", color: null },
  { id: "bia", name: "Bia", color: null },
  { id: "carla", name: "Carla", color: null },
];

/** Passo "Para quem?" com o "Continuar" de quem o usa (criar pacote e criar promoção). */
function Harness({ onChange }: { onChange: (v: Scope) => void }) {
  const [value, setValue] = useState<Scope>(null);
  return (
    <>
      <ScopeStep
        professionals={pros}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
      />
      <button type="button" disabled={!scopeReady(value)}>
        Continuar
      </button>
    </>
  );
}

describe("ScopeStep", () => {
  it("começa em Salão todo; escolhidas sem ninguém marcado não deixa continuar", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.getByRole("radio", { name: /Salão todo/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
    await userEvent.click(screen.getByRole("radio", { name: /Profissionais escolhidas/ }));
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "Bia" }));
    expect(onChange).toHaveBeenLastCalledWith(["bia"]);
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
    await userEvent.click(screen.getByRole("radio", { name: /Salão todo/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("salão com uma profissional ativa: o passo não existe", () => {
    const { container } = render(<ScopeStep professionals={[pros[0]!]} value={null} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
