"use client";

import { useId, useRef, useState } from "react";
import { Folhinha } from "./Folhinha";
import { Icon } from "./Icon";
import { setasNosBotoes } from "./setasNosBotoes";
import { Vidro } from "./Vidro";

/**
 * Lista de poucas opções que nasce do próprio campo (prancha 14). Com `name`, o valor vai num input oculto para o <form>.
 * Só use em tela que já conferiu `useGlass()`.
 */
export function SelectCurto<T extends string | number>({
  name,
  label,
  options,
  value,
  onChange,
  invalid = false,
  disabled = false,
  className = "",
  fora = "",
}: {
  name?: string;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  /** Lugar e largura no pai. */
  fora?: string;
}) {
  const uid = useId();
  const campo = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const fechar = () => {
    setOpen(false);
    campo.current?.focus();
  };
  return (
    <div className={`relative shrink-0 ${fora}`}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        ref={campo}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? uid : undefined}
        aria-label={`${label}: ${options.find((o) => o.value === value)?.label ?? ""}`}
        data-invalid={invalid || undefined}
        onClick={() => setOpen(true)}
        data-glass-host=""
        className={`vidro vidro-claro select-curto ${className}`}
      >
        <Vidro parado />
        <span className="min-w-0 truncate">{options.find((o) => o.value === value)?.label}</span>
        <Icon name="chevronUp" size={16} className="rotate-180 text-muted" />
      </button>
      {open ? (
        <Folhinha id={uid} ancora={campo} onClose={fechar} className="is-lista" foco='[aria-selected="true"]'>
          <div
            role="listbox"
            aria-label={label}
            onKeyDown={setasNosBotoes(1)}
            data-vaul-no-drag=""
            className="select-lista"
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  onChange(o.value);
                  fechar();
                }}
              >
                <span className="flex-1 text-left">{o.label}</span>
                {o.value === value ? <Icon name="check" size={18} /> : null}
              </button>
            ))}
          </div>
        </Folhinha>
      ) : null}
    </div>
  );
}
