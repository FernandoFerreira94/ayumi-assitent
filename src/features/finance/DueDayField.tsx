"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/ui/Icon";

export const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/**
 * "Vence todo dia": botão redondo que abre a grade 1–31 ali mesmo (no lugar do <select> nativo).
 * Controlado por quem chama quando precisa do valor (texto "Entra também em…"); o número vai num input oculto.
 */
export function DueDayField({
  name = "dueDay",
  value: controlled,
  defaultValue = 1,
  onChange,
}: {
  name?: string;
  value?: number;
  defaultValue?: number;
  onChange?: (d: number) => void;
}) {
  const id = useId();
  const [own, setOwn] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const value = controlled ?? own;
  const pick = (d: number) => {
    setOwn(d);
    onChange?.(d);
    setOpen(false);
  };

  return (
    <div className="grid gap-1 text-sm font-bold">
      <span id={`${id}-label`}>Vence todo dia</span>
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={`${id}-grid`}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-13 w-full items-center justify-between gap-3 rounded-2xl border bg-white px-4 text-left text-base font-bold"
      >
        <span>
          Dia {value}
          {value > 28 ? <span className="font-semibold text-muted"> (ou o último dia do mês)</span> : null}
        </span>
        <Icon name="chevronUp" size={18} className={`text-muted transition-transform ${open ? "" : "rotate-180"}`} />
      </button>
      <div
        id={`${id}-grid`}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            role="radiogroup"
            aria-labelledby={`${id}-label`}
            className="mt-2 grid grid-cols-7 gap-1 rounded-3xl bg-bg p-3"
          >
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={d === value}
                onClick={() => pick(d)}
                className={`mx-auto grid size-11 place-items-center rounded-full text-base font-bold tabular-nums ${
                  d === value ? "bg-primary text-on-primary" : "text-fg active:bg-soft md:hover:bg-soft"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <p className="mt-1 px-1 text-xs font-semibold text-muted">
            Dias 29, 30 e 31 caem no último dia nos meses mais curtos.
          </p>
        </div>
      </div>
    </div>
  );
}
