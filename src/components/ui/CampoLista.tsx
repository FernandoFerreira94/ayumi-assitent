"use client";

import type { ComponentProps } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { lugar } from "./Botao";
import { SelectCurto } from "./SelectCurto";

/**
 * Escolher um de uma lista. Sem a chave do vidro é o `<select>` de sempre, com a mesma `className`; com ela, o Select da
 * prancha 14. Para lista grande de nomes, use `SelectBusca`.
 */
export function CampoLista<T extends string | number>({
  ariaLabel,
  opcoes,
  value,
  onChange,
  className,
  ...select
}: {
  ariaLabel: string;
  opcoes: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
} & Pick<ComponentProps<"select">, "name" | "id" | "className" | "disabled" | "aria-invalid">) {
  if (useGlass())
    return (
      <SelectCurto
        name={select.name}
        label={ariaLabel}
        options={opcoes}
        value={value}
        onChange={onChange}
        disabled={select.disabled}
        invalid={!!select["aria-invalid"] && select["aria-invalid"] !== "false"}
        className="is-campo"
        fora={lugar(className)}
      />
    );
  return (
    <select
      {...select}
      aria-label={ariaLabel}
      value={value}
      // O `<select>` só devolve texto: o valor de verdade é o da opção
      onChange={(e) => onChange(opcoes.find((o) => String(o.value) === e.target.value)!.value)}
      className={className}
    >
      {opcoes.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
