"use client";

import { lazy } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Icon, type IconName } from "./Icon";
import { Reserva } from "./Reserva";

const GlassLevel = lazy(async () => {
  const [, m] = await Promise.all([import("./vidro-motor"), import("@/components/liquid-glass/glass-level")]);
  return { default: m.GlassLevel };
});

/** Acima disto o dedo não acerta a unidade: fica só o campo de número. */
export const NIVEL_MAX = 30;

/**
 * Nível em pé (Liquid Level, prancha 9) ao lado de um campo de número, que continua valendo para digitar. Só com a chave
 * do vidro e de 2 a 30 unidades. Dentro da gaveta, arrastar aqui não a puxa.
 */
export function Nivel({
  label,
  value,
  max,
  onChange,
  icon,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (n: number) => void;
  icon: IconName;
}) {
  if (!useGlass() || max < 2 || max > NIVEL_MAX) return null;
  return (
    <div data-vaul-no-drag="" className="m-3 shrink-0">
      <Reserva fallback={<div aria-hidden="true" className="h-44 w-18 rounded-[28px] bg-soft" />}>
        <GlassLevel
          aria-label={label}
          icon={<Icon name={icon} size={24} />}
          value={value}
          onValueChange={onChange}
          max={max}
          unit={value === 1 ? " unidade" : " unidades"}
          fillClassName="bg-primary text-on-primary"
        />
      </Reserva>
    </div>
  );
}
