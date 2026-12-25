"use client";

import { useId, useRef, useState } from "react";
import { Folhinha } from "@/components/ui/Folhinha";
import { Icon } from "@/components/ui/Icon";
import { setasNosBotoes } from "@/components/ui/setasNosBotoes";
import { useGlass } from "@/features/glass/useGlass";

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
  const glass = useGlass();
  const campo = useRef<HTMLButtonElement>(null);
  const [own, setOwn] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const value = controlled ?? own;
  const fechar = () => {
    setOpen(false);
    if (glass) campo.current?.focus();
  };
  const pick = (d: number) => {
    setOwn(d);
    onChange?.(d);
    fechar();
  };
  const grade = (
    <>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        onKeyDown={glass ? setasNosBotoes(7) : undefined}
        className={`grid grid-cols-7 gap-1 ${glass ? "" : "mt-2 rounded-3xl bg-bg p-3"}`}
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
    </>
  );

  return (
    <div className="grid gap-1 text-sm font-bold">
      <span id={`${id}-label`}>Vence todo dia</span>
      <input type="hidden" name={name} value={value} />
      <button
        ref={campo}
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
      {glass ? (
        open ? (
          <Folhinha id={`${id}-grid`} ancora={campo} onClose={fechar} foco='[aria-checked="true"]'>
            {grade}
          </Folhinha>
        ) : null
      ) : (
        <div
          id={`${id}-grid`}
          inert={!open}
          className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        >
          <div className="min-h-0 overflow-hidden">
            {grade}
          </div>
        </div>
      )}
    </div>
  );
}
